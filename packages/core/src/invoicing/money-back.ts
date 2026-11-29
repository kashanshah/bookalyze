import { formatDecimal, parseDecimal } from "../money";

/**
 * Money in and out beside the invoice itself: matching a bank deposit to an invoice, and
 * refunds paid back outside Stripe (a payment refunded, or unused credit on a credit note paid
 * out). Pure maths and text matching; the db does the posting.
 */

const STOP_WORDS = new Set([
  "inc",
  "ltd",
  "llc",
  "llp",
  "the",
  "and",
  "co",
  "corp",
  "company",
  "limited",
  "fzco",
  "fze",
  "est",
  "trading",
]);

function words(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(" ")
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

/**
 * How well a bank deposit's words point at an invoice whose amount already fits: 2 when its
 * number is there ("INV-0012", or "0012" beside "INV"), 1 when the customer's name is (any of its
 * distinctive words), else 0.
 */
export function depositMatchScore(input: {
  description: string | null;
  customerName: string | null;
  numberText: string | null;
}): number {
  const text = (input.description ?? "").toLowerCase();
  if (!text.trim()) return 0;
  const number = (input.numberText ?? "").toLowerCase().trim();
  if (number) {
    const compact = (v: string) => v.replace(/[^a-z0-9]/g, "");
    if (compact(text).includes(compact(number))) return 2;
  }
  const name = words(input.customerName ?? "");
  if (name.length) {
    const said = new Set(words(text));
    if (name.some((w) => said.has(w))) return 1;
  }
  return 0;
}

/**
 * What can still be refunded on a payment: its amount less the refunds already on it (stored as
 * negative amounts). Never below zero.
 */
export function refundableOnPayment(input: { amount: string; refunds: readonly string[] }): string {
  const left = parseDecimal(input.amount) + input.refunds.reduce((s, r) => s + parseDecimal(r), 0n);
  return formatDecimal(left > 0n ? left : 0n);
}

/**
 * Credit on a credit note the customer hasn't used: its total, less what was taken off invoices,
 * less what was paid back (refunds are stored as negative amounts). Never below zero.
 */
export function creditLeftToRefund(input: {
  total: string;
  applied: readonly string[];
  refunds: readonly string[];
}): string {
  const used = input.applied.reduce((s, a) => s + parseDecimal(a), 0n);
  const back = input.refunds.reduce((s, r) => s - parseDecimal(r), 0n);
  const left = parseDecimal(input.total) - used - back;
  return formatDecimal(left > 0n ? left : 0n);
}

/** Checks a refund amount against what's left: above zero, at most `left`. */
export function checkRefundAmount(
  amount: string,
  left: string,
): { ok: true } | { ok: false; message: string } {
  const units = parseDecimal(amount);
  if (units <= 0n) return { ok: false, message: "Enter an amount above zero." };
  if (units > parseDecimal(left)) {
    return {
      ok: false,
      message: `That's more than the ${formatDecimal(parseDecimal(left)).replace(/\.?0+$/, "")} that can be refunded.`,
    };
  }
  return { ok: true };
}
