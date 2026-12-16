/**
 * Spotting marketplace payouts in a bank account on the free books: money in whose description
 * names Amazon, Walmart, Noon or eBay. They're offered Marketplaces, which splits each payout into
 * sales, fees and tax. Only deposits count: paying for something on Amazon isn't a payout.
 */

export const PAYOUT_MARKETPLACES = ["Amazon", "Walmart", "Noon", "eBay"] as const;
export type PayoutMarketplace = (typeof PAYOUT_MARKETPLACES)[number];

/** Whole words only, so "afternoon" isn't Noon. "AMZN" is how many banks show Amazon. */
const PATTERNS: readonly [PayoutMarketplace, RegExp][] = [
  ["Amazon", /\b(amazon|amzn)\b/i],
  ["Walmart", /\bwalmart\b/i],
  ["Noon", /\bnoon\b/i],
  ["eBay", /\bebay\b/i],
];

/** For SQL (Postgres `~*`, where `\m`/`\M` are word boundaries): the same words as above. */
export const PAYOUT_TEXT_PATTERN = "\\m(amazon|amzn|walmart|noon|ebay)\\M";

/** The marketplace a deposit's description names, or null. */
export function payoutMarketplace(text: string): PayoutMarketplace | null {
  for (const [name, pattern] of PATTERNS) if (pattern.test(text)) return name;
  return null;
}

/** The marketplaces named across some deposits, in a fixed order, each once. */
export function payoutMarketplaces(texts: readonly string[]): PayoutMarketplace[] {
  const found = new Set(texts.map(payoutMarketplace));
  return PAYOUT_MARKETPLACES.filter((m) => found.has(m));
}
