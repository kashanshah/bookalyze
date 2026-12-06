import { env } from "@/server/env";
import { runInvoicingJob } from "@/server/invoicing-jobs";
import { jobStep, logInfo } from "@/server/log";

/**
 * The invoicing job, every 4 hours (vercel.json) in the same slot as the other jobs, so the
 * database wakes once for all of them and sleeps in between. Vercel Cron calls it with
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
