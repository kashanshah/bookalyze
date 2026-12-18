/** "120.5000" → "120.50", "120.0000" → "120": an amount as a person types it. */
export function trimAmount(value: string): string {
  const [whole, frac = ""] = value.split(".");
  const kept = frac.replace(/0+$/, "");
  return kept.length ? `${whole}.${kept.padEnd(2, "0")}` : (whole ?? "0");
}
