import type { VerdictSnapshot } from "@bookalyze/core";
import { sql } from "drizzle-orm";
import {
  check,
  date,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { organization, user } from "./auth";
import { tenantIsolationPolicy } from "./tenancy";

/**
 * Analytics → Products to act on: the company's own thresholds for each warning sign (core
 * `DEFAULT_ANALYTICS_THRESHOLDS` until saved).
 */
export const analyticsSettings = pgTable(
  "analytics_settings",
  {
    organizationId: uuid("organization_id")
      .primaryKey()
      .references(() => organization.id, { onDelete: "cascade" }),
    minMarginPct: smallint("min_margin_pct").notNull(),
    minRoiPct: smallint("min_roi_pct").notNull(),
    maxDaysOfStock: smallint("max_days_of_stock").notNull(),
    maxStockAgeDays: smallint("max_stock_age_days").notNull(),
    minUnits: integer("min_units").notNull(),
    updatedBy: uuid("updated_by").references(() => user.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "analytics_settings_valid",
      sql`${t.minMarginPct} between -100 and 100 and ${t.minRoiPct} between -100 and 1000
        and ${t.maxDaysOfStock} between 1 and 730 and ${t.maxStockAgeDays} between 1 and 730
        and ${t.minUnits} between 1 and 100000`,
    ),
    tenantIsolationPolicy("analytics_settings", t.organizationId),
  ],
);

/**
 * The weekly analytics email's memory: the Monday of the last week it went out for (or was due
 * with nothing to say), and each row's suggestion then, so the next one lists only what's new.
 */
export const analyticsDigests = pgTable(
  "analytics_digests",
  {
    organizationId: uuid("organization_id")
      .primaryKey()
      .references(() => organization.id, { onDelete: "cascade" }),
    lastWeekOf: date("last_week_of").notNull(),
    verdicts: jsonb("verdicts").$type<VerdictSnapshot>().notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [tenantIsolationPolicy("analytics_digests", t.organizationId)],
);

/** Owners and admins who switched the weekly analytics email off for themselves. */
export const analyticsDigestOptOuts = pgTable(
  "analytics_digest_opt_outs",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.userId] }),
    tenantIsolationPolicy("analytics_digest_opt_outs", t.organizationId),
  ],
);
