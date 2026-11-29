import { minorUnits } from "../currency";
import { AMOUNT_SCALE, divRound, formatDecimal, parseDecimal, roundUnits } from "../money";
import { addDaysToDate } from "./terms";

/**
 * Early-payment discounts (Invoicing Pro, `invoicing.early_discounts`): "2% off if paid within
 * 10 days". The invoice itself never changes (its total, tax and entry stay as issued). When the
 * customer settles what's left within the window, the discount is booked beside the payment as a
 * sales discount (Dr Sales discounts, Cr Accounts receivable), so the invoice is paid in full.
 *
 * The terms live in Invoicing settings (`early_discount`) as the default, and on each document
 * in `data.earlyDiscount`: the terms, or `{ off: true }` to leave it off one document. Issuing
 * freezes them on the document.
 */

export type EarlyDiscountTerms = {
  /** Percent of the document's total, e.g. "2" or "2.5". */
  percent: string;
  /** Days from the issue date the offer lasts (the last day included). */
  days: number;
};

export const EARLY_DISCOUNT_LIMITS = { maxPercent: "50", minDays: 1, maxDays: 180 } as const;

/** What a document says about its discount: its own terms, explicitly none, or nothing yet. */
export type DocumentEarlyDiscount = EarlyDiscountTerms | "off" | null;

function isObj(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Checks typed terms: a percent above 0 and at most 50, and 1 to 180 days. */
export function checkEarlyDiscount(input: {
  percent: string;
  days: number | string;
}):
  | { ok: true; terms: EarlyDiscountTerms }
  | { ok: false; message: string; field: "percent" | "days" } {
  const percent = String(input.percent ?? "").trim();
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(percent)) {
    return { ok: false, message: "Enter a percent, like 2 or 2.5.", field: "percent" };
  }
  const units = parseDecimal(percent);
  if (units <= 0n) return { ok: false, message: "Enter a percent above zero.", field: "percent" };
  if (units > parseDecimal(EARLY_DISCOUNT_LIMITS.maxPercent)) {
    return {
      ok: false,
      message: `A discount can be at most ${EARLY_DISCOUNT_LIMITS.maxPercent}%.`,
      field: "percent",
    };
  }
  const days = typeof input.days === "number" ? input.days : Number(String(input.days).trim());
  if (
    !Number.isInteger(days) ||
    days < EARLY_DISCOUNT_LIMITS.minDays ||
    days > EARLY_DISCOUNT_LIMITS.maxDays
  ) {
    return {
      ok: false,
      message: `Enter between ${EARLY_DISCOUNT_LIMITS.minDays} and ${EARLY_DISCOUNT_LIMITS.maxDays} days.`,
      field: "days",
    };
  }
  return { ok: true, terms: { percent: trimPercent(percent), days } };
}

/** Stored terms (settings or a document) read safely: null when missing or not usable. */
export function parseEarlyDiscount(raw: unknown): EarlyDiscountTerms | null {
  if (!isObj(raw) || raw.off === true) return null;
  const checked = checkEarlyDiscount({
    percent: typeof raw.percent === "string" ? raw.percent : String(raw.percent ?? ""),
    days: typeof raw.days === "number" ? raw.days : Number.NaN,
  });
  return checked.ok ? checked.terms : null;
}

/** A document's own setting (`data.earlyDiscount`). */
export function readDocumentEarlyDiscount(data: unknown): DocumentEarlyDiscount {
  if (!isObj(data) || !("earlyDiscount" in data)) return null;
  const raw = data.earlyDiscount;
  if (isObj(raw) && raw.off === true) return "off";
  return parseEarlyDiscount(raw);
}

/** The document's terms, else the company's default (when it may use them), else none. */
export function effectiveEarlyDiscount(
  own: DocumentEarlyDiscount,
  companyDefault: EarlyDiscountTerms | null,
): EarlyDiscountTerms | null {
  if (own === "off") return null;
  return own ?? companyDefault;
}

/** "2" → "2", "2.50" → "2.5". */
function trimPercent(value: string): string {
  return value.includes(".") ? value.replace(/0+$/, "").replace(/\.$/, "") : value;
}

export type EarlyDiscountOffer = EarlyDiscountTerms & {
  /** The last day it can be paid with the discount. */
  deadline: string;
  /** The discount, in the document's currency, rounded to its minor units. */
  amount: string;
  /** What the customer pays in all with the discount. */
  discountedTotal: string;
};

/**
 * The offer on a document: the percent of its total (rounded half away from zero to the
 * currency's minor units), until `issueDate` + `days`. Null when there's nothing to take off.
 */
export function earlyDiscountOffer(input: {
  terms: EarlyDiscountTerms | null;
  total: string;
  currency: string;
  issueDate: string;
}): EarlyDiscountOffer | null {
  const { terms } = input;
  if (!terms) return null;
  const total = parseDecimal(input.total);
  if (total <= 0n) return null;
  const decimals = Math.min(minorUnits(input.currency), AMOUNT_SCALE);
  // total (4 places) × percent (4 places) / 100 → 8 places; back to 4, then to minor units.
  const raw = divRound(total * parseDecimal(terms.percent), 100n * 10n ** BigInt(AMOUNT_SCALE));
  const amount = roundUnits(raw, decimals);
  if (amount <= 0n || amount >= total) return null;
  return {
    ...terms,
    deadline: addDaysToDate(input.issueDate, terms.days),
    amount: formatDecimal(amount),
    discountedTotal: formatDecimal(total - amount),
  };
}

/**
 * The discount that settles a document when `pay` arrives on `on`: the offer's amount when it's
 * within the window, not taken already, and `pay` plus the discount is exactly what's still
 * owed. "0" otherwise (the payment is an ordinary one).
 */
export function earlyDiscountFor(input: {
  offer: EarlyDiscountOffer | null;
  total: string;
  amountPaid: string;
  pay: string;
  on: string;
  taken: boolean;
}): string {
  const { offer } = input;
  if (!offer || input.taken || input.on > offer.deadline) return formatDecimal(0n);
  const owed = parseDecimal(input.total) - parseDecimal(input.amountPaid);
  const discount = parseDecimal(offer.amount);
  if (owed <= discount) return formatDecimal(0n);
  return parseDecimal(input.pay) + discount === owed ? offer.amount : formatDecimal(0n);
}

/**
 * What to ask for now when the customer pays everything that's left (Pay now, the hosted page):
 * what's owed less the discount while the window is open, else null (pay what's owed).
 */
export function earlyPayAmount(input: {
  offer: EarlyDiscountOffer | null;
  total: string;
  amountPaid: string;
  today: string;
  taken: boolean;
}): string | null {
  const { offer } = input;
  if (!offer || input.taken || input.today > offer.deadline) return null;
  const owed = parseDecimal(input.total) - parseDecimal(input.amountPaid);
  const discount = parseDecimal(offer.amount);
  if (owed <= discount) return null;
  return formatDecimal(owed - discount);
}

/** "2% off if paid within 10 days". */
export function earlyDiscountSummary(terms: EarlyDiscountTerms): string {
  return `${trimPercent(terms.percent)}% off if paid within ${terms.days} ${terms.days === 1 ? "day" : "days"}`;
}

/**
 * What Pay now asks for on a document today when its early-payment window is open: its frozen
 * offer (`data.earlyDiscount`) applied to what's left. Null when there's no open offer, it was
 * taken already (`payments` holds a `discount` row not removed), or a payment schedule decides
 * the amount instead.
 */
export function documentEarlyPayAmount(input: {
  data: unknown;
  total: string;
  amountPaid: string;
  currency: string;
  issueDate: string;
  today: string;
  payments?: readonly { method: string; voidedAt?: Date | string | null }[];
}): string | null {
  const data = isObj(input.data) ? input.data : {};
  if (Array.isArray(data.schedule) && data.schedule.length) return null;
  const terms = readDocumentEarlyDiscount(data);
  if (!terms || terms === "off") return null;
  const offer = earlyDiscountOffer({
    terms,
    total: input.total,
    currency: input.currency,
    issueDate: input.issueDate,
  });
  const taken = (input.payments ?? []).some((p) => p.method === "discount" && !p.voidedAt);
  return earlyPayAmount({
    offer,
    total: input.total,
    amountPaid: input.amountPaid,
    today: input.today,
    taken,
  });
}
