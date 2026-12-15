/**
 * The site's own pricing bits. Prices, parts and what each includes come from the app's billing
 * (`@bookalyze/core`, `billing/plan.ts`), so the two can't drift apart.
 */

export type Interval = "month" | "year";

/**
 * Currencies pegged to the US dollar, so the local price is exact. Others (CAD, MXN, EGP) float:
 * the card's bank converts at its own rate, and we don't guess one here.
 */
export const PEGGED: readonly { code: string; perUsd: number }[] = [
  { code: "AED", perUsd: 3.6725 },
  { code: "SAR", perUsd: 3.75 },
];
