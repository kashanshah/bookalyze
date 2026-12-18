import { NextResponse } from "next/server";
import { clientIp, withinLimit } from "@/server/hosted-limits";
import { hostedDocumentForPdf, looksLikeBot } from "@/server/invoicing-hosted";
import { stripePublishableKey } from "@/server/stripe";
import { startPayNow } from "@/server/stripe-connect";

/**
 * Pay now, the link in emails and PDFs. With the card form on our own page (the publishable key
 * is set) it opens the document's page with the form showing (`?pay=open`); otherwise it sends
 * the customer to Stripe Checkout on the company's own Stripe account for what's
 * owed. A link (GET), so it works from emails too; robots and link scanners are sent to the page
 * instead of starting a payment. Anything that stops it goes back to the page with a message.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const page = new URL(`/d/${token}`, request.url);
  const back = (state?: string) => {
    if (state) page.searchParams.set("pay", state);
    return NextResponse.redirect(page, 303);
  };
  const purpose = request.headers.get("sec-purpose") ?? request.headers.get("purpose") ?? "";
  if (/prefetch|prerender/i.test(purpose) || looksLikeBot(request.headers.get("user-agent"))) {
    return back();
  }
  if (stripePublishableKey()) return back("open");
  if (!withinLimit(`pay:${clientIp(request.headers)}`, 20, 60_000)) return back("busy");
  const found = await hostedDocumentForPdf(token);
  if (!found) return new Response("Not found", { status: 404 });
  const started = await startPayNow(found.ctx, found.row.id, token);
  if (!started.ok || !("url" in started)) return back("unavailable");
  return NextResponse.redirect(started.url, 303);
}
