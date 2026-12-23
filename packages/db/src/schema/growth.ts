import { sql } from "drizzle-orm";
import {
  check,
  date,
  integer,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { organization, user } from "./auth";
import { tenantIsolationPolicy } from "./tenancy";

/**
 * Where each account came from (the first utm tags and referring site, kept in a cookie until
 * sign-up). Not a company's data, so no organization: the app may only add rows, and reads go
 * through `platform_signup_sources()`, which gives totals and never a person.
 */
export const signupSources = pgTable(
  "signup_sources",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    source: text("source"),
    medium: text("medium"),
    campaign: text("campaign"),
    referrer: text("referrer"),
    landing: text("landing"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  () => [
    pgPolicy("signup_sources_insert", { as: "permissive", for: "insert", withCheck: sql`true` }),
  ],
);

/**
 * Which screens a company's people open: one row per company, person, day (UTC) and screen
 * area ("invoicing", "accounting/reports"), counting visits. Never what's on the screen. Written
 * by the app inside withOrg(); platform admins read it only as totals through
 * `platform_companies()` and `platform_company_usage()`.
 */
export const usageDays = pgTable(
  "usage_days",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    day: date("day").notNull().default(sql`(now() at time zone 'utc')::date`),
    area: text("area").notNull(),
    visits: integer("visits").notNull().default(1),
    lastAt: timestamp("last_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.day, t.area, t.userId] }),
    check("usage_days_area_valid", sql`${t.area} ~ '^[a-z][a-z-]{0,39}(/[a-z][a-z-]{0,39})?$'`),
    tenantIsolationPolicy("usage_days", t.organizationId),
  ],
);
