import { minorUnits } from "../../currency";
import { AMOUNT_SCALE, formatDecimal, parseDecimal, roundUnits } from "../../money";

/**
 * Display formatting for printed documents. Pure string work on exact decimals: no floats and no
 * Intl, so the editor preview, the server PDF and the tests always print the same characters.
 */

function units(value: string | null | undefined): bigint {
  if (value == null || value.trim() === "") return 0n;
  try {
    return parseDecimal(value, AMOUNT_SCALE);
  } catch {
    return 0n;
  }
}

function group(whole: string): string {
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * An amount rounded to the currency's minor units, with thousands separators: "1,250.00",
 * "1,250.500" for KWD, "1,250" for JPY. `signed` prints a minus even for a positive amount
 * (a discount).
 */
export function formatAmount(
  value: string | null | undefined,
  currency: string,
  options: { signed?: boolean } = {},
): string {
  const decimals = Math.min(minorUnits(currency), AMOUNT_SCALE);
  const rounded = roundUnits(units(value), decimals);
  const negative = rounded < 0n;
  const text = formatDecimal(negative ? -rounded : rounded, AMOUNT_SCALE);
  const [whole = "0", fraction = ""] = text.split(".");
  const body = decimals > 0 ? `${group(whole)}.${fraction.slice(0, decimals)}` : group(whole);
  const isZero = rounded === 0n;
  return (negative || options.signed) && !isZero ? `-${body}` : body;
}

/** "AED 1,250.00": the ISO code, never a symbol, so it reads the same in any font or language. */
export function formatMoneyText(
  value: string | null | undefined,
  currency: string,
  options: { signed?: boolean } = {},
): string {
  const amount = formatAmount(value, currency, options);
  return amount.startsWith("-") ? `-${currency} ${amount.slice(1)}` : `${currency} ${amount}`;
}

/** Whether an amount is zero (or missing). */
export function isZeroAmount(value: string | null | undefined): boolean {
  return units(value) === 0n;
}

/** A quantity without trailing zeros: "2.0000" → "2", "1.5000" → "1.5". */
export function formatQuantity(value: string | null | undefined): string {
  if (value == null || value.trim() === "") return "";
  const n = units(value);
  const negative = n < 0n;
  const text = formatDecimal(negative ? -n : n, AMOUNT_SCALE);
  const [whole = "0", fraction = ""] = text.split(".");
  const trimmed = fraction.replace(/0+$/, "");
  const body = trimmed ? `${group(whole)}.${trimmed}` : group(whole);
  return negative ? `-${body}` : body;
}

/** A percentage without trailing zeros: "5.0000" → "5%", "9.975" → "9.975%". */
export function formatPercent(value: string | null | undefined): string {
  return `${formatQuantity(value || "0")}%`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-10-07" → "7 Oct 2026". Anything else is printed as given. */
export function formatDocumentDate(value: string | null | undefined): string {
  if (!value) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const [, year, month, day] = match;
  const name = MONTHS[Number(month) - 1];
  return name ? `${Number(day)} ${name} ${year}` : value;
}
