import { addDaysToDate } from "./terms";

/**
 * Recurring invoices: a schedule that makes an invoice every `every` weeks, months, quarters or
 * years from its start date. Dates are worked out from the start date each time, never from the
 * previous run, so a schedule starting on 31 January runs on 28 (or 29) February and then on
 * 31 March again rather than drifting to the 28th.
 */

export const RECURRING_FREQUENCY_OPTIONS = ["week", "month", "quarter", "year"] as const;
export type RecurringFrequency = (typeof RECURRING_FREQUENCY_OPTIONS)[number];

export const RECURRING_FREQUENCY_LABELS: Record<RecurringFrequency, { one: string; many: string }> =
  {
    week: { one: "week", many: "weeks" },
    month: { one: "month", many: "months" },
    quarter: { one: "quarter", many: "quarters" },
    year: { one: "year", many: "years" },
  };

/** "Every month", "Every 2 weeks". */
export function recurringLabel(frequency: RecurringFrequency, every: number): string {
  const unit = RECURRING_FREQUENCY_LABELS[frequency];
  return every === 1 ? `Every ${unit.one}` : `Every ${every} ${unit.many}`;
}

function parts(date: string): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new Error(`Not a date: "${date}"`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function iso(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** The date `months` months later, on the same day or the month's last day when it's shorter. */
export function addMonthsClamped(date: string, months: number): string {
  const [y, m, d] = parts(date);
  const index = y * 12 + (m - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return iso(year, month, Math.min(d, daysInMonth(year, month)));
}

/** The `n`th run of a schedule (0 is the start date). */
export function recurringDateAt(
  startsOn: string,
  frequency: RecurringFrequency,
  every: number,
  n: number,
): string {
  const step = Math.max(1, Math.floor(every)) * n;
  switch (frequency) {
    case "week":
      return addDaysToDate(startsOn, 7 * step);
    case "month":
      return addMonthsClamped(startsOn, step);
    case "quarter":
      return addMonthsClamped(startsOn, 3 * step);
    case "year":
      return addMonthsClamped(startsOn, 12 * step);
  }
}

/** The first run strictly after `after` (or the start date when it's later). */
export function nextRecurringOn(
  startsOn: string,
  frequency: RecurringFrequency,
  every: number,
  after: string,
): string {
  if (startsOn > after) return startsOn;
  // A good first guess, then step: at most a few iterations even for weekly schedules.
  const [sy, sm] = parts(startsOn);
  const [ay, am] = parts(after);
  const monthsApart = (ay - sy) * 12 + (am - sm);
  const perRun = { week: 0, month: 1, quarter: 3, year: 12 }[frequency] * Math.max(1, every);
  let n =
    frequency === "week"
      ? Math.max(
          0,
          Math.floor((Date.parse(after) - Date.parse(startsOn)) / (86_400_000 * 7 * every)) - 1,
        )
      : Math.max(0, Math.floor(monthsApart / perRun) - 1);
  while (recurringDateAt(startsOn, frequency, every, n) <= after) n++;
  return recurringDateAt(startsOn, frequency, every, n);
}

export type RecurringSchedule = {
  startsOn: string;
  frequency: RecurringFrequency;
  every: number;
  /** Stop after this date. */
  endsOn: string | null;
  /** Invoices still to make, when it stops after a count. */
  remaining: number | null;
};

/** What happens to a schedule after it runs on `ranOn`: the next date, or ended. */
export function advanceRecurring(
  schedule: RecurringSchedule,
  ranOn: string,
): { nextOn: string | null; remaining: number | null; ended: boolean } {
  const remaining = schedule.remaining === null ? null : Math.max(0, schedule.remaining - 1);
  if (remaining === 0) return { nextOn: null, remaining, ended: true };
  const next = nextRecurringOn(schedule.startsOn, schedule.frequency, schedule.every, ranOn);
  if (schedule.endsOn && next > schedule.endsOn) return { nextOn: null, remaining, ended: true };
  return { nextOn: next, remaining, ended: false };
}

/** The next few runs from `from` (the next run), for the schedule's preview. */
export function recurringPreview(
  schedule: RecurringSchedule,
  from: string | null,
  count = 4,
): string[] {
  const out: string[] = [];
  let next = from;
  let remaining = schedule.remaining;
  while (next && out.length < count) {
    if (schedule.endsOn && next > schedule.endsOn) break;
    if (remaining !== null && remaining <= 0) break;
    out.push(next);
    if (remaining !== null) remaining--;
    next = nextRecurringOn(schedule.startsOn, schedule.frequency, schedule.every, next);
  }
  return out;
}

/** The first run of a new schedule: its start date, or the next run after today if that's past. */
export function firstRecurringOn(
  schedule: Pick<RecurringSchedule, "startsOn" | "frequency" | "every">,
  today: string,
): string {
  if (schedule.startsOn >= today) return schedule.startsOn;
  return nextRecurringOn(
    schedule.startsOn,
    schedule.frequency,
    schedule.every,
    addDaysToDate(today, -1),
  );
}
