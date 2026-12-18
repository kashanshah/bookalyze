"use server";

import { headers } from "next/headers";
import { clientIp, withinLimit } from "@/server/hosted-limits";
import { answerHostedQuote, hostedDocumentForPdf } from "@/server/invoicing-hosted";
import { cancelSubscriptionFromLink } from "@/server/invoicing-subscriptions";
import { startPayNow } from "@/server/stripe-connect";

/** The customer accepts or declines a quote on its page (no sign-in: the link is the key). */
export async function answerQuoteFromLinkAction(token: string, input: unknown) {
  const h = await headers();
  if (
    typeof token !== "string" ||
    !withinLimit(`answer:${token}`, 5, 10 * 60_000) ||
    !withinLimit(`answer-ip:${clientIp(h)}`, 20, 10 * 60_000)
  ) {
    return { ok: false as const, message: "Too many tries. Wait a few minutes and try again." };
  }
  return answerHostedQuote(token, input);
}

/**
 * Opens Stripe's card form on the document's page: a Checkout Session on the company's Stripe
 * account for what's owed. Asked for by the page itself (not a link), so link scanners never
 * start a payment. Without the publishable key it answers with Stripe's own page instead.
 */
export async function startPaymentFromLinkAction(
  token: string,
  options: { agreed?: boolean } = {},
): Promise<
  | {
      ok: true;
      embedded: {
        clientSecret: string;
        publishableKey: string;
        account: string;
        ui: "elements" | "page";
      };
    }
  | { ok: true; url: string }
  | { ok: false; message: string }
> {
  const h = await headers();
  if (typeof token !== "string" || !withinLimit(`pay:${clientIp(h)}`, 20, 60_000)) {
    return { ok: false, message: "Too many tries. Wait a minute and try again." };
  }
  const found = await hostedDocumentForPdf(token);
  if (!found) return { ok: false, message: "This can't be paid online right now." };
  return startPayNow(found.ctx, found.row.id, token, {
    embedded: true,
    agreed: options?.agreed === true,
  });
}

/**
 * The customer cancels the subscription an invoice belongs to, from its page (when the company
 * lets them). The link is the key, as for everything on the page.
 */
export async function cancelSubscriptionFromLinkAction(token: string) {
  const h = await headers();
  if (
    typeof token !== "string" ||
    !withinLimit(`cancel-sub:${token}`, 5, 10 * 60_000) ||
    !withinLimit(`cancel-sub-ip:${clientIp(h)}`, 20, 10 * 60_000)
  ) {
    return { ok: false as const, message: "Too many tries. Wait a few minutes and try again." };
  }
  return cancelSubscriptionFromLink(token);
}
