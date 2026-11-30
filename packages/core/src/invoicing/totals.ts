import { minorUnits } from "../currency";
import { AMOUNT_SCALE, divRound, formatDecimal, parseDecimal, roundUnits } from "../money";

/**
 * Document totals, computed exactly (BigInt units at AMOUNT_SCALE, rounded to the currency's minor
 * units). The same function runs in the editor's live preview, on the server when a document is
 * saved, in the PDF and in the free generator, so the numbers can never disagree.
 *
 * Rules:
 * - A line's amount is quantity × unit price, less its own discount, rounded to the currency.
 * - A document discount comes off the subtotal and is shared across the priced lines in
 *   proportion to their amounts (it lowers the tax too, as tax law expects).
 * - Tax is worked out once per tax rate on the total taxed by that rate, not line by line, so a
 *   long invoice doesn't gather rounding cents.
 * - Tax-inclusive prices: the amounts typed include tax; tax is taken out of them, and the total
 *   is exactly what was typed.
 */

export const LINE_TYPES = [
  "item",
  "service",
  "hours",
  "discount",
  "heading",
  "text",
  "subtotal",
] as const;
export type LineType = (typeof LINE_TYPES)[number];

/** Lines that carry money. Headings, text and subtotal rows only shape the printout. */
export const PRICED_LINE_TYPES: readonly LineType[] = ["item", "service", "hours", "discount"];

export function isPricedLine(type: LineType): boolean {
  return PRICED_LINE_TYPES.includes(type);
}

export type TaxMode = "exclusive" | "inclusive";

export type TaxRef = {
  id: string;
  name: string;
  /** Percent, e.g. "5" or "13.0000". */
  rate: string;
};

export type Discount = { kind: "percent" | "amount"; value: string };

export type LineInput = {
  type: LineType;
  quantity: string;
  unitPrice: string;
  discount?: Discount | null;
  taxes?: readonly TaxRef[];
};

export type TotalsInput = {
  currency: string;
  taxMode: TaxMode;
  lines: readonly LineInput[];
  discount?: Discount | null;
  shipping?: { amount: string; taxes?: readonly TaxRef[] } | null;
  /** Payments and credits applied so far. */
  paid?: string;
};

export type LineTotal = {
  /** quantity × unit price, rounded (negative for a discount line). "0" for unpriced lines. */
  gross: string;
  /** The line's own discount (positive). */
  discount: string;
  /** gross − discount: what the line shows, before the document discount. */
  amount: string;
  /** Share of the document discount (positive). */
  documentDiscount: string;
  /** The line's amount without tax, after every discount. Lines add up to `net` exactly. */
  net: string;
  /** Running subtotal at a subtotal row, else null. */
  runningSubtotal: string | null;
};

export type TaxTotal = TaxRef & {
  /** Amount without tax that this rate applies to. */
  taxable: string;
  amount: string;
};

export type DocumentTotals = {
  currency: string;
  decimals: number;
  lines: LineTotal[];
  /** Sum of line amounts (as typed: tax-inclusive when prices include tax). */
  subtotal: string;
  /** Document discount (positive). */
  discount: string;
  shipping: string;
  /** Shipping without tax. */
  shippingNet: string;
  taxes: TaxTotal[];
  taxTotal: string;
  /** Everything without tax. */
  net: string;
  /** What the customer owes in all. */
  total: string;
  paid: string;
  /** total − paid (never below zero; overpaid shows as `credit`). */
  balance: string;
  /** Paid beyond the total. */
  credit: string;
};

const SCALE = 10n ** BigInt(AMOUNT_SCALE);
const HUNDRED = 100n * SCALE;

function units(value: string | null | undefined): bigint {
  if (value == null || value.trim() === "") return 0n;
  return parseDecimal(value, AMOUNT_SCALE);
}

/** a × b, both at AMOUNT_SCALE, back at AMOUNT_SCALE. */
function mul(a: bigint, b: bigint): bigint {
  return divRound(a * b, SCALE);
}

/** amount × percent / 100, at AMOUNT_SCALE. */
function percentOf(amount: bigint, percent: bigint): bigint {
  return divRound(amount * percent, HUNDRED);
}

/**
 * Splits `total` across `weights` in proportion, in steps of `step` (one minor unit), so the parts
 * add up to `total` exactly (largest remainder). Weights of zero get nothing.
 */
export function allocate(total: bigint, weights: readonly bigint[], step: bigint): bigint[] {
  const sum = weights.reduce((s, w) => s + w, 0n);
  if (sum === 0n || total === 0n) return weights.map(() => 0n);
  const negative = total < 0n;
  const abs = negative ? -total : total;
  const steps = abs / step;
  const exact = weights.map((w) => (steps * w * 1_000_000n) / sum);
  const floor = exact.map((e) => e / 1_000_000n);
  let left = steps - floor.reduce((s, f) => s + f, 0n);
  const order = exact
    .map((e, i) => ({ i, rem: e % 1_000_000n }))
    .filter(({ i }) => (weights[i] ?? 0n) !== 0n)
    .sort((a, b) => (a.rem === b.rem ? a.i - b.i : a.rem > b.rem ? -1 : 1));
  for (const { i } of order) {
    if (left <= 0n) break;
    floor[i] = (floor[i] ?? 0n) + 1n;
    left -= 1n;
  }
  return floor.map((f) => (negative ? -f : f) * step);
}

function discountOf(amount: bigint, discount: Discount | null | undefined, decimals: number) {
  if (!discount) return 0n;
  const value = units(discount.value);
  if (value <= 0n) return 0n;
  const raw = discount.kind === "percent" ? percentOf(amount, value) : value;
  const rounded = roundUnits(raw, decimals);
  // Never more than the amount itself (and nothing off a negative amount).
  if (amount <= 0n) return 0n;
  return rounded > amount ? amount : rounded;
}

export function computeTotals(input: TotalsInput): DocumentTotals {
  const decimals = minorUnits(input.currency);
  const step = 10n ** BigInt(AMOUNT_SCALE - Math.min(decimals, AMOUNT_SCALE));
  const fmt = (u: bigint) => formatDecimal(roundUnits(u, decimals), AMOUNT_SCALE);

  // 1. Each line's amount.
  const priced = input.lines.map((l) => isPricedLine(l.type));
  const gross = input.lines.map((l, i) => {
    if (!priced[i]) return 0n;
    const g = roundUnits(mul(units(l.quantity), units(l.unitPrice)), decimals);
    const abs = g < 0n ? -g : g;
    return l.type === "discount" ? -abs : g;
  });
  const lineDiscount = input.lines.map((l, i) =>
    priced[i] ? discountOf(gross[i] ?? 0n, l.discount, decimals) : 0n,
  );
  const amount = gross.map((g, i) => g - (lineDiscount[i] ?? 0n));
  const subtotal = amount.reduce((s, a) => s + a, 0n);

  // 2. The document discount, shared across lines with a positive amount.
  const docDiscount = discountOf(subtotal, input.discount, decimals);
  const share = allocate(
    docDiscount,
    amount.map((a) => (a > 0n ? a : 0n)),
    step,
  );
  const afterDiscount = amount.map((a, i) => a - (share[i] ?? 0n));

  // 3. Shipping is one more taxed amount, not discounted.
  const shipping = roundUnits(units(input.shipping?.amount), decimals);
  const taxedAmounts: { amount: bigint; taxes: readonly TaxRef[] }[] = input.lines.map((l, i) => ({
    amount: afterDiscount[i] ?? 0n,
    taxes: priced[i] ? (l.taxes ?? []) : [],
  }));
  taxedAmounts.push({ amount: shipping, taxes: input.shipping?.taxes ?? [] });

  // 4. Net (without tax) per amount, unrounded at AMOUNT_SCALE.
  const netExact = taxedAmounts.map(({ amount: a, taxes }) => {
    if (input.taxMode === "exclusive" || taxes.length === 0) return a;
    const rateSum = taxes.reduce((s, t) => s + units(t.rate), 0n);
    return divRound(a * HUNDRED, HUNDRED + rateSum);
  });

  // 5. Tax per rate on what it applies to.
  const byRate = new Map<string, { ref: TaxRef; taxable: bigint }>();
  taxedAmounts.forEach(({ taxes }, i) => {
    for (const t of taxes) {
      const entry = byRate.get(t.id) ?? { ref: t, taxable: 0n };
      entry.taxable += netExact[i] ?? 0n;
      byRate.set(t.id, entry);
    }
  });
  const taxes: TaxTotal[] = [...byRate.values()].map(({ ref, taxable }) => ({
    ...ref,
    taxable: fmt(taxable),
    amount: fmt(percentOf(taxable, units(ref.rate))),
  }));
  const taxTotal = taxes.reduce((s, t) => s + units(t.amount), 0n);

  // 6. Totals. Inclusive: the total is what was typed; net is what's left after tax.
  const typed = subtotal - docDiscount + shipping;
  const total = input.taxMode === "inclusive" ? typed : typed + taxTotal;
  const net = total - taxTotal;

  // 7. Line nets rounded so lines + shipping add up to `net` exactly.
  const roundedNets = allocate(net, netExact, step);
  // allocate() ignores the sign of weights; fix lines whose exact net is negative.
  const nets =
    netExact.some((n) => n < 0n) || roundedNets.length === 0
      ? fixNets(netExact, net, decimals)
      : roundedNets;
  const shippingNet = nets[nets.length - 1] ?? 0n;

  let running = 0n;
  const lines: LineTotal[] = input.lines.map((l, i) => {
    running += amount[i] ?? 0n;
    return {
      gross: fmt(gross[i] ?? 0n),
      discount: fmt(lineDiscount[i] ?? 0n),
      amount: fmt(amount[i] ?? 0n),
      documentDiscount: fmt(share[i] ?? 0n),
      net: fmt(nets[i] ?? 0n),
      runningSubtotal: l.type === "subtotal" ? fmt(running) : null,
    };
  });

  const paid = roundUnits(units(input.paid), decimals);
  const balance = total - paid;
  return {
    currency: input.currency,
    decimals,
    lines,
    subtotal: fmt(subtotal),
    discount: fmt(docDiscount),
    shipping: fmt(shipping),
    shippingNet: fmt(shippingNet),
    taxes,
    taxTotal: fmt(taxTotal),
    net: fmt(net),
    total: fmt(total),
    paid: fmt(paid),
    balance: fmt(balance > 0n ? balance : 0n),
    credit: fmt(balance < 0n ? -balance : 0n),
  };
}

/** Rounds each exact net and puts the rounding difference on the largest one. */
function fixNets(exact: readonly bigint[], net: bigint, decimals: number): bigint[] {
  const rounded = exact.map((n) => roundUnits(n, decimals));
  const diff = net - rounded.reduce((s, n) => s + n, 0n);
  if (diff !== 0n && rounded.length > 0) {
    let biggest = 0;
    rounded.forEach((n, i) => {
      const abs = n < 0n ? -n : n;
      const best = rounded[biggest] ?? 0n;
      if (abs > (best < 0n ? -best : best)) biggest = i;
    });
    rounded[biggest] = (rounded[biggest] ?? 0n) + diff;
  }
  return rounded;
}

/** Whether every priced line's figures are valid decimals (for forms, before computing). */
export function lineProblems(line: LineInput): string | null {
  if (!isPricedLine(line.type)) return null;
  const decimal = /^-?\d+(\.\d{1,4})?$/;
  if (!decimal.test(line.quantity.trim())) return "Quantity must be a number (up to 4 decimals).";
  if (!decimal.test(line.unitPrice.trim())) return "Price must be a number (up to 4 decimals).";
  if (line.discount && !decimal.test(line.discount.value.trim())) {
    return "Discount must be a number.";
  }
  if (line.discount?.kind === "percent" && units(line.discount.value) > HUNDRED) {
    return "A discount can't be more than 100%.";
  }
  return null;
}
