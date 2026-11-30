"use server";

import { revalidatePath } from "next/cache";
import { fail, getInvoicingContext, type InvoicingResult } from "@/server/invoicing";
import { isOrgAdmin } from "@/server/org";
import {
  disconnectStripe,
  matchStripePayoutsNow,
  refreshConnect,
  unmatchStripePayoutNow,
} from "@/server/stripe-connect";

const ADMINS_ONLY = "Only the company's owners and admins can change payments.";

function refresh<T extends InvoicingResult>(slug: string, result: T): T {
  if (result.ok) revalidatePath(`/o/${slug}/invoicing`, "layout");
  return result;
}

/** Reads the connected Stripe account's status again (charges, payouts, what's still due). */
export async function refreshStripeAccountAction(slug: string) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await refreshConnect(ctx));
}

/** Disconnects the company's Stripe account: Pay now stops; payments already taken stay. */
export async function disconnectStripeAction(slug: string) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await disconnectStripe(ctx));
}

/** Matches Stripe payouts to their bank deposits where exactly one deposit fits. */
export async function matchStripePayoutsAction(slug: string) {
  const ctx = await getInvoicingContext(slug);
  if (!isOrgAdmin(ctx)) return fail(ADMINS_ONLY);
  return refresh(slug, await matchStripePayoutsNow(ctx));
}

/** Undoes a payout's match: the bank deposit goes back to how it was. */
export async function unmatchStripePayoutAction(slug: string, payoutId: string) {
  const ctx = await getInvoicingContext(slug);
  if (!isOrgAdmin(ctx)) return fail(ADMINS_ONLY);
  if (!/^[0-9a-f-]{36}$/i.test(payoutId)) return fail("That payout wasn't found.");
  return refresh(slug, await unmatchStripePayoutNow(ctx, payoutId));
}
