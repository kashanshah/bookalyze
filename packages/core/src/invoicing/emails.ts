import type { InvoiceDocumentKind } from "./kinds";

/**
 * The emails Invoicing sends a customer, and their default words. Invoicing Pro can save its own
 * subject and message for each (`invoicing.custom_emails`); anyone can change them for one send.
 * Placeholders in braces are filled in when sent: {customer} (their name), {contact} (a business's
 * contact person, else their name), {company}, {number}, {amount}, {due_date}, {days_late} and
 * {link}.
 */

export const INVOICING_EMAIL_KINDS = [
  "invoice",
  "quote",
  "credit_note",
  "receipt",
  "document",
  "reminder",
  "reminder_overdue",
  "statement",
] as const;
export type InvoicingEmailKind = (typeof INVOICING_EMAIL_KINDS)[number];

export const INVOICING_EMAIL_LABELS: Record<InvoicingEmailKind, string> = {
  invoice: "Invoices",
  quote: "Quotes",
  credit_note: "Credit notes",
  receipt: "Sales receipts",
  document: "Other documents",
  reminder: "Reminder before the due date",
  reminder_overdue: "Reminder after the due date",
  statement: "Statements",
};

export const EMAIL_PLACEHOLDERS = [
  "customer",
  "contact",
  "company",
  "number",
  "amount",
  "due_date",
  "days_late",
  "link",
] as const;
export type EmailPlaceholder = (typeof EMAIL_PLACEHOLDERS)[number];
export type EmailVars = Partial<Record<EmailPlaceholder, string>>;

/** Which email a document kind is sent with. */
export function emailKindFor(kind: InvoiceDocumentKind): InvoicingEmailKind {
  switch (kind) {
    case "invoice":
    case "debit_note":
    case "commercial_invoice":
    case "deposit_invoice":
      return "invoice";
    case "quote":
      return "quote";
    case "credit_note":
      return "credit_note";
    case "sales_receipt":
      return "receipt";
    default:
      return "document";
  }
}

export const DEFAULT_INVOICING_EMAILS: Record<
  InvoicingEmailKind,
  { subject: string; body: string }
> = {
  invoice: {
    subject: "Invoice {number} from {company}",
    body: "Hi {contact},\n\nHere's invoice {number} for {amount}, due {due_date}. You can view it, download the PDF and see how to pay from the link below.\n\nThank you for your business.",
  },
  quote: {
    subject: "Quote {number} from {company}",
    body: "Hi {contact},\n\nHere's our quote {number} for {amount}. Open it to review the details, then accept or decline it online.\n\nWe look forward to working with you.",
  },
  credit_note: {
    subject: "Credit note {number} from {company}",
    body: "Hi {contact},\n\nHere's credit note {number} for {amount}. It has been taken off what you owe us.",
  },
  receipt: {
    subject: "Receipt {number} from {company}",
    body: "Hi {contact},\n\nThank you for your payment. Here's your receipt {number} for {amount}.",
  },
  document: {
    subject: "{number} from {company}",
    body: "Hi {contact},\n\nHere's {number} from {company}. You can view it and download the PDF from the link below.",
  },
  reminder: {
    subject: "Reminder: invoice {number} is due {due_date}",
    body: "Hi {contact},\n\nA friendly reminder that invoice {number} for {amount} is due on {due_date}. If you've already paid, thank you, and please ignore this email.",
  },
  reminder_overdue: {
    subject: "Invoice {number} is overdue",
    body: "Hi {contact},\n\nInvoice {number} for {amount} was due on {due_date} and is now {days_late} late. Please arrange payment at your earliest convenience. If you've already paid, thank you, and please ignore this email.",
  },
  statement: {
    subject: "Your statement from {company}",
    body: "Hi {contact},\n\nHere's your statement of account. The balance due is {amount}. The PDF is attached.",
  },
};

/** Fills {placeholders}; unknown ones are left as typed so a mistake is easy to spot. */
export function fillEmailPlaceholders(text: string, vars: EmailVars): string {
  return text.replace(/\{([a-z_]+)\}/g, (whole, key: string) => {
    const value = vars[key as EmailPlaceholder];
    return value === undefined ? whole : value;
  });
}

/** The subject and message to send: the company's own (Pro) when saved, else the default. */
export function invoicingEmailText(
  kind: InvoicingEmailKind,
  vars: EmailVars,
  custom?: Record<string, { subject: string; body: string }> | null,
): { subject: string; body: string } {
  const own = custom?.[kind];
  const base = DEFAULT_INVOICING_EMAILS[kind];
  const subject = own?.subject?.trim() ? own.subject : base.subject;
  const body = own?.body?.trim() ? own.body : base.body;
  return {
    subject: fillEmailPlaceholders(subject, vars).replace(/\s+/g, " ").trim().slice(0, 200),
    body: fillEmailPlaceholders(body, vars).trim(),
  };
}
