import { daysBetween } from "../entity/compliance";
import { parseDecimal } from "../money";

/**
 * Analytics → Products to act on (PLAN.md §3.7): each product's warning signs over a period, and
 * a Continue / Watch / Discontinue suggestion from them, with the numbers behind it. Profit comes
 * from Profit by product (after the marketplace's fees, product cost and ads); stock from the
 * reorder planner's pace and the stock lots. Pure: no database, no dates from the clock.
 */

export const SKU_FLAGS = [
  "losing",
  "ads_losing",
  "low_margin",
  "low_roi",
  "not_selling",
  "slow_mover",
  "aged_stock",
] as const;
export type SkuFlag = (typeof SKU_FLAGS)[number];

export const SKU_VERDICTS = ["discontinue", "watch", "continue", "too_early"] as const;
export type SkuVerdict = (typeof SKU_VERDICTS)[number];

export type AnalyticsThresholds = {
  /** Flag a margin after ads below this percent of sales. */
  minMarginPct: number;
  /** Flag a return on the product's cost (profit after ads ÷ product cost) below this percent. */
  minRoiPct: number;
  /** Flag more stock than this many days of sales at the current pace. */
  maxDaysOfStock: number;
  /** Flag stock received more than this many days ago and still unsold. */
  maxStockAgeDays: number;
  /** Fewer units sold in the period than this: too early to judge its profit. */
  minUnits: number;
};

/**
 * Defaults: a 10% margin and a 30% return on cost are the floor most sellers aim for; Amazon
 * charges long-term storage from 181 days, so stock older than 150 days is the time to act; four
 * months of stock is more than one reorder's worth for most products.
 */
export const DEFAULT_ANALYTICS_THRESHOLDS: AnalyticsThresholds = {
  minMarginPct: 10,
  minRoiPct: 30,
  maxDaysOfStock: 120,
  maxStockAgeDays: 150,
  minUnits: 5,
};

export const SKU_FLAG_LABELS: Record<SkuFlag, { label: string; hint: string }> = {
  losing: {
    label: "Loses money",
    hint: "Its price doesn't cover the marketplace's fees and what it costs, even before ads.",
  },
  ads_losing: {
    label: "Ads make it lose",
    hint: "It makes money on its own, but its ad spend is more than that profit.",
  },
  low_margin: {
    label: "Low margin",
    hint: "What's left after fees, product cost and ads is a small share of its sales.",
  },
  low_roi: {
    label: "Low return on cost",
    hint: "The profit is small for the money tied up in buying it.",
  },
  not_selling: {
    label: "Not selling",
    hint: "It has stock but sold nothing in the period.",
  },
  slow_mover: {
    label: "Slow mover",
    hint: "At the pace it's selling, the stock on hand lasts a long time.",
  },
  aged_stock: {
    label: "Old stock",
    hint: "Some of its stock has been sitting a long time. Amazon charges long-term storage from 181 days.",
  },
};

export const SKU_VERDICT_LABELS: Record<SkuVerdict, { label: string; hint: string }> = {
  discontinue: {
    label: "Discontinue",
    hint: "Stop reordering it. Raise the price or clear the stock you have.",
  },
  watch: {
    label: "Watch",
    hint: "Worth keeping, but something needs fixing: see the reasons.",
  },
  continue: { label: "Continue", hint: "Profitable and selling at a healthy pace." },
  too_early: {
    label: "Too early to tell",
    hint: "Not enough sales in the period, or its cost isn't set yet.",
  },
};

export type SkuFlagInput = {
  /** Units sold in the period. */
  units: number;
  /** Money as decimal strings, in one currency. Null: not known (no keep rate or cost). */
  sales: string;
  profitBeforeAds: string | null;
  profitAfterAds: string | null;
  productCost: string | null;
  /** Units in stock now (0 for made-to-order). Null: not a stocked product. */
  inStock: number | null;
  /** Units a day at the current pace (the reorder planner's). */
  velocity: number;
  /** The day the oldest unit still in stock was received, and the company's today. */
  oldestStockOn: string | null;
  today: string;
};

export type SkuAssessment = {
  flags: SkuFlag[];
  verdict: SkuVerdict;
  /** Profit after ads ÷ sales. */
  margin: number | null;
  /** Profit after ads ÷ product cost. */
  roi: number | null;
  /** Days the stock lasts at the current pace; null when not selling or not stocked. */
  daysOfStock: number | null;
  /** Days since the oldest unit in stock was received. */
  stockAgeDays: number | null;
};

/** a ÷ b as a number, from decimal strings (ratios aren't money, so a float is fine here). */
function ratio(a: string, b: string): number | null {
  const d = parseDecimal(b);
  if (d === 0n) return null;
  return Number((parseDecimal(a) * 1_000_000n) / d) / 1_000_000;
}

export function assessSku(input: SkuFlagInput, t: AnalyticsThresholds): SkuAssessment {
  const flags: SkuFlag[] = [];
  const judged = input.units >= t.minUnits;
  const before = input.profitBeforeAds === null ? null : parseDecimal(input.profitBeforeAds);
  const after = input.profitAfterAds === null ? null : parseDecimal(input.profitAfterAds);
  const margin = after === null ? null : ratio(input.profitAfterAds as string, input.sales);
  const roi =
    after === null || input.productCost === null
      ? null
      : ratio(input.profitAfterAds as string, input.productCost);

  if (judged && before !== null && after !== null) {
    if (before < 0n) flags.push("losing");
    else if (after < 0n) flags.push("ads_losing");
    else {
      if (margin !== null && margin * 100 < t.minMarginPct) flags.push("low_margin");
      if (roi !== null && roi * 100 < t.minRoiPct) flags.push("low_roi");
    }
  }

  const inStock = input.inStock ?? 0;
  const daysOfStock =
    inStock > 0 && input.velocity > 0 ? Math.floor(inStock / input.velocity) : null;
  const stockAgeDays =
    inStock > 0 && input.oldestStockOn
      ? Math.max(0, daysBetween(input.oldestStockOn, input.today))
      : null;
  if (inStock > 0 && input.units === 0 && input.velocity <= 0) flags.push("not_selling");
  else if (daysOfStock !== null && daysOfStock > t.maxDaysOfStock) flags.push("slow_mover");
  if (stockAgeDays !== null && stockAgeDays > t.maxStockAgeDays) flags.push("aged_stock");

  const has = (f: SkuFlag) => flags.includes(f);
  const stuck = has("not_selling") || has("slow_mover") || has("aged_stock");
  let verdict: SkuVerdict;
  if (has("losing") || (has("not_selling") && has("aged_stock")) || (has("ads_losing") && stuck)) {
    verdict = "discontinue";
  } else if (flags.length) verdict = "watch";
  else if (judged && after !== null) verdict = "continue";
  else verdict = "too_early";

  return { flags, verdict, margin, roi, daysOfStock, stockAgeDays };
}

const VERDICT_RANK: Record<SkuVerdict, number> = {
  discontinue: 0,
  watch: 1,
  too_early: 2,
  continue: 3,
};

/** Discontinue first, then Watch (most reasons first), then the rest. */
export function compareAssessments(a: SkuAssessment, b: SkuAssessment): number {
  return VERDICT_RANK[a.verdict] - VERDICT_RANK[b.verdict] || b.flags.length - a.flags.length;
}

/**
 * The oldest unit still in stock: lots are sold oldest first, so the units already shipped but
 * not yet costed come off the oldest lots. `lots` is each lot's received day and units left.
 */
export function oldestInStock(
  lots: readonly { receivedOn: string; remaining: number }[],
  inStock: number,
): string | null {
  if (inStock <= 0) return null;
  const sorted = [...lots]
    .filter((l) => l.remaining > 0)
    .sort((a, b) => a.receivedOn.localeCompare(b.receivedOn));
  let toSkip = sorted.reduce((t, l) => t + l.remaining, 0) - inStock;
  for (const lot of sorted) {
    if (toSkip >= lot.remaining) {
      toSkip -= lot.remaining;
      continue;
    }
    return lot.receivedOn;
  }
  return null;
}
