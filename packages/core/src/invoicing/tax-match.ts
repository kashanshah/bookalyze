/**
 * Finding a tax rate from the way a person or an AI assistant says it: "HST" for "HST 13%
 * (Ontario)", "13%" or "VAT 5" by its rate, or the exact name. Used where documents are made from
 * names (agents, bulk CSV), so "plus 13% HST" works without knowing the rate's full name.
 */

export type TaxRateMatch<T> =
  | { kind: "found"; rate: T }
  | { kind: "ambiguous"; rates: T[] }
  | { kind: "none" };

/** "13.0000" → "13", "9.9750" → "9.975", "05" → "5": a rate as people write it. */
export function plainRate(rate: string): string {
  const [whole = "0", fraction = ""] = rate.trim().split(".");
  const w = whole.replace(/^0+(?=\d)/, "");
  const f = fraction.replace(/0+$/, "");
  return f ? `${w}.${f}` : w;
}

const NUMBER = /(\d+(?:\.\d+)?)\s*%?/g;

export function matchTaxRate<T extends { name: string; rate: string }>(
  rates: readonly T[],
  query: string,
): TaxRateMatch<T> {
  const q = query.trim().toLowerCase();
  if (!q) return { kind: "none" };
  const exact = rates.filter((r) => r.name.trim().toLowerCase() === q);
  if (exact.length === 1 && exact[0]) return { kind: "found", rate: exact[0] };

  const numbers = [...q.matchAll(NUMBER)].map((m) => plainRate(m[1] ?? ""));
  const words = q
    .replace(NUMBER, " ")
    .split(/[^\p{L}]+/u)
    .filter((w) => w.length > 0 && w !== "tax" && w !== "rate");
  if (!numbers.length && !words.length) return { kind: "none" };

  const candidates = rates.filter((r) => {
    const name = r.name.toLowerCase();
    if (!words.every((w) => name.includes(w))) return false;
    return numbers.every((n) => plainRate(r.rate) === n);
  });
  if (candidates.length === 1 && candidates[0]) return { kind: "found", rate: candidates[0] };
  if (candidates.length > 1) return { kind: "ambiguous", rates: candidates };
  return { kind: "none" };
}
