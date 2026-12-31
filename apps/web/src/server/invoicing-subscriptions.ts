import "server-only";
import {
  type CancelPolicy,
  cardLabel,
  customerCanCancel,
  formatDocumentDate,
  formatMoneyText,
  INVOICING_PRO_FEATURES,
  PAY_NOW_SOURCE,
  platformFeeAmount,
  platformFeePercent,
  type RecurringFrequency,
  type RecurringSubscriptionStatus,
  recurringLabel,
  SUBSCRIPTION_RENEWAL,
  type SubscriptionTerms,
  subscriptionCancelText,
  subscriptionConsentText,
  subscriptionEnd,
  subscriptionPer,
  subscriptionSummary,
  toStripeAmount,
} from "@bookalyze/core";
import {
  addDocumentEvent,
  cancelSubscription,
  documentByToken,
  getDb,
  getDocument,
  getDocumentRow,
  getInvoicingSettings,
  getRecurringProfile,
  type RecurringProfileRow,
  saveSubscriptionCard,
} from "@bookalyze/db";
import { inOrg } from "./accounting";
import { productEvent } from "./analytics";
import { audit } from "./audit";
import { hasInvoicingPro, type InvoicingContext } from "./invoicing";
import { scheduleOf } from "./invoicing-send";
import { logError, logInfo, logWarn } from "./log";
import { loadSystemOrgContext } from "./org";
import { chargeSavedCard, getConnectedPaymentCard, StripeError } from "./stripe";
import { notifyCompany, payNowCharge, payNowOpen } from "./stripe-connect";

/**
 * Subscriptions on recurring schedules. A schedule set to `subscription` makes its invoices as
 * usual; the first one's page asks the customer to subscribe (pay it by card and agree to the
 * terms, which keeps the card on the company's Stripe account), and every later invoice is paid
 * with that card the morning it's made, with a receipt. If a payment doesn't go through, the
 * invoice is emailed like any other, with a link to pay it (and save a new card). The company
 * chooses whether the customer may cancel; the customer is told which before agreeing, and on
 * every invoice page after.
 */

/** Which schedule (if any) a document belongs to, when it's a subscription. */
export async function subscriptionProfileOf(
  ctx: InvoicingContext,
  recurringProfileId: string | null,
): Promise<RecurringProfileRow | null> {
  if (!recurringProfileId) return null;
  const profile = await inOrg(ctx, (tx) => getRecurringProfile(tx, recurringProfileId));
  return profile?.collection === "subscription" ? profile : null;
}

/**
 * The terms in words, for a document of the schedule. Each payment is what the schedule bills
 * (`each`, its invoices' total); this document's own total is what's charged today when it
 * differs, as on a first invoice that also carries a setup fee.
 */
export function termsFor(
  profile: RecurringProfileRow,
  doc: { total: string | number; currency: string },
  companyName: string,
  /** What paying now charges, when it isn't the total. */
  today?: string,
  /** What each of the schedule's invoices comes to, from `scheduleAmount`. */
  each?: { total: string; currency: string } | null,
): SubscriptionTerms {
  const end = subscriptionEnd(scheduleOf(profile), profile.nextOn);
  const own = formatMoneyText(String(doc.total), doc.currency);
  const amount =
    each && each.currency === doc.currency ? formatMoneyText(each.total, each.currency) : own;
  const now = today ? formatMoneyText(today, doc.currency) : own;
  return {
    company: companyName,
    amount,
    ...(now !== amount ? { today: now } : {}),
    frequency: profile.frequency as RecurringFrequency,
    every: profile.every,
    policy: profile.cancelPolicy as CancelPolicy,
    end: end ? { lastOn: formatDocumentDate(end.lastOn), payments: end.payments } : null,
  };
}

/**
 * Whether paying this document should subscribe (keep the card): a subscription that hasn't
 * been cancelled or finished. A customer whose card failed pays here and the new card is kept.
 */
export function subscribesOnPayment(profile: RecurringProfileRow | null): boolean {
  return Boolean(
    profile &&
      profile.collection === "subscription" &&
      profile.subscriptionStatus !== "cancelled" &&
      profile.status !== "ended",
  );
}

/** What the customer's page shows about the subscription. */
export type HostedSubscription = {
  /** Waiting for the customer, subscribed, cancelled, or finished on its own. */
  status: RecurringSubscriptionStatus | "ended";
  /** "Every month". */
  cadence: string;
  /** What the price is per: "month", "2 weeks". */
  per: string;
  /** When this invoice isn't the price per period (a first one with a setup fee): "US$452.00". */
  nextAmount: string | null;
  /** "CA$49.00 every month, until you cancel". */
  summary: string;
  card: string | null;
  /** The next payment's date, formatted, while it runs. */
  nextOn: string | null;
  policy: CancelPolicy;
  cancelText: string;
  /** What they agree to by subscribing (only while they haven't). */
  consentText: string | null;
  canCancel: boolean;
  cancelledOn: string | null;
  cancelledBy: "customer" | "company" | null;
};

export function hostedSubscriptionOf(
  ctx: InvoicingContext,
  profile: RecurringProfileRow,
  doc: { total: string | number; currency: string },
  companyName: string,
  today?: string,
  each?: { total: string; currency: string } | null,
): HostedSubscription {
  const terms = termsFor(profile, doc, companyName, today, each);
  const status: HostedSubscription["status"] =
    profile.subscriptionStatus === "cancelled"
      ? "cancelled"
      : profile.status === "ended"
        ? "ended"
        : profile.subscriptionStatus === "active"
          ? "active"
          : "pending";
  return {
    status,
    cadence: recurringLabel(profile.frequency as RecurringFrequency, profile.every),
    per: subscriptionPer(profile.frequency as RecurringFrequency, profile.every),
    nextAmount: terms.today ? terms.amount : null,
    summary: subscriptionSummary(terms),
    card: status === "active" ? profile.cardLabel : null,
    nextOn:
      (status === "active" || status === "pending") && profile.nextOn && profile.status === "active"
        ? formatDocumentDate(profile.nextOn)
        : null,
    policy: terms.policy,
    cancelText: subscriptionCancelText(terms),
    consentText: subscribesOnPayment(profile) ? subscriptionConsentText(terms) : null,
    canCancel: customerCanCancel(profile),
    cancelledOn: profile.cancelledAt
      ? formatDocumentDate(profile.cancelledAt.toISOString().slice(0, 10))
      : null,
    cancelledBy:
      profile.cancelledBy === "customer" || profile.cancelledBy === "company"
        ? profile.cancelledBy
        : null,
  };
}

// ---------------------------------------------------------------------------------------------
// The card, from the webhook

/**
 * A subscription's payment went through: keep its card for the schedule's next invoices. Throws
 * if Stripe can't be asked (the webhook answers 500 and Stripe sends the event again).
 * `firstTime` when the customer has just subscribed.
 */
export async function rememberSubscriptionCard(
  ctx: InvoicingContext,
  input: {
    account: string;
    profileId: string;
    paymentIntentId: string;
    documentId: string;
    consent: string | null;
    at: number;
  },
): Promise<{ firstTime: boolean; card: string | null } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(input.profileId)) return null;
  const card = await getConnectedPaymentCard(input.account, input.paymentIntentId);
  if (!card.customer || !card.paymentMethod) {
    logWarn("subscription.no_card_kept", { orgId: ctx.org.id, profileId: input.profileId });
    return null;
  }
  const label = cardLabel(card.brand, card.last4);
  const saved = await inOrg(ctx, async (tx) => {
    const result = await saveSubscriptionCard(tx, {
      id: input.profileId,
      stripeCustomerId: card.customer as string,
      stripePaymentMethodId: card.paymentMethod as string,
      cardLabel: label,
      consent: input.consent
        ? {
            text: input.consent,
            at: new Date((input.at || Date.now() / 1000) * 1000).toISOString(),
            documentId: input.documentId,
          }
        : null,
    });
    if (!result) return null;
    await addDocumentEvent(tx, {
      orgId: ctx.org.id,
      documentId: input.documentId,
      type: "subscribed",
      userId: null,
      data: { card: label, again: !result.firstTime },
    });
    await audit(tx, {
      orgId: ctx.org.id,
      actorUserId: null,
      action: result.firstTime ? "invoicing.subscription_started" : "invoicing.subscription_card",
      entityType: "recurring_profile",
      entityId: input.profileId,
      after: { card: label, documentId: input.documentId, consent: input.consent },
    });
    return result;
  });
  if (!saved) return null;
  if (saved.firstTime) productEvent(ctx, "subscription_started", {});
  return { firstTime: saved.firstTime, card: label };
}

// ---------------------------------------------------------------------------------------------
// Each later invoice

/**
 * Pays a subscription's new invoice with the saved card. `charged` when Stripe took it (the
 * webhook records it and sends the receipt); `failed` when the card was declined or the bank
 * wants the customer (the company is told, and the invoice goes out to be paid by hand);
 * `skipped` when there's no card to use (not subscribed yet).
 */
export async function chargeSubscriptionInvoice(
  ctx: InvoicingContext,
  profile: RecurringProfileRow,
  documentId: string,
): Promise<{ status: "charged" | "failed" | "skipped"; reason?: string }> {
  if (
    profile.collection !== "subscription" ||
    profile.subscriptionStatus !== "active" ||
    !profile.stripeCustomerId ||
    !profile.stripePaymentMethodId
  ) {
    return { status: "skipped" };
  }
  const loaded = await inOrg(ctx, async (tx) => ({
    doc: await getDocument(tx, documentId),
    settings: await getInvoicingSettings(tx),
  }));
  const { doc, settings } = loaded;
  if (!doc?.shareToken || !settings?.stripeAccountId || !payNowOpen(doc, settings)) {
    return { status: "skipped" };
  }
  const amount = payNowCharge(doc);
  const amountMinor = toStripeAmount(amount, doc.currency);
  if (amountMinor === null || amountMinor <= 0n) return { status: "skipped" };
  const fee = platformFeeAmount(
    amountMinor,
    doc.currency,
    platformFeePercent(hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.noPlatformFee)),
  );
  const label = `Invoice ${doc.numberText ?? ""}`.trim();

  let reason: string;
  try {
    const result = await chargeSavedCard({
      account: settings.stripeAccountId,
      customer: profile.stripeCustomerId,
      paymentMethod: profile.stripePaymentMethodId,
      currency: doc.currency,
      amountMinor,
      applicationFeeMinor: fee,
      description: `${label}, ${profile.name}`.slice(0, 250),
      metadata: {
        organization_id: ctx.org.id,
        document_id: doc.id,
        document_token: doc.shareToken,
        document_number: doc.numberText ?? "",
        source: PAY_NOW_SOURCE,
        recurring_profile_id: profile.id,
        subscription: SUBSCRIPTION_RENEWAL,
      },
      // One charge per invoice, ever: a repeat (the job running twice) gets the same answer.
      idempotencyKey: `subscription:${doc.id}:${amountMinor}`,
    });
    if (result.status !== "failed") {
      await inOrg(ctx, (tx) =>
        addDocumentEvent(tx, {
          orgId: ctx.org.id,
          documentId: doc.id,
          type: "subscription_charged",
          userId: null,
          data: { card: profile.cardLabel, paymentIntentId: result.paymentIntentId },
        }),
      );
      logInfo("subscription.charged", { orgId: ctx.org.id, documentId: doc.id });
      return { status: "charged" };
    }
    reason = result.message;
  } catch (error) {
    logError("subscription.charge_error", error, { orgId: ctx.org.id, documentId: doc.id });
    reason =
      error instanceof StripeError ? error.message : "The payment couldn't be started just now.";
  }
  await inOrg(ctx, (tx) =>
    addDocumentEvent(tx, {
      orgId: ctx.org.id,
      documentId: doc.id,
      type: "subscription_charge_failed",
      userId: null,
      data: { reason: reason.slice(0, 200) },
    }),
  );
  await notifyCompany(ctx, doc.id, {
    kind: "charge_failed",
    amount: formatMoneyText(amount, doc.currency),
    reason,
  });
  return { status: "failed", reason };
}

// ---------------------------------------------------------------------------------------------
// Cancelling

/**
 * The customer cancels from any of the subscription's invoice pages (the link is the key). Only
 * when the company allows it; no more invoices are made or charged, the company is told.
 */
export async function cancelSubscriptionFromLink(
  token: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(token))
    return { ok: false, message: "This link doesn't work." };
  const hit = await documentByToken(getDb(), token);
  if (!hit) return { ok: false, message: "This link doesn't work." };
  const system = await loadSystemOrgContext(hit.orgId);
  if (!system?.profile) return { ok: false, message: "This link doesn't work." };
  const ctx = system as InvoicingContext;
  const done = await inOrg(ctx, async (tx) => {
    const doc = await getDocumentRow(tx, hit.documentId);
    if (!doc?.recurringProfileId || doc.status === "draft") return "no" as const;
    const profile = await getRecurringProfile(tx, doc.recurringProfileId);
    if (!profile || !customerCanCancel(profile)) return "no" as const;
    const row = await cancelSubscription(tx, { id: profile.id, by: "customer" });
    if (!row) return "no" as const;
    await addDocumentEvent(tx, {
      orgId: ctx.org.id,
      documentId: doc.id,
      type: "subscription_cancelled",
      userId: null,
      data: { by: "customer" },
    });
    await audit(tx, {
      orgId: ctx.org.id,
      actorUserId: null,
      action: "invoicing.subscription_cancelled",
      entityType: "recurring_profile",
      entityId: profile.id,
      before: { status: profile.status, nextOn: profile.nextOn },
      after: { by: "customer", via: "link", documentId: doc.id },
    });
    return { documentId: doc.id, name: profile.name, total: doc.total, currency: doc.currency };
  });
  if (done === "no") {
    return {
      ok: false,
      message: "This subscription can't be cancelled here. Contact the company that sent it.",
    };
  }
  productEvent(ctx, "subscription_cancelled", { by: "customer" });
  await notifyCompany(ctx, done.documentId, {
    kind: "subscription_cancelled",
    amount: formatMoneyText(String(done.total), done.currency),
    reason: done.name,
  }).catch((error) => logWarn("subscription.cancel_notice_failed", { orgId: ctx.org.id }, error));
  return { ok: true };
}
