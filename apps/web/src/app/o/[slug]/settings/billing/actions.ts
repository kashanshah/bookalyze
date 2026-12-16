"use server";

import {
  type BillingItemKey,
  checkoutTerms,
  firstChargeOn,
  isFreePlan,
  normalizeParts,
  PLAN_PARTS,
  type PlanPart,
  planItems,
  planParam,
  priceLookupKey,
  upgradeSource,
} from "@bookalyze/core";
import { getDb, saveBillingCustomer, withBillingWriter } from "@bookalyze/db";
import { z } from "zod";
import { productEvent } from "@/server/analytics";
import { audit } from "@/server/audit";
import { signupTrialDaysFor } from "@/server/billing";
import { syncSubscription } from "@/server/billing-webhook";
import { env } from "@/server/env";
import { getOrgContext, listUserOrgs, loadSystemOrgContext } from "@/server/org";
import {
  changeSubscriptionPrices,
  createCheckoutSession,
  createCustomer,
  createPortalSession,
  createSubscription,
  getSubscription,
  listSubscriptions,
  pricesByLookupKey,
  StripeError,
  stripeConfigured,
  stripePublishableKey,
} from "@/server/stripe";

export type BillingResult = { ok: true; url: string } | { ok: false; message: string };

/** Checkout on our page (a client secret for Stripe's form) or on Stripe's (a URL). */
export type CheckoutResult =
  /** "form": Stripe's embedded form; "page": its full embedded page, when the form is refused. */
  | { ok: true; clientSecret: string; ui: "form" | "page" }
  | { ok: true; url: string }
  /** The free plan: started straight away, with no payment page. */
  | { ok: true; started: true }
  /** A company that already had a plan: changed in place, no payment page. */
  | { ok: true; changed: true }
  | { ok: false; message: string };

const selection = z.object({
  /** The ticked parts; none is the free plan. What they need is added (`normalizeParts`). */
  parts: z.array(z.enum(PLAN_PARTS as unknown as [PlanPart, ...PlanPart[]])).max(PLAN_PARTS.length),
  interval: z.enum(["month", "year"]),
  /** The app's theme, so the card form matches it. */
  theme: z.enum(["light", "dark"]).optional(),
  /** The upgrade prompt that led here (`?from=`); anything unknown is dropped. */
  from: z.string().max(40).optional(),
});

/**
 * Another company this person owns that's already on the free plan, by name, or null. Each owner
 * gets one free company; the rest choose a paid plan. Companies already free stay free.
 */
async function ownedFreeCompany(userId: string, orgId: string): Promise<string | null> {
  for (const org of await listUserOrgs(userId)) {
    if (org.id === orgId || org.role !== "owner") continue;
    const other = await loadSystemOrgContext(org.id);
    const sub = other?.billing.state.subscription;
    if (!other || !sub || ["canceled", "incomplete_expired"].includes(sub.status)) continue;
    if (isFreePlan(other.billing.state.items.map((i) => i.itemKey))) return org.name;
  }
  return null;
}

async function ownerContext(slug: string) {
  const ctx = await getOrgContext(slug);
  if (ctx.role !== "owner") return { ctx, denied: "Only owners can change the plan." };
  if (!stripeConfigured()) return { ctx, denied: "Billing isn't set up yet." };
  return { ctx, denied: null };
}

/**
 * Starts or changes the plan for the ticked parts. With no plan: the free plan starts straight
 * away, a paid plan goes through Stripe Checkout (our page's card form, or Stripe's page). From
 * the free plan, a paid plan goes through Checkout too (it takes the card) and replaces the free
 * one. A paid plan already running is changed in place: Stripe prorates the difference.
 */
export async function startCheckoutAction(slug: string, input: unknown): Promise<CheckoutResult> {
  const { ctx, denied } = await ownerContext(slug);
  if (denied) return { ok: false, message: denied };
  const parsed = selection.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Choose a plan first." };
  const choice = parsed.data;
  const upgradeFrom = upgradeSource(choice.from);
  const parts = normalizeParts(choice.parts);
  const items = planItems(parts);
  const free = isFreePlan(items);
  const plan = planParam(parts);
  const active = ctx.billing.state.subscription;
  const itemKeys = ctx.billing.state.items.map((i) => i.itemKey);
  const live = Boolean(active && !["canceled", "incomplete_expired"].includes(active.status));
  const onFree = live && isFreePlan(itemKeys);
  // From the free plan, a paid plan is bought in Checkout (it takes the card); the free
  // subscription is cancelled once the new one starts.
  const upgradingFromFree = onFree && !free;
  if (onFree && free) return { ok: false, message: "This company is already on the free plan." };
  if (free && !onFree) {
    const other = await ownedFreeCompany(ctx.session.user.id, ctx.org.id);
    if (other) {
      return {
        ok: false,
        message: `${other} already has your free plan: it's one free company per person. Tick what this company needs to carry on.`,
      };
    }
  }
  try {
    const lookups = items.map((key) => priceLookupKey(key as BillingItemKey, choice.interval));
    const prices = await pricesByLookupKey(lookups);
    const missing = lookups.filter((l) => !prices.has(l));
    if (missing.length) {
      return { ok: false, message: `Stripe has no price for ${missing.join(", ")} yet.` };
    }
    const priceIds = lookups.map((l) => prices.get(l)?.id ?? "");

    if (live && active && !onFree) {
      // A paid plan already running: change its prices in place.
      const current = await getSubscription(active.stripeSubscriptionId);
      const same =
        current.items.data.length === priceIds.length &&
        current.items.data.every((i) => priceIds.includes(i.price.id));
      if (same && !current.cancel_at_period_end) {
        return { ok: false, message: "That's already this company's plan." };
      }
      const changed = await changeSubscriptionPrices({
        subscription: current,
        priceIds,
        idempotencyKey: `plan:${ctx.org.id}:${lookups.join("+")}:${Math.floor(Date.now() / 60_000)}`,
      });
      const result = await syncSubscription(changed);
      if (result !== "applied") {
        return {
          ok: false,
          message: "Stripe didn't change the plan. Try again, or contact support.",
        };
      }
      productEvent(ctx, "plan_changed", { plan, interval: choice.interval, upgradeFrom });
      return { ok: true, changed: true };
    }

    let customerId = ctx.billing.state.account?.stripeCustomerId ?? null;
    if (!customerId) {
      const customer = await createCustomer({
        name: ctx.profile?.legalName ?? ctx.org.name,
        email: ctx.session.user.email,
        orgId: ctx.org.id,
      });
      customerId = customer.id;
      await withBillingWriter(getDb(), { orgId: ctx.org.id }, async (tx) => {
        await saveBillingCustomer(tx, { orgId: ctx.org.id, stripeCustomerId: customer.id });
        await audit(tx, {
          orgId: ctx.org.id,
          actorUserId: ctx.session.user.id,
          action: "billing.customer_created",
          entityType: "billing_account",
        });
      });
    }
    if (free) {
      // $0 needs no card, so there's no payment page: Stripe records it and the company opens.
      // The key stops a double tap from starting two (Stripe keeps keys for a day; a minute is
      // enough here and lets someone start again after cancelling).
      const subscription = await createSubscription({
        customerId,
        orgId: ctx.org.id,
        priceIds,
        idempotencyKey: `free:${ctx.org.id}:${lookups[0]}:${Math.floor(Date.now() / 60_000)}`,
      });
      const result = await syncSubscription(subscription);
      if (result !== "applied") {
        return {
          ok: false,
          message: "Stripe didn't start the plan. Try again, or contact support.",
        };
      }
      productEvent(ctx, "plan_started_free", { plan });
      return { ok: true, started: true };
    }
    const atSignUp = ctx.billing.entitlement.mode === "needs_card";
    const base = atSignUp
      ? `${env().BETTER_AUTH_URL}/start/${slug}`
      : `${env().BETTER_AUTH_URL}/o/${slug}/settings/billing`;
    let trialEnd: number | null;
    if (ctx.billing.state.account?.cardRequired) {
      // A card at sign-up: the trial runs from today (30 days for an owner's first company).
      const days = signupTrialDaysFor(ctx.billing.state);
      trialEnd = days ? Math.floor(Date.now() / 1000) + days * 86_400 : null;
    } else {
      // Chosen during early access or the free trial: nothing is charged until the trial is over.
      const chargeOn = firstChargeOn(ctx.billing.entitlement, ctx.billing.companyCreatedOn);
      trialEnd = chargeOn ? Math.floor(new Date(`${chargeOn}T00:00:00Z`).getTime() / 1000) : null;
    }
    const embedded = Boolean(stripePublishableKey());
    // A paid plan takes the card now; the free plan asks for none and has no trial.
    const terms = checkoutTerms(items, trialEnd, Date.now() / 1000);
    // Where Checkout comes back to: the same picker, with the same parts ticked.
    const back = `plan=${encodeURIComponent(plan)}&billing=${choice.interval}`;
    const session = await createCheckoutSession({
      customerId,
      orgId: ctx.org.id,
      trialEnd: terms.trialEnd,
      paymentMethodCollection: terms.paymentMethodCollection,
      theme: choice.theme,
      replacesSubscriptionId: upgradingFromFree ? (active?.stripeSubscriptionId ?? null) : null,
      upgradeFrom,
      priceIds,
      page: embedded
        ? { embedded: true, returnUrl: `${base}?checkout=done` }
        : {
            embedded: false,
            successUrl: `${base}?checkout=done`,
            cancelUrl: `${base}?checkout=cancelled&${back}`,
          },
    });
    productEvent(ctx, "plan_checkout_started", {
      plan,
      interval: choice.interval,
      fromFreeInvoicing: upgradingFromFree,
      upgradeFrom,
    });
    if (session.ui !== "hosted" && session.client_secret) {
      return { ok: true, clientSecret: session.client_secret, ui: session.ui };
    }
    if (session.url) return { ok: true, url: session.url };
    return {
      ok: false,
      message: "Stripe didn't start the payment. Try again, or contact support.",
    };
  } catch (error) {
    if (error instanceof StripeError) return { ok: false, message: error.message };
    throw error;
  }
}

/**
 * After Checkout: reads the company's subscriptions from Stripe and records them, so the company
 * opens even when Stripe's webhook is slow or didn't arrive. Returns whether one is now recorded.
 */
export async function syncFromStripeAction(slug: string): Promise<{ ok: boolean }> {
  const ctx = await getOrgContext(slug);
  if (ctx.role !== "owner" || !stripeConfigured()) return { ok: false };
  const customerId = ctx.billing.state.account?.stripeCustomerId;
  if (!customerId) return { ok: false };
  try {
    const live = (await listSubscriptions(customerId)).filter(
      (s) => s.status !== "canceled" && s.status !== "incomplete_expired",
    );
    let applied = false;
    // Oldest first, so a paid plan that replaced the free plan is recorded last.
    for (const subscription of live.reverse()) {
      if ((await syncSubscription(subscription)) === "applied") applied = true;
    }
    return { ok: applied };
  } catch (error) {
    if (error instanceof StripeError) return { ok: false };
    throw error;
  }
}

/** Stripe's customer portal: card, invoices and cancelling (plans change in the app). */
export async function openPortalAction(slug: string): Promise<BillingResult> {
  const { ctx, denied } = await ownerContext(slug);
  if (denied) return { ok: false, message: denied };
  const customerId = ctx.billing.state.account?.stripeCustomerId;
  if (!customerId)
    return { ok: false, message: "There's no billing account yet. Choose a plan first." };
  try {
    const session = await createPortalSession({
      customerId,
      // `portal=done` makes the page read the subscription back from Stripe on return.
      returnUrl: `${env().BETTER_AUTH_URL}/o/${slug}/settings/billing?portal=done`,
    });
    return { ok: true, url: session.url };
  } catch (error) {
    if (error instanceof StripeError) return { ok: false, message: error.message };
    throw error;
  }
}
