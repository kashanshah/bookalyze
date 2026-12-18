/**
 * Invoicing on the public site: the landing page (/invoicing), its feature pages, the free invoice
 * generator and its template pages share these. Facts come from docs/INVOICING.md and core's
 * `invoicing/` (kinds, Pro points); keep them true. Companies, numbers and amounts are made up.
 */

import {
  FREE_PLATFORM_FEE_PERCENT,
  FREE_PRESET_LIMIT,
  INVOICE_DOCUMENT_KIND_INFO,
  type InvoiceDocumentKind,
} from "@bookalyze/core";

/** The six built-in templates (docs/INVOICING.md §2), in the order the app lists them. */
export type TemplateId = "classic" | "modern" | "minimal" | "bold" | "bilingual" | "amazon";

export const TEMPLATES: readonly { id: TemplateId; name: string; body: string }[] = [
  {
    id: "classic",
    name: "Classic",
    body: "Your letterhead at the top, a ruled table, totals on the right. Never out of place.",
  },
  {
    id: "modern",
    name: "Modern",
    body: "A band of your accent colour across the top, with the amount due beside your logo.",
  },
  {
    id: "minimal",
    name: "Minimal",
    body: "Generous space and small type. Nothing on the page but what the customer needs.",
  },
  {
    id: "bold",
    name: "Bold",
    body: "A large title and the total in a block of your colour, impossible to miss.",
  },
  {
    id: "bilingual",
    name: "Bilingual EN/AR",
    body: "English and Arabic side by side, right to left where it should be. Made for the Gulf.",
  },
  {
    id: "amazon",
    name: "Amazon order",
    body: "The order number, marketplace and a note that Amazon collected the payment.",
  },
];

/** A seller and buyer, a tax and a currency: one country's invoice, ready to show. */
export type InvoiceSample = {
  id: string;
  /** The country, as a short label ("UAE"). */
  label: string;
  currency: string;
  /** What the document is called there. */
  title: string;
  arabicTitle?: string;
  from: { name: string; lines: readonly string[]; taxId?: string };
  to: { name: string; lines: readonly string[]; taxId?: string };
  tax: { name: string; rate: string };
  lines: readonly { description: string; quantity: string; unitPrice: string }[];
  /** What the law there asks a tax invoice to carry, in a few words. */
  rule: string;
  notes?: string;
};

/** Made-up companies and amounts. */
export const SAMPLES: readonly InvoiceSample[] = [
  {
    id: "uae",
    label: "UAE",
    currency: "AED",
    title: "Tax invoice",
    arabicTitle: "فاتورة ضريبية",
    from: {
      name: "Northwind Gulf FZ-LLC",
      lines: ["Office 1204, Bay Square 3", "Business Bay, Dubai"],
      taxId: "TRN 100234567800003",
    },
    to: {
      name: "Al Noor Trading LLC",
      lines: ["Al Garhoud, Dubai"],
      taxId: "TRN 100987654300003",
    },
    tax: { name: "VAT", rate: "5" },
    lines: [
      { description: "Brand photography, half day", quantity: "1", unitPrice: "2400.00" },
      { description: "Retouched images", quantity: "24", unitPrice: "45.00" },
      { description: "Usage licence, 12 months", quantity: "1", unitPrice: "750.00" },
    ],
    rule: "“Tax invoice”, both TRNs, and VAT shown in dirhams",
    notes: "Payment by bank transfer within 15 days.",
  },
  {
    id: "canada",
    label: "Canada",
    currency: "CAD",
    title: "Invoice",
    from: {
      name: "Maple & Pine Studio Inc.",
      lines: ["220 King Street West", "Toronto, ON M5H 1K4"],
      taxId: "GST/HST 123456789 RT0001",
    },
    to: { name: "Harbourfront Coffee Co.", lines: ["Toronto, ON"] },
    tax: { name: "HST", rate: "13" },
    lines: [
      { description: "Website design", quantity: "1", unitPrice: "3200.00" },
      { description: "Development, hours", quantity: "18", unitPrice: "95.00" },
      { description: "Hosting setup", quantity: "1", unitPrice: "150.00" },
    ],
    rule: "Your GST/HST number and the tax rate on invoices of $100 or more",
    notes: "Pay by Interac e-Transfer to billing@example.com.",
  },
  {
    id: "us",
    label: "United States",
    currency: "USD",
    title: "Invoice",
    from: { name: "Harbor Lane Goods LLC", lines: ["88 Water Street", "Brooklyn, NY 11201"] },
    to: { name: "Riverside Market", lines: ["Hoboken, NJ"] },
    tax: { name: "Sales tax", rate: "8.875" },
    lines: [
      { description: "Ceramic pour-over set", quantity: "12", unitPrice: "38.00" },
      { description: "Linen tea towels, pack of 3", quantity: "20", unitPrice: "21.50" },
      { description: "Freight", quantity: "1", unitPrice: "65.00" },
    ],
    rule: "Sales tax where it applies, set by each state",
    notes: "Net 30. Thank you for your order.",
  },
  {
    id: "uk",
    label: "United Kingdom",
    currency: "GBP",
    title: "VAT invoice",
    from: {
      name: "Fenwick & Hale Ltd",
      lines: ["14 Clerkenwell Close", "London EC1R 0AA"],
      taxId: "VAT GB 123 4567 89",
    },
    to: { name: "Ashby Interiors Ltd", lines: ["Bristol"] },
    tax: { name: "VAT", rate: "20" },
    lines: [
      { description: "Oak dining table, made to order", quantity: "1", unitPrice: "1850.00" },
      { description: "Matching bench", quantity: "2", unitPrice: "420.00" },
      { description: "Delivery and fitting", quantity: "1", unitPrice: "120.00" },
    ],
    rule: "Your VAT number, a unique number and the VAT at each rate",
    notes: "Payment within 14 days, by bank transfer.",
  },
];

/** Every kind of document Invoicing issues, and what it does in the books (docs/INVOICING.md §2). */
export const DOCUMENT_KINDS: readonly {
  kind: InvoiceDocumentKind;
  name: string;
  arabic: string;
  body: string;
  books: string;
}[] = (
  [
    {
      kind: "invoice",
      name: "Invoice and tax invoice",
      body: "Asks a customer to pay. Titled “Tax invoice” with your tax number when you're registered.",
      books: "Posts to accounts receivable",
    },
    {
      kind: "quote",
      name: "Quote",
      body: "Your customer accepts or declines it online; accepted, it becomes an invoice in one click.",
      books: "Nothing until it's an invoice",
    },
    {
      kind: "proforma",
      name: "Proforma invoice",
      body: "The final figures before the sale, for a customer's approval, a deposit or customs.",
      books: "Nothing",
    },
    {
      kind: "credit_note",
      name: "Credit note",
      body: "Takes back all of an invoice or part of it: a return, a discount after the fact.",
      books: "Reverses the invoice",
    },
    {
      kind: "debit_note",
      name: "Debit note",
      body: "Adds a charge to an invoice already sent, without reissuing it.",
      books: "Posts to accounts receivable",
    },
    {
      kind: "sales_receipt",
      name: "Sales receipt",
      body: "For a sale paid on the spot: proof of payment, no balance to chase.",
      books: "Posts as already paid",
    },
    {
      kind: "delivery_note",
      name: "Delivery note",
      body: "What's in the box, without the prices, to travel with the goods.",
      books: "Nothing",
    },
    {
      kind: "commercial_invoice",
      name: "Commercial invoice",
      body: "For exports: HS codes, country of origin and Incoterms on every line that needs them.",
      books: "Posts to accounts receivable",
    },
    {
      kind: "deposit_invoice",
      name: "Deposit invoice",
      body: "A deposit or retainer asked for up front, before the work starts.",
      books: "Posts to accounts receivable",
    },
  ] satisfies { kind: InvoiceDocumentKind; name: string; body: string; books: string }[]
).map((k) => ({ ...k, arabic: INVOICE_DOCUMENT_KIND_INFO[k.kind].arabic }));

/** What every company gets for $0 (docs/INVOICING.md §2), in a few lines. */
export const FREE_POINTS = [
  "Every document: invoices, quotes, proformas, credit and debit notes, receipts, delivery notes, export and deposit invoices",
  "Recurring invoices on any schedule, sent automatically, or as subscriptions paid by card",
  "Six built-in templates with your logo, colour and letterhead",
  "Email with the PDF, and a page for each document that shows when it was viewed",
  "Reminders before and after the due date",
  `Pay now by card through your own Stripe account (${FREE_PLATFORM_FEE_PERCENT}% platform fee)`,
  "Any currency, with exact totals and the right tax for your country",
  "Posted to real double-entry books as you go",
  `Saved items, customers and ${FREE_PRESET_LIMIT} presets`,
  "AI agents can create and send invoices for you (ChatGPT, Claude)",
] as const;

/** What Invoicing Pro adds, short; the long form is core's `INVOICING_PRO_POINTS`. */
export const PRO_POINTS = [
  "Your own templates: design one block by block, or write your own HTML",
  "Custom fields, and labels you can rename or translate",
  "No “Made with Bookalyze” badge on PDFs, emails or the payment page",
  "0% platform fee on Pay now",
  "Your own emails, reminder schedule and late fees",
  "Unlimited presets, and bulk invoicing from a spreadsheet",
  "A customer portal with everything you've sent, on one link",
  "Deposits and payment schedules on one invoice",
] as const;

/** The reminder schedule every company starts with (docs/INVOICING.md §2). */
export const REMINDERS: readonly { day: string; label: string }[] = [
  { day: "−3", label: "3 days before it's due" },
  { day: "+1", label: "The day after" },
  { day: "+7", label: "A week late" },
  { day: "+14", label: "Two weeks late" },
];
