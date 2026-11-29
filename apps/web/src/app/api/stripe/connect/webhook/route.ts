import { env } from "@/server/env";
import { logError } from "@/server/log";
import { verifyStripeSignature } from "@/server/stripe";
import { handleConnectEvent } from "@/server/stripe-connect";

/**
 * Stripe Connect's webhook (events on companies' own Stripe accounts: Pay now payments, refunds,
 * disputes, payouts, account changes). Its own endpoint and secret, apart from billing's
 * /api/stripe/webhook. Unsigned requests are refused; each event is handled once; 500 on a
 * database or Stripe hiccup so Stripe retries.
 */
export async function POST(request: Request) {
  const secret = env().STRIPE_CONNECT_WEBHOOK_SECRET;
  if (!secret) return new Response("Not configured", { status: 503 });
  const body = await request.text();
  if (!verifyStripeSignature(secret, request.headers.get("stripe-signature"), body)) {
    return new Response("Unauthorized", { status: 401 });
  }
  let event: unknown;
  try {
    event = JSON.parse(body);
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  try {
    const result = await handleConnectEvent(event);
    return Response.json({ result });
  } catch (error) {
    logError("stripe_connect.webhook_failed", error, {
      type: String((event as { type?: unknown }).type ?? ""),
    });
    return new Response("Error", { status: 500 });
  }
}
