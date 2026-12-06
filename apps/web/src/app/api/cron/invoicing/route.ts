import { env } from "@/server/env";
import { runInvoicingJob } from "@/server/invoicing-jobs";
import { jobStep, logInfo } from "@/server/log";

/**
 * Not scheduled on its own any more: /api/cron/regular (twice a day) and the catch-up when someone
 * opens the app run the same work (server/background.ts). Kept for running by hand with CRON_SECRET.
 *
 * The invoicing job. Vercel Cron calls it with
 * "Authorization: Bearer $CRON_SECRET"; anything else is refused. It makes recurring invoices,
 * adds late fees and sends payment reminders for companies that have something due.
 */
export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = env().CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const started = Date.now();
  const invoicing = await jobStep("invoicing", "run", () => runInvoicingJob(240_000));
  logInfo("job.invoicing", { ms: Date.now() - started, invoicing });
  return Response.json({ invoicing });
}
