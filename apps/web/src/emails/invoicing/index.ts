import type { InvoicingEmailKind } from "@bookalyze/core";
import { CreditNoteEmail } from "./credit-note-email";
import { InvoiceEmail } from "./invoice-email";
import { QuoteEmail } from "./quote-email";
import { ReceiptEmail } from "./receipt-email";
import { ReminderEmail } from "./reminder-email";
import { StatementEmail } from "./statement-email";

/** The template for each email Invoicing sends a customer. */
export const InvoicingEmailSet = {
  invoice: InvoiceEmail,
  quote: QuoteEmail,
  credit_note: CreditNoteEmail,
  receipt: ReceiptEmail,
  document: InvoiceEmail,
  reminder: ReminderEmail,
  reminder_overdue: ReminderEmail,
  statement: StatementEmail,
} satisfies Record<InvoicingEmailKind, unknown>;
