import { type AnalyticsThresholds, formatMoney, type SkuFlag } from "@bookalyze/core";

/** What a row on Products to act on carries that its reasons quote. */
export type ReasonRow = {
  currency: string | null;
  profitAfterAds: string | null;
  adSpend: string;
  inStock: number | null;
  assessment: {
    margin: number | null;
    roi: number | null;
    daysOfStock: number | null;
    stockAgeDays: number | null;
  };
};

/**
 * One plain sentence per warning sign with its number, for the Products to act on page and the
 * weekly analytics email, so both say the same thing.
 */
export function skuReason(
  row: ReasonRow,
  flag: SkuFlag,
  thresholds: AnalyticsThresholds,
  locale: string,
): string {
  const n = new Intl.NumberFormat(locale);
  const pct = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  const money = (v: string | null) =>
    v === null || row.currency === null ? "—" : formatMoney(v, row.currency, locale);
  const a = row.assessment;
  switch (flag) {
    case "losing":
      return `Loses ${money(row.profitAfterAds?.replace(/^-/, "") ?? null)} in the period, and would lose money even without ads.`;
    case "ads_losing":
      return `Its ad spend of ${money(row.adSpend)} is more than it makes before ads.`;
    case "low_margin":
      return `Keeps ${a.margin === null ? "—" : pct.format(a.margin)} of its sales after ads, below your ${thresholds.minMarginPct}%.`;
    case "low_roi":
      return `Earns ${a.roi === null ? "—" : pct.format(a.roi)} on what it cost you, below your ${thresholds.minRoiPct}%.`;
    case "not_selling":
      return `${n.format(row.inStock ?? 0)} in stock and none sold in the period.`;
    case "slow_mover":
      return `${n.format(a.daysOfStock ?? 0)} days of stock at its pace, more than your ${thresholds.maxDaysOfStock}.`;
    case "aged_stock":
      return `Its oldest stock arrived ${n.format(a.stockAgeDays ?? 0)} days ago, longer than your ${thresholds.maxStockAgeDays}.`;
  }
}
