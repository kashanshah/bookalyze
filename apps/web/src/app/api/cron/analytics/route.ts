import { sendDueAnalyticsDigests } from "@/server/analytics-digest";
import { env } from "@/server/env";
import { jobStep, logInfo } from "@/server/log";

/**
 * The weekly analytics email, checked every 4 hours with the other jobs (vercel.json): each
 * company's goes out on the first run from 8 on Monday morning in its own time zone. Vercel Cron
 * calls it with "Authorization: Bearer $CRON_SECRET"; anything else is refused.
 */
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = env().CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const started = Date.now();
  const digests = await jobStep("analytics", "digests", () => sendDueAnalyticsDigests(45_000));
  logInfo("job.analytics", { ms: Date.now() - started, digests });
  return Response.json({ digests });
}
