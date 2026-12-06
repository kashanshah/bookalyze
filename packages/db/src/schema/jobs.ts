import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * When each background job last ran, across all companies (not tenant data, so no RLS). The scheduled
 * runs and the catch-up when someone opens the app both claim a job here first, so it runs at most
 * once per interval however many people sign in (see apps/web/src/server/background.ts).
 */
export const backgroundRuns = pgTable("background_runs", {
  job: text("job").primaryKey(),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }).notNull().defaultNow(),
});
