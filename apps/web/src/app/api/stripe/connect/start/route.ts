import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { getInvoicingContext } from "@/server/invoicing";
import { isOrgAdmin } from "@/server/org";
import { CONNECT_STATE_COOKIE, connectReady, startConnect } from "@/server/stripe-connect";

/**
 * "Connect Stripe" (Invoicing → Settings → Payments): sends an owner or admin to Stripe's consent
 * page with a signed state, and keeps the state's nonce in a cookie only the callback reads.
 */
export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get("company") ?? "";
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return new Response("Not found", { status: 404 });
  const ctx = await getInvoicingContext(slug);
  const back = new URL(`/o/${slug}/invoicing/settings`, request.url);
  back.searchParams.set("tab", "payments");
  if (!isOrgAdmin(ctx) || !connectReady()) {
    back.searchParams.set("stripe", "failed");
    return NextResponse.redirect(back, 303);
  }
  const { url, nonce } = startConnect(ctx);
  (await cookies()).set(CONNECT_STATE_COOKIE, nonce, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/stripe/connect",
    maxAge: 30 * 60,
  });
  return NextResponse.redirect(url, 303);
}
