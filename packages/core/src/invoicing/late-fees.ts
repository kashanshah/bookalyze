import { minorUnits } from "../currency";
import { AMOUNT_SCALE, divRound, formatDecimal, parseDecimal, roundUnits } from "../money";
import { applyPaymentsToSchedule, nextMilestoneDue, type ScheduleMilestone } from "./schedules";
import { addDaysToDate } from "./terms";

/**
 * Late fees (Invoicing Pro, `invoicing.late_fees`). A fee is never added to an issued invoice:
 * issued documents don't change, and their entry in the books is immutable. Instead each fee is a
 * separate debit note that refers to the invoice ("Late fee on INV-0012"), posted to accounts
 * receivable and income like any other debit note, and reminded and paid on its own.
 */

export type LateFeeRule = {
  /** A percentage of what's still owed, or a fixed amount in the invoice's currency. */
  kind: "percent" | "amount";
  value: string;
  /** Days after the due date before the first fee. */
  afterDays: number;
  /** Once, or again every month (30 days) while it stays unpaid. */
  repeat: "once" | "monthly";
};

/** The longest a fee can repeat: 12 fees on one invoice. */
export const LATE_FEE_MAX_COUNT = 12;
export const LATE_FEE_REPEAT_DAYS = 30;

/** A stored rule (settings.lateFee) read safely: null when missing or not usable. */
export function parseLateFeeRule(value: unknown): LateFeeRule | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const kind = v.kind === "percent" || v.kind === "amount" ? v.kind : null;
  const amount = typeof v.value === "string" ? v.value : null;
  const afterDays = typeof v.afterDays === "number" ? Math.floor(v.afterDays) : null;
  const repeat = v.repeat === "monthly" ? "monthly" : "once";
  if (!kind || !amount || afterDays === null || afterDays < 0 || afterDays > 365) return null;
  try {
    const units = parseDecimal(amount);
    if (units <= 0n) return null;
    if (kind === "percent" && units > parseDecimal("100")) return null;
  } catch {
    return null;
  }
  return { kind, value: amount, afterDays, repeat };
}

/** The fee on what's owed, rounded to the currency's minor units ("0" when nothing). */
export function lateFeeAmount(rule: LateFeeRule, balance: string, currency: string): string {
  const owed = parseDecimal(balance);
  if (owed <= 0n) return formatDecimal(0n);
  const decimals = Math.min(minorUnits(currency), AMOUNT_SCALE);
  if (rule.kind === "amount") return formatDecimal(roundUnits(parseDecimal(rule.value), decimals));
  // balance (4 places) × percent (4 places) / 100 → 8 places; back to 4, then to minor units.
  const raw = divRound(owed * parseDecimal(rule.value), 100n * 10n ** BigInt(AMOUNT_SCALE));
  return formatDecimal(roundUnits(raw, decimals));
}

/**
 * The fee to add today, or null: the first one `afterDays` after the due date, then (monthly) one
 * every 30 days after the last, up to 12 in all. `applied` is what was already added to it.
 */
export function lateFeeDue(input: {
  rule: LateFeeRule;
  dueDate: string | null;
  today: string;
  balance: string;
  currency: string;
  applied: { count: number; lastOn: string | null };
}): { amount: string; number: number } | null {
  const { rule, dueDate, today, applied } = input;
  if (!dueDate) return null;
  const firstOn = addDaysToDate(dueDate, rule.afterDays);
  if (today <= dueDate || today < firstOn) return null;
  if (applied.count > 0) {
    if (rule.repeat === "once" || applied.count >= LATE_FEE_MAX_COUNT) return null;
    if (!applied.lastOn || addDaysToDate(applied.lastOn, LATE_FEE_REPEAT_DAYS) > today) return null;
  }
  const amount = lateFeeAmount(rule, input.balance, input.currency);
  if (parseDecimal(amount) <= 0n) return null;
  return { amount, number: applied.count + 1 };
}

/** "5% of what's owed, 7 days after the due date, every month". */
export function lateFeeSummary(rule: LateFeeRule, currency?: string): string {
  const what =
    rule.kind === "percent"
      ? `${rule.value.includes(".") ? rule.value.replace(/0+$/, "").replace(/\.$/, "") : rule.value}% of what's owed`
      : `${currency ? `${currency} ` : ""}${rule.value}`;
  const when =
    rule.afterDays === 0
      ? "the day after the due date"
      : `${rule.afterDays} ${rule.afterDays === 1 ? "day" : "days"} after the due date`;
  return `${what}, ${when}${rule.repeat === "monthly" ? ", then every month until paid" : ""}`;
}

/**
 * What a late fee looks at for one invoice: the due date it counts from and the balance it's
 * worked out on. Without a payment schedule, the invoice's due date and everything still owed.
 * With one (Invoicing Pro), the first unpaid milestone's due date (as reminders use), and only
 * what's overdue on `today` (milestones past their date, less what's been paid), so a fee never
 * charges on milestones that aren't due yet.
 */
export function lateFeeBasis(input: {
  dueDate: string | null;
  schedule: readonly ScheduleMilestone[] | null | undefined;
  total: string;
  amountPaid: string;
  today: string;
}): { dueDate: string | null; balance: string } {
  const owed = formatDecimal(parseDecimal(input.total) - parseDecimal(input.amountPaid));
  if (!input.schedule?.length) return { dueDate: input.dueDate, balance: owed };
  const next = nextMilestoneDue(input.schedule, input.amountPaid);
  if (!next) return { dueDate: input.dueDate, balance: owed };
  const overdue = applyPaymentsToSchedule(input.schedule, input.amountPaid, input.today)
    .filter((m) => m.state === "overdue")
    .reduce((sum, m) => sum + parseDecimal(m.balance), 0n);
  return { dueDate: next.dueDate, balance: formatDecimal(overdue) };
}
