import { type SQL, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  foreignKey,
  integer,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { organization } from "./auth";
import { currentOrgId } from "./tenancy";

/**
 * Billing (Stripe). A company's members may read these rows; only `withBillingWriter()` (the
 * Stripe webhook, and Checkout recording the customer) may write them, so nobody can give their
 * company a plan from inside the app.
 */

const billingWriter = sql`current_setting('app.billing_writer', true) = 'on'`;

function billingPolicies(name: string, orgColumn: AnyPgColumn) {
  const tenant: SQL = sql`${orgColumn} = ${currentOrgId}`;
  const writer: SQL = sql`${orgColumn} = ${currentOrgId} and ${billingWriter}`;
  return [
    pgPolicy(`${name}_read`, { as: "permissive", for: "select", using: tenant }),
    pgPolicy(`${name}_insert`, { as: "permissive", for: "insert", withCheck: writer }),
    pgPolicy(`${name}_update`, {
      as: "permissive",
      for: "update",
      using: writer,
      withCheck: writer,
    }),
    pgPolicy(`${name}_delete`, { as: "permissive", for: "delete", using: writer }),
  ];
}

/**
 * Every item key a subscription may hold: core's billing catalogue, packages and add-ons, retired
 * ones included. The check on `subscription_items` is made from this list, so a new key in core
 * goes here too, with a migration (`billing.test.ts` compares the two).
 */
export const SUBSCRIPTION_ITEM_KEYS = [
  "books",
  "seller",
  "seller_reviews",
  "seller_stock",
  "seller_plus",
  "reviews_only",
  "invoicing_free",
  "invoicing_pro",
  "books_invoicing_pro",
  "stock",
  "reviews",
  "invoicing_pro_add_on",
] as const;

/**
 * One row per company that has started Checkout (its Stripe customer), or that was created
 * since a card is asked for at sign-up (`card_required`, before it has a customer).
 */
export const billingAccounts = pgTable(
  "billing_accounts",
  {
    organizationId: uuid("organization_id")
      .primaryKey()
      .references(() => organization.id, { onDelete: "cascade" }),
    stripeCustomerId: text("stripe_customer_id"),
    /**
     * Created since sign-up asks for a card: the company opens only once its owner has chosen a
     * plan in Checkout. Companies from before carry on as they were and are asked for a card.
     */
    cardRequired: boolean("card_required").notNull().default(false),
    /** Days free before the first charge: 30 for an owner's first company, 0 for more. */
    trialDays: integer("trial_days").notNull().default(0),
    /**
     * When billing starts for this company, if not the global BILLING_STARTS_ON (set by the
     * platform owner, e.g. for a company that wants to pay before everyone else).
     */
    startsOn: date("starts_on"),
    /**
     * When a live paid plan was first recorded (the webhook sets it). Once set, no plan chosen
     * later gets a trial, even after cancelling and coming back through free invoicing.
     */
    trialUsedAt: timestamp("trial_used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("billing_accounts_customer_key").on(t.stripeCustomerId),
    check("billing_accounts_trial_days_valid", sql`${t.trialDays} between 0 and 90`),
    ...billingPolicies("billing_accounts", t.organizationId),
  ],
);

/** The company's Stripe subscription, as the webhook last reported it. */
export const subscriptions = pgTable(
  "subscriptions",
  {
    organizationId: uuid("organization_id")
      .primaryKey()
      .references(() => organization.id, { onDelete: "cascade" }),
    stripeSubscriptionId: text("stripe_subscription_id").notNull(),
    /** Stripe's status: active, trialing, past_due, unpaid, canceled, incomplete… */
    status: text("status").notNull(),
    interval: text("interval").notNull(),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    /** The last failed payment, cleared when one succeeds. */
    paymentFailedAt: timestamp("payment_failed_at", { withTimezone: true }),
    /** Stripe's event time of the last change applied, so an older event can't undo a newer one. */
    stripeUpdatedAt: timestamp("stripe_updated_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("subscriptions_stripe_key").on(t.stripeSubscriptionId),
    check("subscriptions_interval_valid", sql`${t.interval} in ('month', 'year')`),
    ...billingPolicies("subscriptions", t.organizationId),
  ],
);

/** What the subscription pays for: a package and any add-ons. */
export const subscriptionItems = pgTable(
  "subscription_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull(),
    itemKey: text("item_key").notNull(),
    stripeItemId: text("stripe_item_id").notNull(),
    stripePriceId: text("stripe_price_id").notNull(),
  },
  (t) => [
    foreignKey({
      name: "subscription_items_subscription_fk",
      columns: [t.organizationId],
      foreignColumns: [subscriptions.organizationId],
    }).onDelete("cascade"),
    uniqueIndex("subscription_items_key").on(t.organizationId, t.itemKey),
    check(
      "subscription_items_key_valid",
      sql`${t.itemKey} in (${sql.raw(SUBSCRIPTION_ITEM_KEYS.map((k) => `'${k}'`).join(", "))})`,
    ),
    ...billingPolicies("subscription_items", t.organizationId),
  ],
);
