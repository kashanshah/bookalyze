import { minorUnits } from "../currency";
import {
  AMOUNT_SCALE,
  divRound,
  formatDecimal,
  isDecimal,
  parseDecimal,
  roundUnits,
} from "../money";

/**
 * Deposits and payment schedules (Invoicing Pro, `invoicing.payment_schedules`): one invoice
 * split into milestones, each an amount or a percent of the total with its own due date. The
 * schedule lives on the document (`documents.data.schedule`); payments are applied to the
 * milestones in order, so the first unpaid one is what's due next. All maths is exact.
 */

export type ScheduleMilestoneInput = {
  label: string;
  /** "percent" of the total, or a fixed "amount" in the document's currency. */
  kind: "percent" | "amount";
  value: string;
  dueDate: string;
};

export type ScheduleMilestone = ScheduleMilestoneInput & {
  /** What this milestone asks for, rounded to the currency. */
  amount: string;
};

export type MilestoneState = "paid" | "partly_paid" | "open" | "overdue";

export type ScheduleMilestoneStatus = ScheduleMilestone & {
  paid: string;
  balance: string;
  state: MilestoneState;
};

export const SCHEDULE_LIMITS = { milestones: 12, label: 80 } as const;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const HUNDRED = parseDecimal("100");

export type ScheduleResult =
  | { ok: true; milestones: ScheduleMilestone[] }
  | { ok: false; message: string; field?: string };

/**
 * Works out each milestone's amount for a document total. Percents are of the total; fixed
 * amounts are taken as typed. The last milestone takes the rounding cents, so the milestones
 * always add up to the total exactly; a schedule that asks for more or less than the total
 * (beyond a cent of rounding per percent milestone) is refused.
 */
export function resolveSchedule(input: {
  total: string;
  currency: string;
  milestones: readonly ScheduleMilestoneInput[];
  issueDate?: string | null;
}): ScheduleResult {
  const { milestones } = input;
  if (milestones.length === 0) return { ok: true, milestones: [] };
  if (milestones.length < 2) {
    return { ok: false, message: "A schedule needs at least two payments.", field: "schedule" };
  }
  if (milestones.length > SCHEDULE_LIMITS.milestones) {
    return {
      ok: false,
      message: `A schedule can have up to ${SCHEDULE_LIMITS.milestones} payments.`,
      field: "schedule",
    };
  }
  const decimals = minorUnits(input.currency);
  const total = roundUnits(parseDecimal(input.total), decimals);
  if (total <= 0n) {
    return { ok: false, message: "A schedule needs a total above zero.", field: "schedule" };
  }
  const amounts: bigint[] = [];
  let percentSum = 0n;
  let previous = "";
  for (const [i, m] of milestones.entries()) {
    const field = `schedule.${i}`;
    if (!m.label.trim())
      return { ok: false, message: "Name each payment.", field: `${field}.label` };
    if (!DATE.test(m.dueDate)) {
      return { ok: false, message: "Give each payment a due date.", field: `${field}.dueDate` };
    }
    if (input.issueDate && m.dueDate < input.issueDate) {
      return {
        ok: false,
        message: "A payment can't be due before the document's date.",
        field: `${field}.dueDate`,
      };
    }
    if (previous && m.dueDate < previous) {
      return {
        ok: false,
        message: "Put the payments in the order they're due.",
        field: `${field}.dueDate`,
      };
    }
    previous = m.dueDate;
    if (!isDecimal(m.value)) {
      return { ok: false, message: "Enter a number.", field: `${field}.value` };
    }
    let value: bigint;
    try {
      value = parseDecimal(m.value);
    } catch {
      return { ok: false, message: "Use at most 4 decimal places.", field: `${field}.value` };
    }
    if (value <= 0n) {
      return { ok: false, message: "Each payment must be above zero.", field: `${field}.value` };
    }
    if (m.kind === "percent") {
      percentSum += value;
      amounts.push(roundUnits(divRound(total * value, HUNDRED), decimals));
    } else {
      amounts.push(roundUnits(value, decimals));
    }
  }
  if (percentSum > HUNDRED) {
    return { ok: false, message: "The percentages add up to more than 100%.", field: "schedule" };
  }
  const sum = amounts.reduce((a, b) => a + b, 0n);
  const step = 10n ** BigInt(AMOUNT_SCALE - Math.min(decimals, AMOUNT_SCALE));
  const percentCount = BigInt(milestones.filter((m) => m.kind === "percent").length);
  const tolerance = percentCount * step;
  const diff = total - sum;
  const allPercent = percentCount === BigInt(milestones.length);
  if (allPercent && percentSum !== HUNDRED) {
    return { ok: false, message: "The percentages must add up to 100%.", field: "schedule" };
  }
  if (diff > tolerance || diff < -tolerance) {
    const money = formatDecimal(diff < 0n ? -diff : diff).replace(/\.?0+$/, "");
    return {
      ok: false,
      message:
        diff > 0n
          ? `The payments are ${money} short of the total. Add it to a payment, or make one a percent.`
          : `The payments are ${money} more than the total.`,
      field: "schedule",
    };
  }
  const lastIndex = amounts.length - 1;
  amounts[lastIndex] = (amounts[lastIndex] ?? 0n) + diff;
  if ((amounts[lastIndex] ?? 0n) <= 0n) {
    return { ok: false, message: "The last payment would be zero.", field: "schedule" };
  }
  return {
    ok: true,
    milestones: milestones.map((m, i) => ({
      label: m.label.trim().slice(0, SCHEDULE_LIMITS.label),
      kind: m.kind,
      value: m.value.trim(),
      dueDate: m.dueDate,
      amount: formatDecimal(amounts[i] ?? 0n),
    })),
  };
}

/**
 * Applies what's been paid to the milestones in order: each one is paid, partly paid, open, or
 * overdue (open and past its due date on `today`).
 */
export function applyPaymentsToSchedule(
  milestones: readonly ScheduleMilestone[],
  paid: string,
  today: string,
): ScheduleMilestoneStatus[] {
  let left = parseDecimal(paid || "0");
  if (left < 0n) left = 0n;
  return milestones.map((m) => {
    const amount = parseDecimal(m.amount);
    const applied = left >= amount ? amount : left;
    left -= applied;
    const balance = amount - applied;
    const state: MilestoneState =
      balance === 0n
        ? "paid"
        : applied > 0n
          ? "partly_paid"
          : m.dueDate < today
            ? "overdue"
            : "open";
    return {
      ...m,
      paid: formatDecimal(applied),
      balance: formatDecimal(balance),
      state: state === "partly_paid" && m.dueDate < today ? "overdue" : state,
    };
  });
}

/** The first milestone still owed, or null when everything is paid. */
export function nextMilestoneDue(
  milestones: readonly ScheduleMilestone[],
  paid: string,
): (ScheduleMilestone & { balance: string }) | null {
  const states = applyPaymentsToSchedule(milestones, paid, "0000-00-00");
  const next = states.find((m) => m.state !== "paid");
  return next ? { ...next, balance: next.balance } : null;
}

/**
 * The date reminders count from: the next unpaid milestone's due date when the document has a
 * schedule, else its own due date.
 */
export function reminderDueDate(
  dueDate: string | null,
  milestones: readonly ScheduleMilestone[] | null | undefined,
  paid: string,
): string | null {
  if (!milestones?.length) return dueDate;
  return nextMilestoneDue(milestones, paid)?.dueDate ?? dueDate;
}

function isObj(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Reads `documents.data.schedule` defensively (it's JSON from the database). */
export function readSchedule(raw: unknown): ScheduleMilestone[] {
  if (!Array.isArray(raw)) return [];
  const out: ScheduleMilestone[] = [];
  for (const m of raw.slice(0, SCHEDULE_LIMITS.milestones)) {
    if (!isObj(m)) continue;
    const amount = typeof m.amount === "string" && isDecimal(m.amount) ? m.amount : null;
    const dueDate = typeof m.dueDate === "string" && DATE.test(m.dueDate) ? m.dueDate : null;
    if (!amount || !dueDate) continue;
    out.push({
      label: typeof m.label === "string" ? m.label.slice(0, SCHEDULE_LIMITS.label) : "Payment",
      kind: m.kind === "percent" ? "percent" : "amount",
      value: typeof m.value === "string" ? m.value : amount,
      dueDate,
      amount,
    });
  }
  return out;
}

/** A deposit and the rest: the one-click schedule the editor offers. */
export function depositSchedule(input: {
  depositPercent: string;
  depositDue: string;
  balanceDue: string;
}): ScheduleMilestoneInput[] {
  const rest = formatDecimal(HUNDRED - parseDecimal(input.depositPercent));
  return [
    { label: "Deposit", kind: "percent", value: input.depositPercent, dueDate: input.depositDue },
    {
      label: "Balance",
      kind: "percent",
      value: rest.replace(/\.?0+$/, ""),
      dueDate: input.balanceDue,
    },
  ];
}
