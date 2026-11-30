/**
 * Payment terms: when an invoice is due, counted from its issue date.
 */

export const PAYMENT_TERMS = [
  "due_on_receipt",
  "net_7",
  "net_15",
  "net_30",
  "net_45",
  "net_60",
  "net_90",
  "end_of_month",
  "end_of_next_month",
  "custom",
] as const;

export type PaymentTerms = (typeof PAYMENT_TERMS)[number];

export const PAYMENT_TERMS_LABELS: Record<PaymentTerms, string> = {
  due_on_receipt: "Due on receipt",
  net_7: "Within 7 days",
  net_15: "Within 15 days",
  net_30: "Within 30 days",
  net_45: "Within 45 days",
  net_60: "Within 60 days",
  net_90: "Within 90 days",
  end_of_month: "End of the month",
  end_of_next_month: "End of next month",
  custom: "Pick a date",
};

export function isPaymentTerms(value: string): value is PaymentTerms {
  return (PAYMENT_TERMS as readonly string[]).includes(value);
}

function parse(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDaysToDate(date: string, days: number): string {
  const d = parse(date);
  d.setUTCDate(d.getUTCDate() + days);
  return iso(d);
}

/** The last day of the month `months` after the date's month (0 = this month). */
function endOfMonth(date: string, months: number): string {
  const d = parse(date);
  return iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months + 1, 0)));
}

/** The due date for terms, from the issue date. Custom terms keep the date given (or the issue date). */
export function dueDateFor(issueDate: string, terms: PaymentTerms, custom?: string | null): string {
  switch (terms) {
    case "due_on_receipt":
      return issueDate;
    case "end_of_month":
      return endOfMonth(issueDate, 0);
    case "end_of_next_month":
      return endOfMonth(issueDate, 1);
    case "custom":
      return custom && custom >= issueDate ? custom : issueDate;
    default:
      return addDaysToDate(issueDate, Number(terms.slice(4)));
  }
}
