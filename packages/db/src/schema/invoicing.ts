import {
  BUILTIN_TEMPLATE_NAMES,
  type ConnectAccountSnapshot,
  DOCUMENT_STATUSES,
  INVOICE_DOCUMENT_KINDS,
  LINE_TYPES,
  PAYMENT_TERMS,
} from "@bookalyze/core";
import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { accounts, contacts, journalEntries } from "./accounting";
import { organization, user } from "./auth";
import { products } from "./inventory";
import { currencies } from "./reference";
import { tenantIsolationPolicy } from "./tenancy";

/**
 * Invoicing (docs/INVOICING.md). Every document a company sends customers lives in `documents`
 * (invoices, quotes, credit notes, receipts…), with its lines, payments and a timeline of what
 * happened to it. Numbers come from `document_series`, one counter per kind that never goes
 * backwards. Issued documents keep a snapshot of everything printed (`data`), so later edits to
 * the company, customer or template never change them.
 */

const inList = (values: readonly string[]) =>
  sql.raw(values.map((v) => `'${v.replace(/'/g, "''")}'`).join(", "));

/** The built-in templates (core `invoicing/templates`), by name. */
export const BUILTIN_TEMPLATES = BUILTIN_TEMPLATE_NAMES;
export type BuiltinTemplate = (typeof BUILTIN_TEMPLATES)[number];

export const PAYMENT_METHODS = [
  "bank_transfer",
  "card",
  "cash",
  "cheque",
  "stripe",
  "credit",
  "other",
  /** An early-payment discount taken off what's owed (Dr Sales discounts, Cr receivable). */
  "discount",
  /**
   * What banks took out of a payment on its way, settled so the invoice is paid (Dr a bank
   * charges expense, Cr receivable). Core `invoicing/bank-fees`.
   */
  "bank_fee",
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const DOCUMENT_SOURCES = [
  "manual",
  "recurring",
  "converted",
  "marketplace_order",
  "api",
  "bulk",
  "late_fee",
] as const;

export const RECURRING_FREQUENCIES = ["week", "month", "quarter", "year"] as const;

/** One row per company: how its documents look and behave by default. */
export const invoicingSettings = pgTable(
  "invoicing_settings",
  {
    organizationId: uuid("organization_id")
      .primaryKey()
      .references(() => organization.id, { onDelete: "cascade" }),
    defaultTerms: text("default_terms").notNull().default("net_30"),
    taxMode: text("tax_mode").notNull().default("exclusive"),
    /** Printed on every document unless changed on it. */
    defaultNotes: text("default_notes"),
    defaultFooter: text("default_footer"),
    /** How to pay without a card: bank details, Interac e-Transfer, IBAN… */
    paymentInstructions: text("payment_instructions"),
    /** Where sales post when a line has no account of its own. */
    incomeAccountId: uuid("income_account_id"),
    /** A built-in template per kind, or a custom template's id: { invoice: "modern", … }. */
    defaultTemplates: jsonb("default_templates")
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    /**
     * Reminder schedule: days relative to the due date (negative before, positive after), and
     * (Pro) `repeatDays`: after the last step, keep reminding every so many days until paid.
     */
    reminders: jsonb("reminders")
      .$type<{ enabled: boolean; days: number[]; repeatDays?: number | null }>()
      .notNull()
      .default({ enabled: true, days: [-3, 1, 7, 14] }),
    /** Pro: { kind: "percent" | "amount", value, afterDays, repeatDays? } or null. */
    lateFee: jsonb("late_fee").$type<Record<string, unknown> | null>(),
    /** Pro: an early-payment discount, { percent: "2", days: 10 } (core `parseEarlyDiscount`). */
    earlyDiscount: jsonb("early_discount").$type<{ percent: string; days: number } | null>(),
    /** Pro: email subject and body per document kind and reminder. */
    emailTemplates: jsonb("email_templates")
      .$type<Record<string, { subject: string; body: string }>>()
      .notNull()
      .default({}),
    /** Pro: renamed or translated labels for printing: { "Bill to": "Facturer à" }. */
    labels: jsonb("labels").$type<Record<string, string>>().notNull().default({}),
    /** Pro: extra fields on documents, lines and customers (core `parseCustomFieldDefs`). */
    customFields: jsonb("custom_fields")
      .$type<
        {
          key: string;
          label: string;
          on: "document" | "line" | "customer";
          type?: "text" | "textarea" | "number" | "date" | "select";
          options?: string[];
          showOnPdf?: boolean;
        }[]
      >()
      .notNull()
      .default([]),
    /**
     * The company's contact details printed on its documents (the company profile has none).
     * Blank leaves them off.
     */
    sellerEmail: text("seller_email"),
    sellerPhone: text("seller_phone"),
    sellerWebsite: text("seller_website"),
    /** Send a copy of each emailed document to the sender. */
    copyMe: boolean("copy_me").notNull().default(false),
    /**
     * Print "Made with Bookalyze" with Invoicing Pro (it's always there without Pro). Off by
     * default; some companies like to show it.
     */
    showBadge: boolean("show_badge").notNull().default(false),
    /** Stripe Connect: the company's own Stripe account, once connected. */
    stripeAccountId: text("stripe_account_id"),
    stripeAccountStatus: text("stripe_account_status"),
    /** What Stripe last said about the account (charges, payouts, what's still due). */
    stripeAccount: jsonb("stripe_account").$type<ConnectAccountSnapshot | null>(),
    stripeConnectedAt: timestamp("stripe_connected_at", { withTimezone: true }),
    stripeConnectedBy: uuid("stripe_connected_by").references(() => user.id, {
      onDelete: "set null",
    }),
    updatedBy: uuid("updated_by").references(() => user.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    foreignKey({
      name: "invoicing_settings_income_account_fk",
      columns: [t.organizationId, t.incomeAccountId],
      foreignColumns: [accounts.organizationId, accounts.id],
    }),
    check("invoicing_settings_terms_valid", sql`${t.defaultTerms} in (${inList(PAYMENT_TERMS)})`),
    check("invoicing_settings_tax_mode_valid", sql`${t.taxMode} in ('exclusive', 'inclusive')`),
    check(
      "invoicing_settings_seller_contact_length",
      sql`coalesce(length(${t.sellerEmail}), 0) <= 200 and coalesce(length(${t.sellerPhone}), 0) <= 60 and coalesce(length(${t.sellerWebsite}), 0) <= 200`,
    ),
    uniqueIndex("invoicing_settings_stripe_account_key")
      .on(t.stripeAccountId)
      .where(sql`${t.stripeAccountId} is not null`),
    tenantIsolationPolicy("invoicing_settings", t.organizationId),
  ],
);

/**
 * A running number per company and kind. `next_number` only goes up: a number handed out is
 * never handed out again, even when its draft is deleted. Invoices continue the order invoices'
 * numbers (one line of invoice numbers per company).
 */
export const documentSeries = pgTable(
  "document_series",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    prefix: text("prefix").notNull(),
    suffix: text("suffix").notNull().default(""),
    nextNumber: integer("next_number").notNull().default(1),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.kind] }),
    check("document_series_kind_valid", sql`${t.kind} in (${inList(INVOICE_DOCUMENT_KINDS)})`),
    check("document_series_next_positive", sql`${t.nextNumber} > 0`),
    tenantIsolationPolicy("document_series", t.organizationId),
  ],
);

/**
 * A company's own template (Invoicing Pro): a design made in the designer (`design`, JSON blocks)
 * or uploaded HTML and CSS with {{placeholders}}. Built-in templates aren't rows.
 */
export const invoiceTemplates = pgTable(
  "invoice_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    engine: text("engine").notNull(),
    /** The built-in template it started from. */
    basedOn: text("based_on"),
    design: jsonb("design").$type<Record<string, unknown>>(),
    html: text("html"),
    css: text("css"),
    isArchived: boolean("is_archived").notNull().default(false),
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique("invoice_templates_org_id_key").on(t.organizationId, t.id),
    check("invoice_templates_name_present", sql`length(trim(${t.name})) > 0`),
    check("invoice_templates_engine_valid", sql`${t.engine} in ('design', 'html')`),
    check(
      "invoice_templates_body_present",
      sql`(${t.engine} = 'design' and ${t.design} is not null) or (${t.engine} = 'html' and ${t.html} is not null)`,
    ),
    check("invoice_templates_html_size", sql`${t.html} is null or length(${t.html}) <= 200000`),
    check("invoice_templates_css_size", sql`${t.css} is null or length(${t.css}) <= 100000`),
    tenantIsolationPolicy("invoice_templates", t.organizationId),
  ],
);

/** Products and services the company sells, ready to drop onto a document. */
export const invoiceItems = pgTable(
  "invoice_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    /** "product" or "service": a service line prints hours or units of work. */
    kind: text("kind").notNull().default("service"),
    sku: text("sku"),
    /** "hour", "kg", "box"… printed beside the quantity. */
    unit: text("unit"),
    unitPrice: numeric("unit_price", { precision: 24, scale: 4 }).notNull(),
    /** The currency the price is in; null means the company's main currency. */
    currency: char("currency", { length: 3 }).references(() => currencies.code),
    /** Tax rates added by default (ids of tax_rates). */
    taxRateIds: jsonb("tax_rate_ids").$type<string[]>().notNull().default([]),
    incomeAccountId: uuid("income_account_id"),
    /** The inventory product it is, when stock is tracked. */
    productId: uuid("product_id"),
    isArchived: boolean("is_archived").notNull().default(false),
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique("invoice_items_org_id_key").on(t.organizationId, t.id),
    uniqueIndex("invoice_items_org_name_key")
      .on(t.organizationId, sql`lower(${t.name})`)
      .where(sql`not ${t.isArchived}`),
    foreignKey({
      name: "invoice_items_income_account_fk",
      columns: [t.organizationId, t.incomeAccountId],
      foreignColumns: [accounts.organizationId, accounts.id],
    }),
    foreignKey({
      name: "invoice_items_product_fk",
      columns: [t.organizationId, t.productId],
      foreignColumns: [products.organizationId, products.id],
    }).onDelete("set null"),
    check("invoice_items_name_present", sql`length(trim(${t.name})) > 0`),
    check("invoice_items_kind_valid", sql`${t.kind} in ('product', 'service')`),
    tenantIsolationPolicy("invoice_items", t.organizationId),
  ],
);

/** A saved starting point: a customer, lines, terms, notes, template… applied in one click. */
export const documentPresets = pgTable(
  "document_presets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    kind: text("kind").notNull().default("invoice"),
    data: jsonb("data").$type<Record<string, unknown>>().notNull(),
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique("document_presets_org_id_key").on(t.organizationId, t.id),
    uniqueIndex("document_presets_org_name_key").on(t.organizationId, sql`lower(${t.name})`),
    check("document_presets_name_present", sql`length(trim(${t.name})) > 0`),
    check("document_presets_kind_valid", sql`${t.kind} in (${inList(INVOICE_DOCUMENT_KINDS)})`),
    tenantIsolationPolicy("document_presets", t.organizationId),
  ],
);

/** An invoice sent again and again on a schedule. */
export const recurringProfiles = pgTable(
  "recurring_profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    contactId: uuid("contact_id").notNull(),
    /** The document to make each time (the same shape as a preset's data). */
    blueprint: jsonb("blueprint").$type<Record<string, unknown>>().notNull(),
    frequency: text("frequency").notNull(),
    /** Every `every` weeks, months… */
    every: smallint("every").notNull().default(1),
    startsOn: date("starts_on").notNull(),
    nextOn: date("next_on"),
    endsOn: date("ends_on"),
    /** Documents still to make, when it stops after a count. */
    remaining: integer("remaining"),
    /** Email each one as soon as it's made; otherwise it waits as a draft. */
    autoSend: boolean("auto_send").notNull().default(true),
    status: text("status").notNull().default("active"),
    lastRunAt: timestamp("last_run_at", { withTimezone: true }),
    /**
     * How the customer pays: each invoice themselves (`invoice`), or as a subscription
     * (`subscription`): they agree once on the first invoice's page, paying it by card, and each
     * later invoice is paid with that saved card.
     */
    collection: text("collection").notNull().default("invoice"),
    /** A subscription's terms: the customer may cancel `anytime`, or not before it ends. */
    cancelPolicy: text("cancel_policy").notNull().default("anytime"),
    /** A subscription's side: waiting for the customer, subscribed, or cancelled. */
    subscriptionStatus: text("subscription_status"),
    /** The saved card, on the company's connected Stripe account. */
    stripeCustomerId: text("stripe_customer_id"),
    stripePaymentMethodId: text("stripe_payment_method_id"),
    /** "Visa ending 4242". */
    cardLabel: text("card_label"),
    subscribedAt: timestamp("subscribed_at", { withTimezone: true }),
    /** What the customer agreed to, when, and on which invoice. */
    consent: jsonb("consent").$type<{ text: string; at: string; documentId: string | null }>(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    /** `customer` (from an invoice page) or `company`. */
    cancelledBy: text("cancelled_by"),
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique("recurring_profiles_org_id_key").on(t.organizationId, t.id),
    foreignKey({
      name: "recurring_profiles_contact_fk",
      columns: [t.organizationId, t.contactId],
      foreignColumns: [contacts.organizationId, contacts.id],
    }),
    index("recurring_profiles_next_idx").on(t.organizationId, t.status, t.nextOn),
    check("recurring_profiles_name_present", sql`length(trim(${t.name})) > 0`),
    check(
      "recurring_profiles_frequency_valid",
      sql`${t.frequency} in (${inList(RECURRING_FREQUENCIES)})`,
    ),
    check("recurring_profiles_every_valid", sql`${t.every} between 1 and 52`),
    check("recurring_profiles_status_valid", sql`${t.status} in ('active', 'paused', 'ended')`),
    check("recurring_profiles_remaining_valid", sql`${t.remaining} is null or ${t.remaining} >= 0`),
    check(
      "recurring_profiles_collection_valid",
      sql`${t.collection} in ('invoice', 'subscription')`,
    ),
    check(
      "recurring_profiles_cancel_policy_valid",
      sql`${t.cancelPolicy} in ('anytime', 'end_of_term')`,
    ),
    check(
      "recurring_profiles_subscription_status_valid",
      sql`${t.subscriptionStatus} is null or ${t.subscriptionStatus} in ('pending', 'active', 'cancelled')`,
    ),
    check(
      "recurring_profiles_cancelled_by_valid",
      sql`${t.cancelledBy} is null or ${t.cancelledBy} in ('customer', 'company')`,
    ),
    tenantIsolationPolicy("recurring_profiles", t.organizationId),
  ],
);

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    /** The running number; null while a draft (numbers are given when issued). */
    number: integer("number"),
    /** The number as printed: "INV-2026-0012". */
    numberText: text("number_text"),
    status: text("status").notNull().default("draft"),
    contactId: uuid("contact_id"),
    currency: char("currency", { length: 3 })
      .notNull()
      .references(() => currencies.code),
    /** Main-currency units per unit of `currency`, on the issue date (1 when the same). */
    fxRate: numeric("fx_rate", { precision: 20, scale: 10 }),
    issueDate: date("issue_date").notNull(),
    dueDate: date("due_date"),
    expiryDate: date("expiry_date"),
    terms: text("terms"),
    taxMode: text("tax_mode").notNull().default("exclusive"),
    /** A title printed instead of the kind's ("Tax invoice", "Invoice for October"). */
    title: text("title"),
    reference: text("reference"),
    poNumber: text("po_number"),
    notes: text("notes"),
    footer: text("footer"),
    discount: jsonb("discount").$type<{ kind: "percent" | "amount"; value: string } | null>(),
    shipping: numeric("shipping", { precision: 24, scale: 4 }),
    shippingTaxRateIds: jsonb("shipping_tax_rate_ids").$type<string[]>().notNull().default([]),
    /** Totals, kept so lists and reports don't recompute every document. */
    subtotal: numeric("subtotal", { precision: 24, scale: 4 }).notNull().default("0"),
    discountTotal: numeric("discount_total", { precision: 24, scale: 4 }).notNull().default("0"),
    taxTotal: numeric("tax_total", { precision: 24, scale: 4 }).notNull().default("0"),
    total: numeric("total", { precision: 24, scale: 4 }).notNull().default("0"),
    amountPaid: numeric("amount_paid", { precision: 24, scale: 4 }).notNull().default("0"),
    /** A built-in template by name… */
    builtinTemplate: text("builtin_template"),
    /** …or one of the company's own. */
    templateId: uuid("template_id"),
    /**
     * Everything else printed: seller and customer details, ship-to, custom fields, export
     * details (Incoterms, origin). Frozen when issued.
     */
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    source: text("source").notNull().default("manual"),
    sourceId: text("source_id"),
    /** The document it came from or applies to: quote → invoice, invoice ← credit note. */
    relatedDocumentId: uuid("related_document_id"),
    recurringProfileId: uuid("recurring_profile_id"),
    /** The entry it posted, for kinds that post. */
    journalEntryId: uuid("journal_entry_id"),
    /** The PDF of the issued document. */
    storageKey: text("storage_key"),
    fileName: text("file_name"),
    /** The customer's link (hosted page): long, random, revocable. */
    shareToken: text("share_token"),
    issuedAt: timestamp("issued_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    viewedAt: timestamp("viewed_at", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    lastRemindedAt: timestamp("last_reminded_at", { withTimezone: true }),
    /**
     * When a void document was put away: it leaves the document lists (and their counts), but
     * keeps its number, its entries and its timeline. Null while it's listed.
     */
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    updatedBy: uuid("updated_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique("documents_org_id_key").on(t.organizationId, t.id),
    uniqueIndex("documents_org_kind_number_key")
      .on(t.organizationId, t.kind, t.number)
      .where(sql`${t.number} is not null`),
    uniqueIndex("documents_share_token_key")
      .on(t.shareToken)
      .where(sql`${t.shareToken} is not null`),
    uniqueIndex("documents_storage_key").on(t.storageKey).where(sql`${t.storageKey} is not null`),
    /** One invoice per marketplace order (PR 8): issuing again corrects it. */
    uniqueIndex("documents_marketplace_order_key")
      .on(t.organizationId, t.sourceId)
      .where(sql`${t.source} = 'marketplace_order'`),
    index("documents_org_kind_status_idx").on(t.organizationId, t.kind, t.status),
    index("documents_org_contact_idx").on(t.organizationId, t.contactId),
    index("documents_org_due_idx").on(t.organizationId, t.dueDate),
    index("documents_org_issue_idx").on(t.organizationId, t.issueDate),
    foreignKey({
      name: "documents_contact_fk",
      columns: [t.organizationId, t.contactId],
      foreignColumns: [contacts.organizationId, contacts.id],
    }),
    foreignKey({
      name: "documents_template_fk",
      columns: [t.organizationId, t.templateId],
      foreignColumns: [invoiceTemplates.organizationId, invoiceTemplates.id],
    }),
    foreignKey({
      name: "documents_related_fk",
      columns: [t.organizationId, t.relatedDocumentId],
      foreignColumns: [t.organizationId, t.id],
    }),
    foreignKey({
      name: "documents_recurring_fk",
      columns: [t.organizationId, t.recurringProfileId],
      foreignColumns: [recurringProfiles.organizationId, recurringProfiles.id],
    }),
    foreignKey({
      name: "documents_journal_entry_fk",
      columns: [t.organizationId, t.journalEntryId],
      foreignColumns: [journalEntries.organizationId, journalEntries.id],
    }),
    check("documents_kind_valid", sql`${t.kind} in (${inList(INVOICE_DOCUMENT_KINDS)})`),
    check("documents_status_valid", sql`${t.status} in (${inList(DOCUMENT_STATUSES)})`),
    check("documents_source_valid", sql`${t.source} in (${inList(DOCUMENT_SOURCES)})`),
    check("documents_tax_mode_valid", sql`${t.taxMode} in ('exclusive', 'inclusive')`),
    check("documents_number_positive", sql`${t.number} is null or ${t.number} > 0`),
    check("documents_archived_when_void", sql`${t.archivedAt} is null or ${t.status} = 'void'`),
    check(
      "documents_numbered_when_issued",
      sql`${t.status} = 'draft' or (${t.number} is not null and ${t.numberText} is not null)`,
    ),
    check("documents_fx_rate_positive", sql`${t.fxRate} is null or ${t.fxRate} > 0`),
    check("documents_one_template", sql`${t.builtinTemplate} is null or ${t.templateId} is null`),
    check(
      "documents_builtin_template_valid",
      sql`${t.builtinTemplate} is null or ${t.builtinTemplate} in (${inList(BUILTIN_TEMPLATES)})`,
    ),
    check(
      "documents_share_token_format",
      sql`${t.shareToken} is null or ${t.shareToken} ~ '^[A-Za-z0-9_-]{32,64}$'`,
    ),
    check("documents_paid_valid", sql`${t.amountPaid} >= 0`),
    /**
     * A marketplace order's sale is already in the books through its settlements: its invoice
     * never posts (core `documentPostsToBooks`).
     */
    check(
      "documents_marketplace_never_posts",
      sql`${t.source} <> 'marketplace_order' or ${t.journalEntryId} is null`,
    ),
    check("documents_due_after_issue", sql`${t.dueDate} is null or ${t.dueDate} >= ${t.issueDate}`),
    tenantIsolationPolicy("documents", t.organizationId),
  ],
);

export const documentLines = pgTable(
  "document_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    documentId: uuid("document_id").notNull(),
    position: smallint("position").notNull(),
    type: text("type").notNull().default("item"),
    itemId: uuid("item_id"),
    description: text("description").notNull().default(""),
    quantity: numeric("quantity", { precision: 20, scale: 4 }).notNull().default("1"),
    unit: text("unit"),
    unitPrice: numeric("unit_price", { precision: 24, scale: 4 }).notNull().default("0"),
    discount: jsonb("discount").$type<{ kind: "percent" | "amount"; value: string } | null>(),
    taxRateIds: jsonb("tax_rate_ids").$type<string[]>().notNull().default([]),
    /** Where its sale posts; null uses the item's, then the company's income account. */
    accountId: uuid("account_id"),
    /** quantity × price less its own discount. */
    amount: numeric("amount", { precision: 24, scale: 4 }).notNull().default("0"),
    /** Without tax, after every discount (what posts to income). */
    net: numeric("net", { precision: 24, scale: 4 }).notNull().default("0"),
    /** Custom fields and export details (HS code, origin, weight). */
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [
    unique("document_lines_position_key").on(t.organizationId, t.documentId, t.position),
    foreignKey({
      name: "document_lines_document_fk",
      columns: [t.organizationId, t.documentId],
      foreignColumns: [documents.organizationId, documents.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "document_lines_item_fk",
      columns: [t.organizationId, t.itemId],
      foreignColumns: [invoiceItems.organizationId, invoiceItems.id],
    }),
    foreignKey({
      name: "document_lines_account_fk",
      columns: [t.organizationId, t.accountId],
      foreignColumns: [accounts.organizationId, accounts.id],
    }),
    check("document_lines_type_valid", sql`${t.type} in (${inList(LINE_TYPES)})`),
    check("document_lines_position_valid", sql`${t.position} >= 0`),
    tenantIsolationPolicy("document_lines", t.organizationId),
  ],
);

/** Money received against a document (or a credit note applied to it). */
export const documentPayments = pgTable(
  "document_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    documentId: uuid("document_id").notNull(),
    /** In the document's currency. */
    amount: numeric("amount", { precision: 24, scale: 4 }).notNull(),
    paidOn: date("paid_on").notNull(),
    method: text("method").notNull(),
    /** The bank, cash or clearing account it went into. */
    accountId: uuid("account_id"),
    /** Main-currency units per unit of the document's currency on the day paid. */
    fxRate: numeric("fx_rate", { precision: 20, scale: 10 }),
    reference: text("reference"),
    notes: text("notes"),
    /** A credit note used to pay it. */
    creditDocumentId: uuid("credit_document_id"),
    journalEntryId: uuid("journal_entry_id"),
    stripePaymentIntentId: text("stripe_payment_intent_id"),
    stripeChargeId: text("stripe_charge_id"),
    stripeCheckoutSessionId: text("stripe_checkout_session_id"),
    /** Card fees, when known (Stripe): in `feeCurrency`, posted by `feeEntryId`. */
    fee: numeric("fee", { precision: 24, scale: 4 }),
    feeCurrency: char("fee_currency", { length: 3 }),
    feeEntryId: uuid("fee_entry_id"),
    /** A refund (a negative amount) of this earlier payment, e.g. a Stripe refund. */
    refundOfPaymentId: uuid("refund_of_payment_id"),
    /**
     * Money paid back to the customer (a negative amount): a payment refunded outside Stripe, or
     * unused credit on a credit note paid out.
     */
    isRefund: boolean("is_refund").notNull().default(false),
    /**
     * A bank deposit matched to this document: the deposit's entry as it was before matching
     * moved it from its category to receivable (`journal_entry_id` is the entry now). Removing
     * the payment puts the deposit back as it was.
     */
    depositOriginalEntryId: uuid("deposit_original_entry_id"),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("document_payments_org_id_key").on(t.organizationId, t.id),
    index("document_payments_document_idx").on(t.organizationId, t.documentId),
    uniqueIndex("document_payments_stripe_key")
      .on(t.stripePaymentIntentId)
      .where(sql`${t.stripePaymentIntentId} is not null`),
    foreignKey({
      name: "document_payments_document_fk",
      columns: [t.organizationId, t.documentId],
      foreignColumns: [documents.organizationId, documents.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "document_payments_credit_fk",
      columns: [t.organizationId, t.creditDocumentId],
      foreignColumns: [documents.organizationId, documents.id],
    }),
    foreignKey({
      name: "document_payments_account_fk",
      columns: [t.organizationId, t.accountId],
      foreignColumns: [accounts.organizationId, accounts.id],
    }),
    foreignKey({
      name: "document_payments_journal_entry_fk",
      columns: [t.organizationId, t.journalEntryId],
      foreignColumns: [journalEntries.organizationId, journalEntries.id],
    }),
    foreignKey({
      name: "document_payments_fee_entry_fk",
      columns: [t.organizationId, t.feeEntryId],
      foreignColumns: [journalEntries.organizationId, journalEntries.id],
    }),
    foreignKey({
      name: "document_payments_refund_of_fk",
      columns: [t.organizationId, t.refundOfPaymentId],
      foreignColumns: [t.organizationId, t.id],
    }),
    foreignKey({
      name: "document_payments_deposit_original_fk",
      columns: [t.organizationId, t.depositOriginalEntryId],
      foreignColumns: [journalEntries.organizationId, journalEntries.id],
    }),
    index("document_payments_deposit_original_idx")
      .on(t.depositOriginalEntryId)
      .where(sql`${t.depositOriginalEntryId} is not null`),
    index("document_payments_journal_entry_idx")
      .on(t.journalEntryId)
      .where(sql`${t.journalEntryId} is not null`),
    index("document_payments_refund_of_idx")
      .on(t.refundOfPaymentId)
      .where(sql`${t.refundOfPaymentId} is not null`),
    // Money in is positive; only a refund of an earlier payment goes below zero.
    check(
      "document_payments_amount_valid",
      sql`${t.amount} > 0 or (${t.amount} < 0 and (${t.refundOfPaymentId} is not null or ${t.isRefund}))`,
    ),
    check("document_payments_method_valid", sql`${t.method} in (${inList(PAYMENT_METHODS)})`),
    check("document_payments_fx_rate_positive", sql`${t.fxRate} is null or ${t.fxRate} > 0`),
    tenantIsolationPolicy("document_payments", t.organizationId),
  ],
);

/**
 * Files attached to a document (a timesheet, a contract, photos of the work): PDF or images, kept
 * in storage under the company. `on_hosted_page` shows a download link on the customer's page;
 * the send dialog can attach them to the email.
 */
export const documentAttachments = pgTable(
  "document_attachments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    documentId: uuid("document_id").notNull(),
    storageKey: text("storage_key").notNull(),
    fileName: text("file_name").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    onHostedPage: boolean("on_hosted_page").notNull().default(true),
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("document_attachments_org_id_key").on(t.organizationId, t.id),
    uniqueIndex("document_attachments_storage_key").on(t.storageKey),
    index("document_attachments_document_idx").on(t.organizationId, t.documentId, t.createdAt),
    foreignKey({
      name: "document_attachments_document_fk",
      columns: [t.organizationId, t.documentId],
      foreignColumns: [documents.organizationId, documents.id],
    }).onDelete("cascade"),
    check("document_attachments_name_present", sql`length(trim(${t.fileName})) between 1 and 200`),
    check(
      "document_attachments_type_valid",
      sql`${t.contentType} in ('application/pdf', 'image/png', 'image/jpeg', 'image/gif', 'image/webp')`,
    ),
    check("document_attachments_size_valid", sql`${t.sizeBytes} > 0 and ${t.sizeBytes} <= 4194304`),
    tenantIsolationPolicy("document_attachments", t.organizationId),
  ],
);

/** What happened to a document, newest last: made, issued, emailed, viewed, reminded, paid… */
export const documentEvents = pgTable(
  "document_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    documentId: uuid("document_id").notNull(),
    type: text("type").notNull(),
    userId: uuid("user_id").references(() => user.id, { onDelete: "set null" }),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("document_events_document_idx").on(t.organizationId, t.documentId, t.at),
    foreignKey({
      name: "document_events_document_fk",
      columns: [t.organizationId, t.documentId],
      foreignColumns: [documents.organizationId, documents.id],
    }).onDelete("cascade"),
    check("document_events_type_present", sql`length(${t.type}) between 1 and 40`),
    tenantIsolationPolicy("document_events", t.organizationId),
  ],
);

/**
 * Late fees claimed on an invoice (Invoicing Pro), one row per fee number. The job claims a fee
 * here before making its debit note, so two runs that overlap can't both add it, and a run that
 * fails releases it (deleting the row and the draft) so nothing is left behind. `debit_note_id`
 * is set once the debit note is issued. A claim left without one (a run that died midway) stays,
 * so that fee is skipped rather than ever charged twice.
 */
export const invoiceLateFees = pgTable(
  "invoice_late_fees",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    invoiceId: uuid("invoice_id").notNull(),
    /** 1 for the first fee on the invoice, 2 for the next (monthly repeats). */
    feeNumber: smallint("fee_number").notNull(),
    /** The company's day the fee is for. */
    feeOn: date("fee_on").notNull(),
    debitNoteId: uuid("debit_note_id"),
    claimedAt: timestamp("claimed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("invoice_late_fees_fee_key").on(t.organizationId, t.invoiceId, t.feeNumber),
    foreignKey({
      name: "invoice_late_fees_invoice_fk",
      columns: [t.organizationId, t.invoiceId],
      foreignColumns: [documents.organizationId, documents.id],
    }).onDelete("cascade"),
    check("invoice_late_fees_number_valid", sql`${t.feeNumber} between 1 and 12`),
    tenantIsolationPolicy("invoice_late_fees", t.organizationId),
  ],
);

/**
 * Invoicing Pro per customer: the template and labels their documents print with, their custom
 * field values, and the customer portal link (`/p/<token>`: every document for the customer on
 * one page, found only through `customer_portal_by_token()`). One row per customer that has any
 * of these; customers without a row use the company's defaults.
 */
export const invoicingCustomers = pgTable(
  "invoicing_customers",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id").notNull(),
    /** A built-in template by name, or one of the company's own (not both). */
    builtinTemplate: text("builtin_template"),
    templateId: uuid("template_id"),
    /** Renamed or translated labels for this customer, over the company's. */
    labels: jsonb("labels").$type<Record<string, string>>().notNull().default({}),
    /** Customer custom field values by key. */
    customFields: jsonb("custom_fields").$type<Record<string, string>>().notNull().default({}),
    /** The portal link: long, random, revocable. */
    portalToken: text("portal_token"),
    portalTokenCreatedAt: timestamp("portal_token_created_at", { withTimezone: true }),
    updatedBy: uuid("updated_by").references(() => user.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.contactId] }),
    foreignKey({
      name: "invoicing_customers_contact_fk",
      columns: [t.organizationId, t.contactId],
      foreignColumns: [contacts.organizationId, contacts.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "invoicing_customers_template_fk",
      columns: [t.organizationId, t.templateId],
      foreignColumns: [invoiceTemplates.organizationId, invoiceTemplates.id],
    }),
    uniqueIndex("invoicing_customers_portal_token_key")
      .on(t.portalToken)
      .where(sql`${t.portalToken} is not null`),
    check(
      "invoicing_customers_one_template",
      sql`${t.builtinTemplate} is null or ${t.templateId} is null`,
    ),
    check(
      "invoicing_customers_builtin_template_valid",
      sql`${t.builtinTemplate} is null or ${t.builtinTemplate} in (${inList(BUILTIN_TEMPLATES)})`,
    ),
    check(
      "invoicing_customers_portal_token_format",
      sql`${t.portalToken} is null or ${t.portalToken} ~ '^[A-Za-z0-9_-]{32,64}$'`,
    ),
    tenantIsolationPolicy("invoicing_customers", t.organizationId),
  ],
);
