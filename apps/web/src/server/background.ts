import "server-only";
import { getDb } from "@bookalyze/db";
import { sql } from "drizzle-orm";
import { after } from "next/server";
import { runAmazonAdsJob } from "./amazon-ads-sync";
import { syncAllOrders } from "./amazon-orders";
import { runInvoicingJob } from "./invoicing-jobs";
import { checkDueListingWatches } from "./listing-watch";
import { jobStep, logError, logInfo } from "./log";
import { runAllReviewRequests } from "./reviews";
import { runWalmartAdsJob } from "./walmart-ads-sync";

/*
 * The "regular" background work: new marketplace orders (and the ad reports they collect), review
 * requests, recurring invoices with late fees and reminders, and due listing watches.
 *
 * It runs twice a day on a schedule (/api/cron/regular, vercel.json) and, in between, when someone
 * opens the app and it last ran more than CATCH_UP_AFTER_MS ago (catchUpOnVisit, from the company
 * layout). So the database sleeps when nobody is using Bookalyze, and data is fresh when someone is.
 * The daily job (/api/cron/fx-rates: rates, banks, settlements, marketplaces' finances, reminders)
 * stays once a day.
 */

const REGULAR_JOB = "regular";
/** Open the app and it's been longer than this: the regular work runs again, in the background. */
export const CATCH_UP_AFTER_MS = 4 * 60 * 60 * 1000;

/**
 * Marks a job as run now and says whether this caller should run it. With `minIntervalMs`, only when
 * it last ran longer ago than that (one atomic statement, so two visits at once can't both run it).
 */
async function claimRun(job: string, minIntervalMs?: number): Promise<boolean> {
  const db = getDb();
  const res =
    minIntervalMs === undefined
      ? await db.execute(sql`
          insert into background_runs (job, last_run_at) values (${job}, now())
          on conflict (job) do update set last_run_at = now()
          returning job`)
      : await db.execute(sql`
          insert into background_runs (job, last_run_at) values (${job}, now())
          on conflict (job) do update set last_run_at = now()
          where background_runs.last_run_at < now() - make_interval(secs => ${minIntervalMs / 1000})
          returning job`);
  return res.rows.length > 0;
}

/**
 * Runs the regular work within `budgetMs`, splitting the time between the steps (orders get the most:
 * a large first sync carries on run after run). Each step logs its own failures and never stops the rest.
 */
export async function runRegularJobs(budgetMs: number, source: "schedule" | "visit") {
  const started = Date.now();
  const share = (fraction: number) => Math.max(5_000, Math.floor(budgetMs * fraction));
  const orders = await jobStep(REGULAR_JOB, "orders", () => syncAllOrders(share(0.45)));
  const ads = await jobStep(REGULAR_JOB, "amazon_ads", () =>
    runAmazonAdsJob(share(0.08), { requestNew: false }),
  );
  const walmartAds = await jobStep(REGULAR_JOB, "walmart_ads", () =>
    runWalmartAdsJob(share(0.06), { requestNew: false }),
  );
  const reviews = await jobStep(REGULAR_JOB, "review_requests", () =>
    runAllReviewRequests(share(0.2)),
  );
  const invoicing = await jobStep(REGULAR_JOB, "invoicing", () => runInvoicingJob(share(0.12)));
  const listings = await jobStep(REGULAR_JOB, "listings", () =>
    checkDueListingWatches(share(0.09)),
  );
  const result = { orders, ads, walmartAds, reviews, invoicing, listings };
  logInfo("job.regular", { source, ms: Date.now() - started, ...result });
  return result;
}

/** The scheduled run (/api/cron/regular): always runs, and resets the catch-up clock. */
export async function runScheduledRegularJobs(budgetMs: number) {
  await claimRun(REGULAR_JOB);
  return runRegularJobs(budgetMs, "schedule");
}

/**
 * Called when someone opens a company in the app: if the regular work last ran more than 4 hours ago,
 * it runs now, after the page has been sent (the visitor doesn't wait). The database is awake for
 * the visit anyway, so this costs no extra wake-up. Never throws into the page.
 */
export function catchUpOnVisit() {
  after(async () => {
    try {
      if (!(await claimRun(REGULAR_JOB, CATCH_UP_AFTER_MS))) return;
      // Pages allow up to 60 s; leave room for the page itself. Orders carry on at the next run.
      await runRegularJobs(40_000, "visit");
    } catch (error) {
      logError("job.regular.catch_up_failed", error, {});
    }
  });
}
