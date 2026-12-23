import "server-only";
import {
  addDaysToDate,
  can,
  INVOICING_PRO_FEATURES,
  invoiceReminderDue,
  type LateFeeRule,
  lateFeeBasis,
  lateFeeDue,
  parseLateFeeRule,
  readSchedule,
  reminderDueDate,
  reminderRepeatFor,
  reminderScheduleFor,
} from "@bookalyze/core";
import {
  CHASE_PAGE_SIZE,
  type ChaseCandidate,
  type ChaseCursor,
  chaseCandidates,
  claimReminder,
  dueRecurringProfiles,
  getDb,
  getInvoicingSettings,
  invoicingDueOrgs,
  lateFeesApplied,
  nextChaseCursor,
} from "@bookalyze/db";
import { formatOrderDay, nowIn } from "@/lib/dates";
import { inOrg } from "./accounting";
import { hasInvoicingPro, type InvoicingContext } from "./invoicing";
import { addLateFee, runRecurringProfile, sendReminder } from "./invoicing-send";
import { logError, logWarn } from "./log";
import { loadSystemOrgContext } from "./org";
import { matchStripePayoutsNow } from "./stripe-connect";

/**
 * The invoicing job (docs/INVOICING.md §2), hourly on the :00 slot with the other jobs, so the
 * database sleeps in between. For each company with something due (`invoicing_due_orgs()`): make
 * the recurring invoices due today, add late fees (Invoicing Pro) and send payment reminders.
 * Nothing goes out before 8 in the morning in the company's time zone; everything is claimed in
 * the database first, so a run that overlaps another never sends or makes anything twice.
 */

/** No company's emails go out before this hour, in its own time zone. */
export const INVOICING_JOB_FIRST_HOUR = 8;

export type InvoicingJobTally = {
  companies: number;
  recurring: number;
  reminders: number;
  lateFees: number;
  failed: number;
};

export async function runInvoicingJob(budgetMs: number): Promise<InvoicingJobTally> {
  const deadline = Date.now() + budgetMs;
  const orgs = await invoicingDueOrgs(getDb());
  const tally: InvoicingJobTally = {
    companies: orgs.length,
    recurring: 0,
    reminders: 0,
    lateFees: 0,
    failed: 0,
  };
  for (const orgId of orgs) {
    if (Date.now() >= deadline) break;
    try {
      const ctx = await loadSystemOrgContext(orgId);
      if (!ctx?.profile) continue;
      if (!can(ctx.plan, ctx.enabledModules, "invoicing.documents")) continue;
      const r = await runOrgInvoicing(
        ctx as InvoicingContext,
        Math.min(deadline, Date.now() + 60_000),
      );
      tally.recurring += r.recurring;
      tally.reminders += r.reminders;
      tally.lateFees += r.lateFees;
      tally.failed += r.failed;
    } catch (error) {
      tally.failed++;
      logError("job.invoicing_failed", error, { orgId });
    }
  }
  return tally;
}

/** One company's run: recurring invoices, then late fees, then reminders. */
export async function runOrgInvoicing(
  ctx: InvoicingContext,
  deadline: number,
): Promise<Omit<InvoicingJobTally, "companies">> {
  const out = { recurring: 0, reminders: 0, lateFees: 0, failed: 0 };
  const { date: today, hour } = nowIn(ctx.profile.timezone);

  // Stripe payouts waiting for their bank deposit: matched whenever exactly one deposit fits.
  // Any hour, since it only touches the company's own books and sends nothing.
  const payouts = await matchStripePayoutsNow(ctx);
  if (!payouts.ok) logWarn("job.invoicing_payout_match_failed", { orgId: ctx.org.id });

  if (hour < INVOICING_JOB_FIRST_HOUR) return out;

  const { settings, profiles } = await inOrg(ctx, async (tx) => ({
    settings: await getInvoicingSettings(tx),
    profiles: await dueRecurringProfiles(tx, today),
  }));

  // 1. Recurring invoices due today (or missed on an earlier day).
  for (const profile of profiles) {
    if (Date.now() >= deadline) return out;
    const r = await runRecurringProfile(ctx, profile).catch((error) => {
      logError("job.invoicing_recurring_failed", error, {
        orgId: ctx.org.id,
        profileId: profile.id,
      });
      return { status: "failed" as const, problem: "error" };
    });
    if (r.status === "failed" || r.status === "draft") {
      out.failed++;
      logWarn("job.invoicing_recurring_problem", {
        orgId: ctx.org.id,
        profileId: profile.id,
        status: r.status,
        problem: r.problem,
      });
    }
    if (r.status !== "skipped" && r.status !== "failed") out.recurring++;
  }

  const rule = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.lateFees)
    ? parseLateFeeRule(settings?.lateFee)
    : null;
  const customEmails = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customEmails);
  const days = reminderScheduleFor(settings?.reminders, customEmails);
  const repeatDays = reminderRepeatFor(settings?.reminders, customEmails);
  if (!rule && days.length === 0) return out;

  // Every open document that's due soon or has a schedule, a page at a time, so none is left
  // out however many there are: late fees, then reminders, for each page.
  let cursor: ChaseCursor | null = null;
  do {
    if (Date.now() >= deadline) return out;
    const after: ChaseCursor | null = cursor;
    const page = await inOrg(ctx, (tx) =>
      chaseCandidates(tx, addDaysToDate(today, 7), { after, limit: CHASE_PAGE_SIZE }),
    );
    cursor = nextChaseCursor(page, CHASE_PAGE_SIZE);
    if (rule && !(await chaseLateFees(ctx, rule, page, today, deadline, out))) return out;
    if (
      days.length &&
      !(await chaseReminders(ctx, { days, repeatDays }, page, today, deadline, out))
    ) {
      return out;
    }
  } while (cursor);
  return out;
}

type Tally = Omit<InvoicingJobTally, "companies">;

/**
 * 2. Late fees (Invoicing Pro): a debit note per fee, never a change to the invoice. A schedule's
 * fee counts from its first unpaid milestone and is worked out on what's overdue. False when the
 * time ran out.
 */
async function chaseLateFees(
  ctx: InvoicingContext,
  rule: LateFeeRule,
  page: ChaseCandidate[],
  today: string,
  deadline: number,
  out: Tally,
): Promise<boolean> {
  const overdue = page
    .filter((c) => c.kind !== "debit_note")
    .map((c) => ({
      c,
      basis: lateFeeBasis({
        dueDate: c.dueDate,
        schedule: readSchedule(c.schedule),
        total: String(c.total),
        amountPaid: String(c.amountPaid),
        today,
      }),
    }))
    .filter(({ basis }) => basis.dueDate && basis.dueDate < today);
  if (!overdue.length) return true;
  const applied = await inOrg(ctx, (tx) =>
    lateFeesApplied(
      tx,
      overdue.map(({ c }) => c.id),
    ),
  );
  for (const { c, basis } of overdue) {
    if (Date.now() >= deadline) return false;
    const due = lateFeeDue({
      rule,
      dueDate: basis.dueDate,
      today,
      balance: basis.balance,
      currency: c.currency,
      applied: applied.get(c.id) ?? { count: 0, lastOn: null },
    });
    if (!due) continue;
    const r = await addLateFee(ctx, c.id, { ...due, rule }).catch((error) => {
      logError("job.invoicing_late_fee_failed", error, { orgId: ctx.org.id, documentId: c.id });
      return { ok: false as const, message: "error" };
    });
    if (r.ok && r.id) out.lateFees++;
    else if (!r.ok) out.failed++;
  }
  return true;
}

/** 3. Reminders, once a day at most per document. False when the time ran out. */
async function chaseReminders(
  ctx: InvoicingContext,
  { days, repeatDays }: { days: number[]; repeatDays: number | null },
  page: ChaseCandidate[],
  today: string,
  deadline: number,
  out: Tally,
): Promise<boolean> {
  for (const c of page) {
    if (Date.now() >= deadline) return false;
    if (!c.contactEmail || !c.shareToken) continue;
    // With a payment schedule (Invoicing Pro), reminders count from the next unpaid milestone.
    const step = invoiceReminderDue({
      dueDate: reminderDueDate(c.dueDate, readSchedule(c.schedule), String(c.amountPaid)),
      today,
      days,
      lastRemindedOn: c.lastRemindedAt
        ? formatOrderDay(c.lastRemindedAt, ctx.profile.timezone)
        : null,
      issueDate: c.issueDate,
      repeatDays,
    });
    if (!step) continue;
    const claimed = await inOrg(ctx, (tx) =>
      claimReminder(tx, { documentId: c.id, expected: c.lastRemindedAt }),
    );
    if (!claimed) continue;
    const r = await sendReminder(ctx, c.id, step).catch((error) => {
      logError("job.invoicing_reminder_failed", error, { orgId: ctx.org.id, documentId: c.id });
      return { ok: false as const, message: "error" };
    });
    if (r.ok) out.reminders++;
    else out.failed++;
  }
  return true;
}
