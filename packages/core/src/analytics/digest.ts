import { addDaysIso } from "../entity/compliance";
import { parseDecimal } from "../money";
import type { SkuVerdict } from "./sku-flags";

/**
 * The weekly analytics email (feature `analytics.alerts`): every Monday morning in the company's
 * time zone, the products newly marked Discontinue or Watch since the last email, what to reorder
 * now, and the last seven days against the seven before. Pure: dates and hours come in.
 */

/** The digest goes out from this hour on Monday, company time. */
export const DIGEST_HOUR = 8;

/** The Monday of the week `date` (YYYY-MM-DD) falls in. */
export function weekStartOf(date: string): string {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 Sunday … 6 Saturday
  return addDaysIso(date, -((day + 6) % 7));
}

/**
 * Whether this week's digest is due: not sent for this week yet, and it's Monday from 8 in the
 * morning or later in the week (a run that was missed, or Analytics switched on mid-week).
 */
export function digestDue(input: {
  today: string;
  hour: number;
  lastWeekOf: string | null;
}): boolean {
  const week = weekStartOf(input.today);
  if (input.lastWeekOf !== null && input.lastWeekOf >= week) return false;
  return input.today > week || input.hour >= DIGEST_HOUR;
}

export type VerdictSnapshot = Record<string, SkuVerdict>;

/**
 * Rows whose suggestion is Discontinue or Watch now and was something else in the last email (or
 * weren't listed). With no earlier email, every flagged row is new.
 */
export function newlyFlagged<T extends { key: string; verdict: SkuVerdict }>(
  previous: VerdictSnapshot | null,
  current: readonly T[],
): { discontinue: T[]; watch: T[] } {
  const discontinue: T[] = [];
  const watch: T[] = [];
  for (const row of current) {
    if (row.verdict !== "discontinue" && row.verdict !== "watch") continue;
    if (previous?.[row.key] === row.verdict) continue;
    (row.verdict === "discontinue" ? discontinue : watch).push(row);
  }
  return { discontinue, watch };
}

export function verdictSnapshot(rows: readonly { key: string; verdict: SkuVerdict }[]) {
  const snapshot: VerdictSnapshot = {};
  for (const r of rows) snapshot[r.key] = r.verdict;
  return snapshot;
}

/**
 * The change from `before` to `now` as a share of `before` (0.25 is up a quarter), from decimal
 * strings. Null when there's nothing to compare with (before is zero), or either is unknown.
 */
export function weekChange(now: string | null, before: string | null): number | null {
  if (now === null || before === null) return null;
  const b = parseDecimal(before);
  if (b === 0n) return null;
  const diff = parseDecimal(now) - b;
  const abs = b < 0n ? -b : b;
  return Number((diff * 1_000_000n) / abs) / 1_000_000;
}
