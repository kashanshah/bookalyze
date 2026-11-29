import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  date,
  foreignKey,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { journalEntries } from "./accounting";
import { organization } from "./auth";
import { tenantIsolationPolicy } from "./tenancy";

/**
 * Pay now through Stripe Connect (docs/INVOICING.md §8, PR 7). The company's own Stripe account
 * is on `invoicing_settings`; payments are `document_payments` into the Stripe clearing account.
 * These two tables are the webhook's memory (each event handled once) and the payouts from
 * Stripe to the company's bank, matched to their bank deposits.
 */

/** Connect webhook events already handled, per company: Stripe resends, we act once. */
export const stripeConnectEvents = pgTable(
  "stripe_connect_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    eventId: text("event_id").notNull(),
    type: text("type").notNull(),
    /** What the app did: "applied", "ignored"… */
    result: text("result").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("stripe_connect_events_event_key").on(t.eventId),
    check("stripe_connect_events_event_id_format", sql`${t.eventId} ~ '^evt_[A-Za-z0-9]+$'`),
    tenantIsolationPolicy("stripe_connect_events", t.organizationId),
  ],
);

/**
 * A payout from the company's Stripe balance to its bank (Stripe's `payout.paid`). Once its bank
 * deposit is found, the deposit is moved onto the Stripe clearing account (the shared deposit
 * matcher), so the payout leaves clearing instead of counting as income again.
 */
export const stripePayouts = pgTable(
  "stripe_payouts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    stripeAccountId: text("stripe_account_id").notNull(),
    payoutId: text("payout_id").notNull(),
    /** paid, failed or canceled. */
    status: text("status").notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    /** Positive: money to the bank. Negative: Stripe took money from the bank. */
    amount: numeric("amount", { precision: 20, scale: 4 }).notNull(),
    arrivalDate: date("arrival_date").notNull(),
    depositEntryId: uuid("deposit_entry_id"),
    depositOriginalEntryId: uuid("deposit_original_entry_id"),
    /** Off once someone unmatched it: the job doesn't match it again by itself. */
    autoMatch: boolean("auto_match").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique("stripe_payouts_org_id_key").on(t.organizationId, t.id),
    unique("stripe_payouts_payout_key").on(t.organizationId, t.payoutId),
    foreignKey({
      name: "stripe_payouts_deposit_entry_fk",
      columns: [t.organizationId, t.depositEntryId],
      foreignColumns: [journalEntries.organizationId, journalEntries.id],
    }),
    foreignKey({
      name: "stripe_payouts_deposit_original_entry_fk",
      columns: [t.organizationId, t.depositOriginalEntryId],
      foreignColumns: [journalEntries.organizationId, journalEntries.id],
    }),
    check("stripe_payouts_status_valid", sql`${t.status} in ('paid', 'failed', 'canceled')`),
    tenantIsolationPolicy("stripe_payouts", t.organizationId),
  ],
);
