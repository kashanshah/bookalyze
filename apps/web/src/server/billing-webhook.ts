import "server-only";
import {
  duplicatePaidSubscription,
  isFreePlan,
  parseLookupKey,
  supersededSubscription,
  upgradeSource,
  usesUpTrial,
} from "@bookalyze/core";
import {
  applySubscription,
  billingOrgForCustomer,
  getBilling,
  getDb,
  lockBilling,
  markTrialUsed,
  setPaymentFailed,
  withBillingWriter,
} from "@bookalyze/db";
import { companyEvent } from "./analytics";
import { audit } from "./audit";
import { logInfo, logWarn } from "./log";
import {
  cancelSubscription,
  getSubscription,
  StripeError,
  type StripeSubscription,
} from "./stripe";

type StripeEvent = {
  id?: string;
  type?: string;
  created?: number;
  data?: { object?: Record<string, unknown> };
};

export type WebhookResult = "applied" | "stale" | "ignored" | "duplicate";

/** The company a subscription belongs to: its metadata, checked against its customer. */
async function orgFor(customer: string | null, metadataOrg: string | undefined) {
  const byCustomer = customer ? await billingOrgForCustomer(getDb(), customer) : null;
  if (byCustomer && metadataOrg && byCustomer !== metadataOrg) {
    logWarn("billing.org_mismatch", { customer });
    return null;
  }
  return byCustomer ?? null;
}

async function apply(subscription: StripeSubscription, at: Date): Promise<WebhookResult> {
  const orgId = await orgFor(subscription.customer, subscription.metadata?.organization_id);
  if (!orgId) {
    logWarn("billing.unknown_customer", { subscription: subscription.id });
    return "ignored";
  }
  const items = subscription.items.data.flatMap((item) => {
    const parsed = parseLookupKey(item.price.lookup_key);
    return parsed
      ? [
          {
            itemKey: parsed.key,
            stripeItemId: item.id,
            stripePriceId: item.price.id,
            interval: parsed.interval,
          },
        ]
      : [];
  });
  const interval = items[0]?.interval ?? "month";
  const periodEnd =
    subscription.current_period_end ?? subscription.items.data[0]?.current_period_end ?? null;
  // A deleted subscription pays for nothing.
  const ended = subscription.status === "canceled" || subscription.status === "incomplete_expired";
  const incoming = {
    id: subscription.id,
    status: subscription.status,
    items: items.map((i) => i.itemKey),
  };
  // A paid subscription recorded for the first time (not a renewal or a second delivery), and
  // whether it replaced the free plan: the `plan_upgraded` event below.
  const upgraded: { fromFree: boolean | null } = { fromFree: null };
  const result = await withBillingWriter(getDb(), { orgId }, async (tx) => {
    // One delivery at a time per company, so two Checkouts finishing together see each other.
    await lockBilling(tx, orgId);
    // The free subscription a paid one replaced: its cancellation changes nothing.
    const { subscription: current, items: currentItems } = await getBilling(tx);
    const recorded = current
      ? {
          id: current.stripeSubscriptionId,
          status: current.status,
          items: currentItems.map((i) => i.itemKey),
        }
      : null;
    if (supersededSubscription(recorded, incoming)) return "ignored" as const;
    // A second paid plan while one is live (two upgrade Checkouts both completed): keep the one
    // recorded first and cancel this one below.
    if (duplicatePaidSubscription(recorded, incoming)) {
      await audit(tx, {
        orgId,
        actorUserId: null,
        action: "billing.duplicate_subscription",
        entityType: "subscription",
        after: { kept: recorded?.id, cancelled: subscription.id, items: incoming.items },
      });
      return "duplicate" as const;
    }
    const applied = await applySubscription(tx, {
      orgId,
      stripeSubscriptionId: subscription.id,
      status: subscription.status,
      interval,
      currentPeriodEnd: periodEnd ? new Date(periodEnd * 1000) : null,
      cancelAtPeriodEnd: subscription.cancel_at_period_end,
      items: ended ? [] : items.map(({ interval: _, ...item }) => item),
      at,
    });
    if (applied === "applied" && usesUpTrial(incoming)) {
      await markTrialUsed(tx, { orgId, at });
    }
    if (
      applied === "applied" &&
      !ended &&
      recorded?.id !== incoming.id &&
      incoming.items.length > 0 &&
      !isFreePlan(incoming.items)
    ) {
      upgraded.fromFree = Boolean(recorded && isFreePlan(recorded.items));
    }
    if (applied === "applied") {
      await audit(tx, {
        orgId,
        actorUserId: null,
        action: "billing.subscription_updated",
        entityType: "subscription",
        after: { status: subscription.status, items: ended ? [] : items.map((i) => i.itemKey) },
      });
    }
    return applied;
  });
  logInfo("billing.subscription", { orgId, status: subscription.status, result });
  if (upgraded.fromFree !== null) {
    companyEvent(orgId, "plan_upgraded", {
      plan: [...incoming.items].sort().join(","),
      status: subscription.status,
      fromFree: upgraded.fromFree,
      upgradeFrom: upgradeSource(subscription.metadata?.upgrade_from),
    });
  }
  if (result === "duplicate") {
    await cancelDuplicate(orgId, subscription);
    return "ignored";
  }
  const replaces = subscription.metadata?.replaces_subscription;
  if (result === "applied" && replaces && replaces !== subscription.id && !ended) {
    await cancelReplaced(orgId, replaces);
  }
  return result;
}

/**
 * Moving up from free invoicing in Checkout makes a second subscription; the free one is
 * cancelled once the new one is recorded. Cancelling twice (Checkout's event and the
 * subscription's own) fails harmlessly the second time.
 */
async function cancelReplaced(orgId: string, id: string) {
  try {
    const old = await getSubscription(id);
    if (old.status === "canceled" || old.status === "incomplete_expired") return;
    // Only ever a free plan: a paid one is changed in the customer portal, never here.
    const keys = old.items.data.map((i) => parseLookupKey(i.price.lookup_key)?.key ?? "");
    if (!isFreePlan(keys)) return;
    const oldOrg = await orgFor(old.customer, old.metadata?.organization_id);
    if (oldOrg !== orgId) {
      logWarn("billing.replace_org_mismatch", { subscription: id });
      return;
    }
    await cancelSubscription(id);
    logInfo("billing.free_plan_replaced", { orgId, subscription: id });
  } catch (error) {
    if (!(error instanceof StripeError)) throw error;
    logWarn("billing.replace_failed", { orgId, subscription: id });
  }
}

/**
 * Cancels a second paid subscription straight away. Usually it's still in its trial, so nothing
 * was charged; if Stripe already charged for it, that payment is left for the platform owner to
 * refund from the Stripe dashboard (logged as billing.duplicate_charged), since refunding
 * automatically could refund the wrong charge. Cancelling twice (several events for the same
 * subscription) fails harmlessly.
 */
async function cancelDuplicate(orgId: string, subscription: StripeSubscription) {
  if (subscription.status === "canceled" || subscription.status === "incomplete_expired") return;
  try {
    await cancelSubscription(subscription.id);
    logWarn("billing.duplicate_cancelled", { orgId, subscription: subscription.id });
    if (subscription.status !== "trialing") {
      logWarn("billing.duplicate_charged", { orgId, subscription: subscription.id });
    }
  } catch (error) {
    if (!(error instanceof StripeError)) throw error;
    logWarn("billing.duplicate_cancel_failed", { orgId, subscription: subscription.id });
  }
}

/**
 * Records a subscription read from Stripe without waiting for its webhook: free invoicing
 * started here, and the page people land on after Checkout. Same rules as the webhook.
 */
export async function syncSubscription(subscription: StripeSubscription): Promise<WebhookResult> {
  return apply(subscription, new Date());
}

/**
 * One Stripe event. Subscriptions are applied as Stripe reports them (for Checkout, read fresh
 * from Stripe); a failed invoice starts the grace period and a paid one ends it.
 */
export async function handleStripeEvent(event: StripeEvent): Promise<WebhookResult> {
  const object = event.data?.object ?? {};
  const at = new Date((event.created ?? Date.now() / 1000) * 1000);
  switch (event.type) {
    case "checkout.session.completed": {
      const id = typeof object.subscription === "string" ? object.subscription : null;
      if (!id) return "ignored";
      return apply(await getSubscription(id), at);
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      return apply(object as unknown as StripeSubscription, at);
    case "invoice.payment_failed":
    case "invoice.paid": {
      const customer = typeof object.customer === "string" ? object.customer : null;
      const orgId = customer ? await billingOrgForCustomer(getDb(), customer) : null;
      if (!orgId) return "ignored";
      await withBillingWriter(getDb(), { orgId }, (tx) =>
        setPaymentFailed(tx, event.type === "invoice.payment_failed" ? at : null),
      );
      logInfo("billing.invoice", { orgId, type: event.type });
      return "applied";
    }
    default:
      return "ignored";
  }
}
