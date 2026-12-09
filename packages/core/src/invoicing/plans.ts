/**
 * What Invoicing Pro adds over free invoicing. Free invoicing has every document, the built-in
 * templates, email, reminders, payments and reports; Pro is about making documents your own.
 * The features live on the `invoicing_pro` module (registry), so a plan without it keeps what it
 * made but can't make more with them (the independence rule).
 */

export const INVOICING_PRO_FEATURES = {
  customTemplates: "invoicing.custom_templates",
  customFields: "invoicing.custom_fields",
  noBadge: "invoicing.no_badge",
  noPlatformFee: "invoicing.no_platform_fee",
  customEmails: "invoicing.custom_emails",
  lateFees: "invoicing.late_fees",
  earlyDiscounts: "invoicing.early_discounts",
  unlimitedPresets: "invoicing.unlimited_presets",
  bulk: "invoicing.bulk",
  portal: "invoicing.portal",
  schedules: "invoicing.payment_schedules",
  team: "invoicing.team",
} as const;

export type InvoicingProFeature =
  (typeof INVOICING_PRO_FEATURES)[keyof typeof INVOICING_PRO_FEATURES];

/** Presets a company on free invoicing can keep. */
export const FREE_PRESET_LIMIT = 3;

/** Bookalyze's share of each card payment taken through Pay now, without Invoicing Pro. */
export const FREE_PLATFORM_FEE_PERCENT = "1";

/** For the pricing page, upgrade prompts and the Plan screen, in the order they sell. */
export const INVOICING_PRO_POINTS: readonly {
  feature: InvoicingProFeature;
  title: string;
  body: string;
}[] = [
  {
    feature: INVOICING_PRO_FEATURES.customTemplates,
    title: "Your own invoice designs",
    body: "Design templates block by block, or upload your own HTML. Pick one per document type or per customer.",
  },
  {
    feature: INVOICING_PRO_FEATURES.customFields,
    title: "Custom fields and labels",
    body: "Add the fields your customers ask for, and rename or translate every label.",
  },
  {
    feature: INVOICING_PRO_FEATURES.team,
    title: "Your team",
    body: "Free invoicing is for one person. Pro lets you invite your team and your accountant.",
  },
  {
    feature: INVOICING_PRO_FEATURES.noBadge,
    title: "No Bookalyze badge",
    body: "Your invoices, emails and payment page carry only your brand.",
  },
  {
    feature: INVOICING_PRO_FEATURES.noPlatformFee,
    title: "No platform fee on card payments",
    body: "Free invoicing adds 1% to card payments through Pay now. Pro adds nothing.",
  },
  {
    feature: INVOICING_PRO_FEATURES.customEmails,
    title: "Your own emails and reminders",
    body: "Write the email for each document and reminder, and set your own reminder schedule.",
  },
  {
    feature: INVOICING_PRO_FEATURES.lateFees,
    title: "Late fees and early-payment discounts",
    body: "Add a fee when an invoice is late, or a discount when it's paid early.",
  },
  {
    feature: INVOICING_PRO_FEATURES.unlimitedPresets,
    title: "Unlimited presets",
    body: `Free invoicing keeps ${FREE_PRESET_LIMIT} presets. Pro keeps as many as you need.`,
  },
  {
    feature: INVOICING_PRO_FEATURES.bulk,
    title: "Bulk invoicing",
    body: "Make and send many invoices at once from a spreadsheet.",
  },
  {
    feature: INVOICING_PRO_FEATURES.portal,
    title: "Customer portal",
    body: "One link where a customer sees and pays everything you've sent them.",
  },
  {
    feature: INVOICING_PRO_FEATURES.schedules,
    title: "Deposits and payment schedules",
    body: "Split one invoice into a deposit and milestones, each with its own due date.",
  },
  {
    feature: INVOICING_PRO_FEATURES.earlyDiscounts,
    title: "Early-payment discounts",
    body: "Offer 2% off for paying within 10 days. Pay now charges the lower amount and the discount is booked for you.",
  },
];
