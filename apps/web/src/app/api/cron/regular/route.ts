import { runScheduledRegularJobs } from "@/server/background";
import { env } from "@/server/env";

/**
 * The regular job, twice a day (vercel.json, 00:00 and 12:00 UTC; the daily job shares the 00:00
 * slot so the database wakes once for both). Vercel Cron calls it with "Authorization: Bearer
 * $CRON_SECRET"; anything else is refused. It brings in new marketplace orders, sends due review
 * requests, makes recurring invoices and reminders, and checks due listing watches
 * (server/background.ts). In between, opening the app catches up when it's been over 4 hours.
 */
export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = env().CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  return Response.json(await runScheduledRegularJobs(280_000));
}
