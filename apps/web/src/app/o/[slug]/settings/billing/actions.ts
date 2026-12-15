"use server";

import {
  checkoutTerms,
  firstChargeOn,
  isFreePackage,
  isFreePlan,
  priceLookupKey,
  SOLD_PACKAGE_KEYS,
} from "@bookalyze/core";
import { getDb, saveBillingCustomer, withBillingWriter } from "@bookalyze/db";
import { z } from "zod";
import { productEvent } from "@/server/analytics";
import { audit } from "@/server/audit";
import { signupTrialDaysFor } from "@/server/billing";
import { syncSubscription } from "@/server/billing-webhook";
import { env } from "@/server/env";
import { getOrgContext } from "@/server/org";
import {
  createCheckoutSession,
  createCustomer,
  createPortalSession,
  createSubscription,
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
  /** Free invoicing: started straight away, with no payment page. */
  | { ok: true; started: true }
  | { ok: false; message: string };

const selection = z.object({
  package: z.enum(SOLD_PACKAGE_KEYS as [string, ...string[]]),
  interval: z.enum(["month", "year"]),
  /** The app's theme, so the card form matches it. */
  theme: z.enum(["light", "dark"]).optional(),
});

async function ownerContext(slug: string) {
  const ctx = await getOrgContext(slug);
  if (ctx.role !== "owner") return { ctx, denied: "Only owners can change the plan." };
  if (!stripeConfigured()) return { ctx, denied: "Billing isn't set up yet." };
  return { ctx, denied: null };
}

/** Starts Stripe Checkout for a package: the card form for our page, or where to send the browser. */
export async function startCheckoutAction(slug: string, input: unknown): Promise<CheckoutResult> {
  const { ctx, denied } = await ownerContext(slug);
  if (denied) return { ok: false, message: denied };
  const parsed = selection.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Choose a plan first." };
  const choice = parsed.data as {
    package: (typeof SOLD_PACKAGE_KEYS)[number];
    interval: "month" | "year";
    theme?: "light" | "dark";
  };
  const active = ctx.billing.state.subscription;
  const itemKeys = ctx.billing.state.items.map((i) => i.itemKey);
  const live = active && !["canceled", "incomplete_expired"].includes(active.status);
  // From free invoicing, a paid package is bought in Checkout (it takes the card); the free
  // subscription is cancelled once the new one starts.
  const upgradingFromFree = Boolean(live && isFreePlan(itemKeys)) && !isFreePackage(choice.package);
  if (live && !upgradingFromFree) {
    return { ok: false, message: "You already have a plan. Use Manage billing to change it." };
  }
  try {
    // One package per subscription, so Stripe's customer portal can switch between them.
    const lookups = [priceLookupKey(choice.package, choice.interval)];
    const prices = await pricesByLookupKey(lookups);
    const missing = lookups.filter((l) => !prices.has(l));
    if (missing.length) {
      return { ok: false, message: `Stripe has no price for ${missing.join(", ")} yet.` };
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
    if (isFreePackage(choice.package)) {
      // $0 needs no card, so there's no payment page: Stripe records it and the company opens.
      // The key stops a double tap from starting two (Stripe keeps keys for a day; a minute is
      // enough here and lets someone start again after cancelling).
      const subscription = await createSubscription({
        customerId,
        orgId: ctx.org.id,
        priceId: prices.get(lookups[0] ?? "")?.id ?? "",
        idempotencyKey: `free:${ctx.org.id}:${lookups[0]}:${Math.floor(Date.now() / 60_000)}`,
      });
      const result = await syncSubscription(subscription);
      if (result !== "applied") {
        return {
          ok: false,
          message: "Stripe didn't start the plan. Try again, or contact support.",
        };
      }
      productEvent(ctx, "plan_started_free", { package: choice.package });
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
    // A paid package takes the card now; free invoicing asks for none and has no trial.
    const terms = checkoutTerms(choice.package, trialEnd, Date.now() / 1000);
    const session = await createCheckoutSession({
      customerId,
      orgId: ctx.org.id,
      trialEnd: terms.trialEnd,
      paymentMethodCollection: terms.paymentMethodCollection,
      theme: choice.theme,
      replacesSubscriptionId: upgradingFromFree ? (active?.stripeSubscriptionId ?? null) : null,
      priceIds: lookups.map((l) => prices.get(l)?.id ?? ""),
      page: embedded
        ? { embedded: true, returnUrl: `${base}?checkout=done` }
        : {
            embedded: false,
            successUrl: `${base}?checkout=done`,
            cancelUrl: `${base}?checkout=cancelled`,
          },
    });
    productEvent(ctx, "plan_checkout_started", {
      package: choice.package,
      interval: choice.interval,
      fromFreeInvoicing: upgradingFromFree,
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
    // Oldest first, so a paid plan that replaced free invoicing is recorded last.
    for (const subscription of live.reverse()) {
      if ((await syncSubscription(subscription)) === "applied") applied = true;
    }
    return { ok: applied };
  } catch (error) {
    if (error instanceof StripeError) return { ok: false };
    throw error;
  }
}

/** Stripe's customer portal: card, invoices, change plan, cancel. */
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
