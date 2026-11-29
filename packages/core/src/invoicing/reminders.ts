import { addDaysToDate } from "./terms";

/**
 * Payment reminders (docs/INVOICING.md §2 "Sending"). A schedule is a list of days relative to the
 * due date: negative before it, positive after. Free invoicing uses the default schedule; Invoicing
 * Pro can set its own (`invoicing.custom_emails`).
 */

/** 3 days before the due date, then 1, 7 and 14 days after. */
export const DEFAULT_REMINDER_DAYS: readonly number[] = [-3, 1, 7, 14];

/**
 * The days a schedule may use. The job looks at documents due within the next week
 * (`invoicing_due_orgs()`), so the earliest reminder is 7 days before the due date.
 */
export const REMINDER_DAY_MIN = -7;
export const REMINDER_DAY_MAX = 90;
export const REMINDER_MAX_STEPS = 8;

/**
 * A reminder missed (the job didn't run that day) is still sent this many days later; older ones
 * are dropped, so a document issued long after its due date doesn't get a "two weeks late" email
 * the moment it's issued.
 */
export const REMINDER_CATCH_UP_DAYS = 2;

/** A schedule cleaned up: whole days in range, no repeats, in order. */
export function normalizeReminderDays(days: readonly number[]): number[] {
  const kept = days
    .filter((d) => Number.isInteger(d) && d >= REMINDER_DAY_MIN && d <= REMINDER_DAY_MAX)
    .filter((d, i, all) => all.indexOf(d) === i)
    .sort((a, b) => a - b);
  return kept.slice(0, REMINDER_MAX_STEPS);
}

/** The schedule a company uses: its own with Invoicing Pro, else the default. */
export function reminderScheduleFor(
  settings: { enabled: boolean; days: readonly number[] } | null | undefined,
  pro: boolean,
): number[] {
  if (settings && !settings.enabled) return [];
  if (!pro || !settings) return [...DEFAULT_REMINDER_DAYS];
  const days = normalizeReminderDays(settings.days);
  return days.length ? days : [...DEFAULT_REMINDER_DAYS];
}

/** "3 days before it's due", "on the due date", "1 day late". */
export function reminderDayLabel(day: number): string {
  if (day === 0) return "on the due date";
  const n = Math.abs(day);
  const unit = n === 1 ? "day" : "days";
  return day < 0 ? `${n} ${unit} before it's due` : `${n} ${unit} late`;
}

export type InvoiceReminderDue = {
  /** The step of the schedule being sent (days from the due date). */
  day: number;
  /** The date that step fell on. */
  on: string;
};

/**
 * The reminder to send today, or null. A step is due once its date has come (or came within the
 * catch-up window), and only one reminder goes out per document per day: nothing is sent when one
 * was already sent on or after the step's date.
 */
export function invoiceReminderDue(input: {
  dueDate: string | null;
  today: string;
  days: readonly number[];
  /** The company-local date of the last reminder sent, if any. */
  lastRemindedOn: string | null;
  /** The document's issue date: no reminder for a step that fell before it was issued. */
  issueDate?: string | null;
}): InvoiceReminderDue | null {
  const { dueDate, today, lastRemindedOn } = input;
  if (!dueDate) return null;
  if (lastRemindedOn && lastRemindedOn >= today) return null;
  let found: InvoiceReminderDue | null = null;
  for (const day of [...input.days].sort((a, b) => a - b)) {
    const on = addDaysToDate(dueDate, day);
    if (on > today) break;
    found = { day, on };
  }
  if (!found) return null;
  if (addDaysToDate(found.on, REMINDER_CATCH_UP_DAYS) < today) return null;
  if (input.issueDate && found.on < input.issueDate) return null;
  if (lastRemindedOn && lastRemindedOn >= found.on) return null;
  return found;
}
