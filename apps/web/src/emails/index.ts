import { AnalyticsDigest } from "./analytics-digest";
import { ComplianceReminder } from "./compliance-reminder";
import { Invitation } from "./invitation";
import { CreditNoteEmail } from "./invoicing/credit-note-email";
import { InvoiceEmail } from "./invoicing/invoice-email";
import { PaymentNotice } from "./invoicing/payment-notice";
import { QuoteAnswered } from "./invoicing/quote-answered";
import { QuoteEmail } from "./invoicing/quote-email";
import { ReceiptEmail } from "./invoicing/receipt-email";
import { ReminderEmail } from "./invoicing/reminder-email";
import { StatementEmail } from "./invoicing/statement-email";
import { ListingChanges } from "./listing-changes";
import { ResetPassword } from "./reset-password";
import { SupportMessage } from "./support-message";
import { VerifyEmail } from "./verify-email";

/** Templates available in the development preview at /dev/emails. */
export const emailTemplates = {
  "verify-email": { title: "Confirm email address", component: VerifyEmail },
  "reset-password": { title: "Reset password", component: ResetPassword },
  invitation: { title: "Team invitation", component: Invitation },
  "compliance-reminder": { title: "Compliance reminder", component: ComplianceReminder },
  "listing-changes": { title: "Listing changes", component: ListingChanges },
  "analytics-digest": { title: "Weekly analytics", component: AnalyticsDigest },
  "support-message": { title: "Support ticket message", component: SupportMessage },
  "invoicing-invoice": { title: "Invoicing: invoice", component: InvoiceEmail },
  "invoicing-quote": { title: "Invoicing: quote", component: QuoteEmail },
  "invoicing-credit-note": { title: "Invoicing: credit note", component: CreditNoteEmail },
  "invoicing-receipt": { title: "Invoicing: sales receipt", component: ReceiptEmail },
  "invoicing-reminder": { title: "Invoicing: reminder", component: ReminderEmail },
  "invoicing-statement": { title: "Invoicing: statement", component: StatementEmail },
  "invoicing-quote-answered": { title: "Invoicing: quote answered", component: QuoteAnswered },
  "invoicing-payment-notice": { title: "Invoicing: Pay now notice", component: PaymentNotice },
} as const;

export type EmailTemplateKey = keyof typeof emailTemplates;
