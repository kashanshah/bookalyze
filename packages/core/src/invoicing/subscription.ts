import {
  RECURRING_FREQUENCY_LABELS,
  type RecurringFrequency,
  type RecurringSchedule,
  recurringPreview,
} from "./recurring";

/**
 * Subscriptions: a recurring schedule the customer pays without lifting a finger. They agree once,
 * on the first invoice's page, by paying it by card under clear terms; each later invoice is then
 * paid with that saved card and they get a receipt. Whether they can cancel is the company's
 * choice, and both sides are always told which it is, in the same words.
 */

export const RECURRING_COLLECTIONS = ["invoice", "subscription"] as const;
export type RecurringCollection = (typeof RECURRING_COLLECTIONS)[number];

export const CANCEL_POLICIES = ["anytime", "end_of_term"] as const;
export type CancelPolicy = (typeof CANCEL_POLICIES)[number];

export type RecurringSubscriptionStatus = "pending" | "active" | "cancelled";

/** "every month", "every 2 weeks". */
export function subscriptionCadence(frequency: RecurringFrequency, every: number): string {
  const unit = RECURRING_FREQUENCY_LABELS[frequency];
  return every === 1 ? `every ${unit.one}` : `every ${every} ${unit.many}`;
}

/** When a subscription stops on its own: the last payment's date and how many are left. */
export type SubscriptionEnd = { lastOn: string; payments: number };

/**
 * The payments still to come from `nextOn` (the next invoice's date), and the last one's date;
 * null when it runs until someone stops it.
 */
export function subscriptionEnd(
  schedule: RecurringSchedule,
  nextOn: string | null,
): SubscriptionEnd | null {
  if (schedule.remaining === null && !schedule.endsOn) return null;
  if (!nextOn) return null;
  const dates = recurringPreview(schedule, nextOn, schedule.remaining ?? 2000);
  const last = dates.at(-1);
  return last ? { lastOn: last, payments: dates.length } : null;
}

export type SubscriptionTerms = {
  company: string;
  /** What each payment is, formatted ("CA$49.00"). */
  amount: string;
  /** What's charged today, when it isn't `amount` (an early-payment discount, a part paid). */
  today?: string;
  frequency: RecurringFrequency;
  every: number;
  policy: CancelPolicy;
  /** After today's payment, when it stops on its own (formatted date); null for open-ended. */
  end: { lastOn: string; payments: number } | null;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "until 31 Dec 2027 (12 more payments)", or "until you cancel". */
function until(terms: SubscriptionTerms, who: "I" | "you"): string {
  if (terms.end) {
    const more = plural(terms.end.payments, "more payment", "more payments");
    return `until ${terms.end.lastOn} (${more})`;
  }
  return `until ${who} cancel`;
}

/**
 * The words the customer agrees to when they subscribe: on the invoice page beside the tick box,
 * kept with the subscription as the record of their consent.
 */
export function subscriptionConsentText(terms: SubscriptionTerms): string {
  const cadence = subscriptionCadence(terms.frequency, terms.every);
  const charge = `I agree that ${terms.company} will charge ${terms.today ?? terms.amount} to this card today, then ${terms.amount} ${cadence} ${until(terms, "I")}.`;
  const cancel =
    terms.policy === "anytime"
      ? terms.end
        ? " I can cancel any time before then from any of my invoices."
        : " I can cancel any time from any of my invoices."
      : " I understand this subscription can't be cancelled before it ends.";
  return `${charge}${cancel} Each payment comes with a receipt.`;
}

/** One line for the subscription box: "CA$49.00 every month, until you cancel". */
export function subscriptionSummary(terms: SubscriptionTerms): string {
  return `${terms.amount} ${subscriptionCadence(terms.frequency, terms.every)}, ${until(terms, "you")}`;
}

/** What the customer is told about cancelling, wherever the subscription is shown. */
export function subscriptionCancelText(
  terms: Pick<SubscriptionTerms, "company" | "policy" | "end">,
): string {
  if (terms.policy === "anytime") {
    return "You can cancel any time. Cancelling stops future payments; payments already made aren't refunded.";
  }
  const company = terms.company.replace(/\.$/, "");
  return terms.end
    ? `This subscription runs until ${terms.end.lastOn} and can't be cancelled before then. Questions? Contact ${company}.`
    : `This subscription can't be cancelled by you. Questions? Contact ${company}.`;
}

/** Whether the customer may cancel it themselves now. */
export function customerCanCancel(input: {
  collection: string;
  cancelPolicy: string;
  subscriptionStatus: string | null;
  status: string;
}): boolean {
  return (
    input.collection === "subscription" &&
    input.cancelPolicy === "anytime" &&
    input.subscriptionStatus === "active" &&
    input.status !== "ended"
  );
}

/** "Visa ending 4242" from Stripe's card brand and last four digits. */
export function cardLabel(brand: string | null | undefined, last4: string | null | undefined) {
  if (!last4) return null;
  const names: Record<string, string> = {
    amex: "American Express",
    cartes_bancaires: "Cartes Bancaires",
    diners: "Diners Club",
    discover: "Discover",
    eftpos_au: "eftpos",
    interac: "Interac",
    jcb: "JCB",
    mastercard: "Mastercard",
    unionpay: "UnionPay",
    visa: "Visa",
  };
  const name = brand ? (names[brand] ?? "Card") : "Card";
  return `${name} ending ${last4}`;
}

/** Metadata on a subscription's payments (beside Pay now's own): which schedule, and which step. */
export const SUBSCRIPTION_START = "start";
export const SUBSCRIPTION_RENEWAL = "renewal";

/**
 * A draft invoice's "Repeat this invoice" choice (`data.repeat`): when it's issued, a schedule is
 * made with it as the first invoice (a recurring schedule, or a subscription the customer starts
 * on its page).
 */
export type DocumentRepeat = {
  collection: RecurringCollection;
  frequency: RecurringFrequency;
  every: number;
  end: "never" | "after" | "on";
  /** With `after`: how many invoices in all, this one included. */
  count: number | null;
  /** With `on`: the last day it may run. */
  endsOn: string | null;
  cancelPolicy: CancelPolicy;
};

const FREQS = ["week", "month", "quarter", "year"];

/** The draft's repeat choice, or null (none, or something unreadable). */
export function readDocumentRepeat(data: unknown): DocumentRepeat | null {
  const r = (data as { repeat?: unknown } | null)?.repeat as Record<string, unknown> | undefined;
  if (!r || typeof r !== "object") return null;
  const collection =
    r.collection === "subscription"
      ? "subscription"
      : r.collection === "invoice"
        ? "invoice"
        : null;
  const frequency =
    typeof r.frequency === "string" && FREQS.includes(r.frequency)
      ? (r.frequency as RecurringFrequency)
      : null;
  const every = typeof r.every === "number" && Number.isInteger(r.every) ? r.every : null;
  const end = r.end === "after" || r.end === "on" ? r.end : "never";
  if (!collection || !frequency || !every || every < 1 || every > 52) return null;
  return {
    collection,
    frequency,
    every,
    end,
    count: end === "after" && typeof r.count === "number" ? r.count : null,
    endsOn: end === "on" && typeof r.endsOn === "string" ? r.endsOn : null,
    cancelPolicy: r.cancelPolicy === "end_of_term" ? "end_of_term" : "anytime",
  };
}

/** "year", "2 months": what a subscription's price is per, as in "CA$50.00 / year". */
export function subscriptionPer(frequency: RecurringFrequency, every: number): string {
  const unit = RECURRING_FREQUENCY_LABELS[frequency];
  return every === 1 ? unit.one : `${every} ${unit.many}`;
}

/**
 * A subscription invoice's period, from its data: `data.subscription` (set when the invoice
 * belongs to a subscription) or a draft's "Repeat this invoice" as a subscription. Null for any
 * other document.
 */
export function readSubscriptionPeriod(
  data: unknown,
): { frequency: RecurringFrequency; every: number } | null {
  const sub = (data as { subscription?: unknown } | null)?.subscription as
    | Record<string, unknown>
    | undefined;
  if (
    sub &&
    typeof sub.frequency === "string" &&
    FREQS.includes(sub.frequency) &&
    typeof sub.every === "number" &&
    sub.every >= 1
  ) {
    return { frequency: sub.frequency as RecurringFrequency, every: sub.every };
  }
  const repeat = readDocumentRepeat(data);
  return repeat?.collection === "subscription"
    ? { frequency: repeat.frequency, every: repeat.every }
    : null;
}

/** Whether a line is marked to go on a schedule's first invoice only (a setup fee, say). */
export function isFirstInvoiceOnly(data: unknown): boolean {
  return (data as { firstOnly?: unknown } | null)?.firstOnly === true;
}

/**
 * The lines a schedule's invoice carries: all of them on its first invoice, and only those not
 * marked "first invoice only" on every later one. The mark itself never goes on a made invoice.
 */
export function scheduleLines<L extends { data?: unknown }>(
  lines: readonly L[],
  first: boolean,
): L[] {
  return lines
    .filter((l) => first || !isFirstInvoiceOnly(l.data))
    .map((l) => {
      if (!isFirstInvoiceOnly(l.data)) return l;
      const { firstOnly: _, ...data } = l.data as Record<string, unknown>;
      return { ...l, data };
    });
}
