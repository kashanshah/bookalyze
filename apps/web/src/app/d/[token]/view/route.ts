import { clientIp, withinLimit } from "@/server/hosted-limits";
import { recordHostedView } from "@/server/invoicing-hosted";
import { logWarn } from "@/server/log";

/**
 * The hosted page's script calls this once it has loaded, to record that the customer opened the
 * document. Robots, link scanners and prefetches never run the script, so they don't count.
 */
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const purpose = request.headers.get("sec-purpose") ?? request.headers.get("purpose") ?? "";
  if (/prefetch|prerender/i.test(purpose)) return new Response(null, { status: 204 });
  if (!withinLimit(`view:${clientIp(request.headers)}`, 60, 60_000)) {
    return new Response(null, { status: 429 });
  }
  try {
    await recordHostedView(token, request.headers.get("user-agent"));
  } catch (error) {
    logWarn("invoicing.view_record_failed", {}, error);
  }
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
