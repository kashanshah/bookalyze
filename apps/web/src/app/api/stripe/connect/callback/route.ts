import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { getInvoicingContext } from "@/server/invoicing";
import { logWarn } from "@/server/log";
import { CONNECT_STATE_COOKIE, finishConnect, readConnectState } from "@/server/stripe-connect";

/**
 * Where Stripe sends someone back after its consent page. The state must be ours, unexpired, for
 * this browser (its cookie) and for the signed-in owner or admin who started; then the code
 * becomes the company's connected account.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const jar = await cookies();
  const nonce = jar.get(CONNECT_STATE_COOKIE)?.value;
  jar.delete({ name: CONNECT_STATE_COOKIE, path: "/api/stripe/connect" });
  const state = readConnectState(url.searchParams.get("state"), nonce);
  if (!state) {
    logWarn("stripe_connect.callback_state_refused", { hasCookie: Boolean(nonce) });
    return NextResponse.redirect(new URL("/", request.url), 303);
  }
  const back = (result: "connected" | "declined" | "failed", message?: string) => {
    const to = new URL(`/o/${state.slug}/invoicing/settings`, request.url);
    to.searchParams.set("stripe", result);
    if (message) to.searchParams.set("message", message.slice(0, 300));
    to.searchParams.set("tab", "payments");
    return NextResponse.redirect(to, 303);
  };
  const ctx = await getInvoicingContext(state.slug);
  if (ctx.org.id !== state.orgId || ctx.session.user.id !== state.userId) {
    return back("failed", "Only the person who started connecting can finish it.");
  }
  if (url.searchParams.get("error")) return back("declined");
  const code = url.searchParams.get("code");
  if (!code || code.length > 500) return back("failed", "Stripe didn't send a sign-in code.");
  const result = await finishConnect(ctx, code);
  return result.ok ? back("connected") : back("failed", result.message);
}
