import type { InvoiceDocumentKind, StatementDocument, StatementPayment } from "@bookalyze/core";
import { documentKindInfo, INVOICE_DOCUMENT_KINDS } from "@bookalyze/core";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";
import type { Transaction } from "./client";
import { InvoicingError, type RecurringProfileRow } from "./invoicing";
import { contacts } from "./schema/accounting";
import {
  documentEvents,
  documentPayments,
  documents,
  invoiceLateFees,
  recurringProfiles,
} from "./schema/invoicing";

/**
 * Sending and getting paid on time (docs/INVOICING.md §2, PR 4): the hosted page's view and
 * answer, reminders, late fees, recurring schedules and statements. Run inside `withOrg()`.
 */

const OPEN = ["issued", "sent", "viewed", "partly_paid"] as const;
const PAYABLE_KINDS = INVOICE_DOCUMENT_KINDS.filter((k) => documentKindInfo(k).payable);

// ---------------------------------------------------------------------------------------------
// Sent and viewed

/** Marks a document emailed: sent (from issued), the time, and the event. */
export async function markDocumentEmailed(
  tx: Transaction,
  input: {
    orgId: string;
    userId: string | null;
    documentId: string;
    data: Record<string, unknown>;
  },
): Promise<void> {
  await tx
    .update(documents)
    .set({
      sentAt: sql`coalesce(${documents.sentAt}, now())`,
      status: sql`case when ${documents.status} = 'issued' then 'sent' else ${documents.status} end`,
      ...(input.userId ? { updatedBy: input.userId } : {}),
    })
    .where(eq(documents.id, input.documentId));
  await tx.insert(documentEvents).values({
    organizationId: input.orgId,
    documentId: input.documentId,
    type: "emailed",
    userId: input.userId,
    data: input.data,
  });
}

/** How long a repeat visit waits before it's recorded again on the timeline. */
export const VIEW_EVENT_GAP_MS = 12 * 60 * 60 * 1000;

/**
 * The customer opened the hosted page: the first view sets `viewed_at` and moves an issued or
 * sent document to viewed; repeat visits add to the timeline at most every 12 hours. Returns
 * whether anything was recorded.
 */
export async function recordDocumentViewed(
  tx: Transaction,
  input: { orgId: string; documentId: string; now?: Date },
): Promise<boolean> {
  const now = input.now ?? new Date();
  const [last] = await tx
    .select({ at: documentEvents.at })
    .from(documentEvents)
    .where(and(eq(documentEvents.documentId, input.documentId), eq(documentEvents.type, "viewed")))
    .orderBy(desc(documentEvents.at))
    .limit(1);
  if (last && now.getTime() - last.at.getTime() < VIEW_EVENT_GAP_MS) return false;
  await tx
    .update(documents)
    .set({
      viewedAt: sql`coalesce(${documents.viewedAt}, ${now.toISOString()}::timestamptz)`,
      status: sql`case when ${documents.status} in ('issued', 'sent') then 'viewed' else ${documents.status} end`,
    })
    .where(eq(documents.id, input.documentId));
  await tx.insert(documentEvents).values({
    organizationId: input.orgId,
    documentId: input.documentId,
    type: "viewed",
    data: { first: !last },
    at: now,
  });
  return true;
}

/**
 * The customer accepted or declined a quote on its page. Only an open quote can be answered, and
 * only once; the name they typed and their comment go on the timeline.
 */
export async function answerQuoteFromLink(
  tx: Transaction,
  input: {
    orgId: string;
    documentId: string;
    answer: "accepted" | "declined";
    name: string;
    comment: string | null;
    today: string;
  },
): Promise<void> {
  const [row] = await tx
    .update(documents)
    .set({ status: input.answer })
    .where(
      and(
        eq(documents.id, input.documentId),
        eq(documents.kind, "quote"),
        inArray(documents.status, ["issued", "sent", "viewed"]),
        or(isNull(documents.expiryDate), gte(documents.expiryDate, input.today)),
      ),
    )
    .returning({ id: documents.id });
  if (!row) throw new InvoicingError("This quote can't be answered any more.");
  await tx.insert(documentEvents).values({
    organizationId: input.orgId,
    documentId: input.documentId,
    type: input.answer,
    data: { name: input.name, comment: input.comment, via: "link" },
  });
}

// ---------------------------------------------------------------------------------------------
// Reminders and late fees

export type ChaseCandidate = {
  id: string;
  kind: string;
  numberText: string | null;
  status: string;
  currency: string;
  issueDate: string;
  dueDate: string | null;
  total: string;
  amountPaid: string;
  shareToken: string | null;
  lastRemindedAt: Date | null;
  contactId: string | null;
  contactName: string | null;
  contactEmail: string | null;
  /** `data.schedule` (Invoicing Pro): reminders count from the next unpaid milestone. */
  schedule: unknown;
  /** What the list is sorted by: the due date, or the issue date when there's none. */
  sortOn: string;
};

/** Where the next page of chase candidates starts: after this sort day and id. */
export type ChaseCursor = { on: string; id: string };

/** How many candidates one page holds. */
export const CHASE_PAGE_SIZE = 500;

/**
 * Open payable documents due on or before `dueBy`, and any with a payment schedule (reminders and
 * late fees look at these; the job works out each one's next milestone). One page at a time, by
 * due date (a schedule with no due date sorts by its issue date, since no milestone is earlier),
 * then id: pass the last row's `cursor` back for the next page, so every document is reached
 * however many there are.
 */
export async function chaseCandidates(
  tx: Transaction,
  dueBy: string,
  options: { after?: ChaseCursor | null; limit?: number } = {},
): Promise<ChaseCandidate[]> {
  const sortOn = sql<string>`coalesce(${documents.dueDate}, ${documents.issueDate})`;
  const after = options.after;
  return tx
    .select({
      id: documents.id,
      kind: documents.kind,
      numberText: documents.numberText,
      status: documents.status,
      currency: documents.currency,
      issueDate: documents.issueDate,
      dueDate: documents.dueDate,
      total: documents.total,
      amountPaid: documents.amountPaid,
      shareToken: documents.shareToken,
      lastRemindedAt: documents.lastRemindedAt,
      contactId: documents.contactId,
      contactName: contacts.name,
      contactEmail: contacts.email,
      schedule: sql<unknown>`${documents.data} -> 'schedule'`,
      sortOn: sql<string>`${sortOn}::text`,
    })
    .from(documents)
    .leftJoin(contacts, eq(contacts.id, documents.contactId))
    .where(
      and(
        inArray(documents.kind, PAYABLE_KINDS),
        inArray(documents.status, OPEN),
        or(
          and(isNotNull(documents.dueDate), lte(documents.dueDate, dueBy)),
          sql`jsonb_typeof(${documents.data} -> 'schedule') = 'array'`,
        ),
        after
          ? sql`(${sortOn}, ${documents.id}) > (${after.on}::date, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(sortOn, asc(documents.id))
    .limit(options.limit ?? CHASE_PAGE_SIZE);
}

/** The cursor after a page's last candidate, or null when the page was the last. */
export function nextChaseCursor(
  page: readonly (ChaseCandidate & { sortOn?: string })[],
  limit = CHASE_PAGE_SIZE,
): ChaseCursor | null {
  const last = page.at(-1);
  if (!last || page.length < limit) return null;
  return { on: last.sortOn ?? last.dueDate ?? last.issueDate, id: last.id };
}

/**
 * Claims a reminder for a document: sets `last_reminded_at` only if it is still what the caller
 * read (`expected`), so two runs of the job can't both send it. False when another run got there.
 */
export async function claimReminder(
  tx: Transaction,
  input: { documentId: string; expected: Date | null; now?: Date },
): Promise<boolean> {
  const rows = await tx
    .update(documents)
    .set({ lastRemindedAt: input.now ?? new Date() })
    .where(
      and(
        eq(documents.id, input.documentId),
        inArray(documents.status, OPEN),
        input.expected === null
          ? isNull(documents.lastRemindedAt)
          : sql`date_trunc('milliseconds', ${documents.lastRemindedAt}) = ${input.expected.toISOString()}::timestamptz`,
      ),
    )
    .returning({ id: documents.id });
  return rows.length > 0;
}

/**
 * Records a reminder sent by hand: `last_reminded_at` becomes now, so the daily job doesn't send
 * another the same day (and doesn't repeat a step that has already passed).
 */
export async function markReminded(
  tx: Transaction,
  input: { documentId: string; now?: Date },
): Promise<void> {
  await tx
    .update(documents)
    .set({ lastRemindedAt: input.now ?? new Date() })
    .where(eq(documents.id, input.documentId));
}

/**
 * Late fees already added (or being added right now) to each invoice: how many, and the day of
 * the last. Counts claims (`invoice_late_fees`) and, for fees from before claims, the invoice's
 * late_fee events; whichever says more.
 */
export async function lateFeesApplied(
  tx: Transaction,
  documentIds: string[],
): Promise<Map<string, { count: number; lastOn: string | null }>> {
  if (documentIds.length === 0) return new Map();
  const events = await tx
    .select({
      documentId: documentEvents.documentId,
      count: sql<number>`count(*)::int`,
      lastOn: sql<string | null>`max(${documentEvents.data} ->> 'on')`,
    })
    .from(documentEvents)
    .where(
      and(inArray(documentEvents.documentId, documentIds), eq(documentEvents.type, "late_fee")),
    )
    .groupBy(documentEvents.documentId);
  const claims = await tx
    .select({
      documentId: invoiceLateFees.invoiceId,
      count: sql<number>`max(${invoiceLateFees.feeNumber})::int`,
      lastOn: sql<string | null>`max(${invoiceLateFees.feeOn})::text`,
    })
    .from(invoiceLateFees)
    .where(inArray(invoiceLateFees.invoiceId, documentIds))
    .groupBy(invoiceLateFees.invoiceId);
  const out = new Map<string, { count: number; lastOn: string | null }>();
  for (const r of [...events, ...claims]) {
    const had = out.get(r.documentId);
    const count = Number(r.count);
    const lastOn = !had?.lastOn
      ? r.lastOn
      : r.lastOn && r.lastOn > had.lastOn
        ? r.lastOn
        : had.lastOn;
    out.set(r.documentId, { count: Math.max(count, had?.count ?? 0), lastOn });
  }
  return out;
}

/**
 * Claims late fee number `feeNumber` on an invoice before its debit note is made: true when this
 * run got it, false when another run has it (or it's done). Run in its own transaction, so an
 * overlapping run sees it at once. A claim is only freed by `releaseLateFee` when making the fee
 * fails; one left by a run that died stays claimed, so a fee is skipped rather than ever charged
 * twice.
 */
export async function claimLateFee(
  tx: Transaction,
  input: { orgId: string; invoiceId: string; feeNumber: number; feeOn: string },
): Promise<boolean> {
  const rows = await tx
    .insert(invoiceLateFees)
    .values({
      organizationId: input.orgId,
      invoiceId: input.invoiceId,
      feeNumber: input.feeNumber,
      feeOn: input.feeOn,
    })
    .onConflictDoNothing()
    .returning({ id: invoiceLateFees.id });
  return rows.length > 0;
}

/** The claimed fee's debit note was issued: the claim is done for good. */
export async function completeLateFee(
  tx: Transaction,
  input: { invoiceId: string; feeNumber: number; debitNoteId: string },
): Promise<void> {
  await tx
    .update(invoiceLateFees)
    .set({ debitNoteId: input.debitNoteId })
    .where(
      and(
        eq(invoiceLateFees.invoiceId, input.invoiceId),
        eq(invoiceLateFees.feeNumber, input.feeNumber),
      ),
    );
}

/** Making the fee failed: frees the claim so a later run can try again. */
export async function releaseLateFee(
  tx: Transaction,
  input: { invoiceId: string; feeNumber: number },
): Promise<void> {
  await tx
    .delete(invoiceLateFees)
    .where(
      and(
        eq(invoiceLateFees.invoiceId, input.invoiceId),
        eq(invoiceLateFees.feeNumber, input.feeNumber),
        isNull(invoiceLateFees.debitNoteId),
      ),
    );
}

// ---------------------------------------------------------------------------------------------
// Recurring

export type RecurringWrite = {
  name: string;
  contactId: string;
  blueprint: Record<string, unknown>;
  frequency: string;
  every: number;
  startsOn: string;
  nextOn: string | null;
  endsOn: string | null;
  remaining: number | null;
  autoSend: boolean;
  /** `invoice` (the customer pays each one, the default) or `subscription`. */
  collection?: "invoice" | "subscription";
  cancelPolicy?: "anytime" | "end_of_term";
  /** Null for `invoice` schedules. */
  subscriptionStatus?: "pending" | "active" | "cancelled" | null;
};

export async function getRecurringProfile(
  tx: Transaction,
  id: string,
): Promise<RecurringProfileRow | null> {
  const [row] = await tx.select().from(recurringProfiles).where(eq(recurringProfiles.id, id));
  return row ?? null;
}

export async function saveRecurringProfile(
  tx: Transaction,
  input: { orgId: string; userId: string | null; id: string | null; profile: RecurringWrite },
): Promise<RecurringProfileRow> {
  const status = input.profile.nextOn ? "active" : "ended";
  if (input.id) {
    const current = await getRecurringProfile(tx, input.id);
    if (!current) throw new InvoicingError("That schedule wasn't found.");
    const [row] = await tx
      .update(recurringProfiles)
      .set({
        ...input.profile,
        // A paused schedule stays paused when edited.
        status: current.status === "paused" && status === "active" ? "paused" : status,
      })
      .where(eq(recurringProfiles.id, input.id))
      .returning();
    if (!row) throw new InvoicingError("That schedule wasn't found.");
    return row;
  }
  const [row] = await tx
    .insert(recurringProfiles)
    .values({
      ...input.profile,
      organizationId: input.orgId,
      createdBy: input.userId,
      status,
    })
    .returning();
  if (!row) throw new InvoicingError("The schedule wasn't saved.");
  return row;
}

export async function setRecurringStatus(
  tx: Transaction,
  id: string,
  patch: { status: "active" | "paused" | "ended"; nextOn?: string | null },
): Promise<RecurringProfileRow> {
  const [row] = await tx
    .update(recurringProfiles)
    .set(patch)
    .where(eq(recurringProfiles.id, id))
    .returning();
  if (!row) throw new InvoicingError("That schedule wasn't found.");
  return row;
}

export async function deleteRecurringProfile(tx: Transaction, id: string): Promise<void> {
  // Invoices it made keep a link to it, so a schedule that has run is ended instead.
  const [used] = await tx
    .select({ id: documents.id })
    .from(documents)
    .where(eq(documents.recurringProfileId, id))
    .limit(1);
  if (used) {
    await tx
      .update(recurringProfiles)
      .set({ status: "ended", nextOn: null })
      .where(eq(recurringProfiles.id, id));
    return;
  }
  await tx.delete(recurringProfiles).where(eq(recurringProfiles.id, id));
}

/**
 * The customer subscribed (or paid a later invoice with a new card): keeps the card for the
 * schedule's next invoices. A cancelled subscription never takes a card again; only subscription
 * schedules take one. Null when there's no such schedule. `firstTime`: they just subscribed.
 */
export async function saveSubscriptionCard(
  tx: Transaction,
  input: {
    id: string;
    stripeCustomerId: string;
    stripePaymentMethodId: string;
    cardLabel: string | null;
    consent: { text: string; at: string; documentId: string | null } | null;
  },
): Promise<{ row: RecurringProfileRow; firstTime: boolean } | null> {
  // Locked first, so a payment's two Stripe events can't both count as the first subscribe.
  const [before] = await tx
    .select({ subscribedAt: recurringProfiles.subscribedAt })
    .from(recurringProfiles)
    .where(eq(recurringProfiles.id, input.id))
    .for("update");
  if (!before) return null;
  const [row] = await tx
    .update(recurringProfiles)
    .set({
      stripeCustomerId: input.stripeCustomerId,
      stripePaymentMethodId: input.stripePaymentMethodId,
      cardLabel: input.cardLabel,
      subscriptionStatus: "active",
      subscribedAt: sql`coalesce(${recurringProfiles.subscribedAt}, now())`,
      ...(input.consent ? { consent: input.consent } : {}),
    })
    .where(
      and(
        eq(recurringProfiles.id, input.id),
        eq(recurringProfiles.collection, "subscription"),
        or(
          isNull(recurringProfiles.subscriptionStatus),
          ne(recurringProfiles.subscriptionStatus, "cancelled"),
        ),
      ),
    )
    .returning();
  return row ? { row, firstTime: before.subscribedAt === null } : null;
}

/**
 * Makes an invoice that already exists the first one of a schedule (a subscription started from
 * it): its page then asks the customer to subscribe. Only an invoice in no schedule yet; false
 * otherwise.
 */
export async function linkDocumentToRecurring(
  tx: Transaction,
  input: {
    documentId: string;
    profileId: string;
    /** A subscription's period, printed with the price ("/ year"); the stored PDF is reprinted. */
    subscription?: { frequency: string; every: number } | null;
  },
): Promise<boolean> {
  const rows = await tx
    .update(documents)
    .set({
      recurringProfileId: input.profileId,
      ...(input.subscription
        ? {
            data: sql`coalesce(${documents.data}, '{}'::jsonb) || ${JSON.stringify({ subscription: input.subscription })}::jsonb`,
            storageKey: null,
            fileName: null,
          }
        : {}),
    })
    .where(and(eq(documents.id, input.documentId), isNull(documents.recurringProfileId)))
    .returning({ id: documents.id });
  return rows.length === 1;
}

/**
 * Ends a subscription for good: no more invoices, no more payments. The saved card is forgotten
 * here (it stays on the company's Stripe account). Null when it wasn't a running subscription.
 */
export async function cancelSubscription(
  tx: Transaction,
  input: { id: string; by: "customer" | "company" },
): Promise<RecurringProfileRow | null> {
  const [row] = await tx
    .update(recurringProfiles)
    .set({
      status: "ended",
      nextOn: null,
      subscriptionStatus: "cancelled",
      stripePaymentMethodId: null,
      cancelledAt: new Date(),
      cancelledBy: input.by,
    })
    .where(
      and(
        eq(recurringProfiles.id, input.id),
        eq(recurringProfiles.collection, "subscription"),
        ne(recurringProfiles.status, "ended"),
      ),
    )
    .returning();
  return row ?? null;
}

/**
 * Claims a run: moves the schedule on (next date, count left, or ended) only if it is still due on
 * `ranOn`, so two runs of the job can never make the same invoice. False when it was taken.
 */
export async function claimRecurringRun(
  tx: Transaction,
  input: {
    id: string;
    ranOn: string;
    nextOn: string | null;
    remaining: number | null;
    ended: boolean;
  },
): Promise<boolean> {
  const rows = await tx
    .update(recurringProfiles)
    .set({
      nextOn: input.nextOn,
      remaining: input.remaining,
      status: input.ended ? "ended" : "active",
      lastRunAt: new Date(),
    })
    .where(
      and(
        eq(recurringProfiles.id, input.id),
        eq(recurringProfiles.status, "active"),
        eq(recurringProfiles.nextOn, input.ranOn),
      ),
    )
    .returning({ id: recurringProfiles.id });
  return rows.length > 0;
}

/** Puts a claimed run back when its invoice couldn't be made, so the next run tries again. */
export async function releaseRecurringRun(
  tx: Transaction,
  input: { id: string; ranOn: string; remaining: number | null; claimedNextOn: string | null },
): Promise<void> {
  await tx
    .update(recurringProfiles)
    .set({ nextOn: input.ranOn, remaining: input.remaining, status: "active" })
    .where(
      and(
        eq(recurringProfiles.id, input.id),
        input.claimedNextOn === null
          ? isNull(recurringProfiles.nextOn)
          : eq(recurringProfiles.nextOn, input.claimedNextOn),
      ),
    );
}

/** How many invoices each schedule has made. */
export async function recurringRunCounts(tx: Transaction): Promise<Map<string, number>> {
  const rows = await tx
    .select({ id: documents.recurringProfileId, n: sql<number>`count(*)::int` })
    .from(documents)
    .where(isNotNull(documents.recurringProfileId))
    .groupBy(documents.recurringProfileId);
  return new Map(
    rows.filter((r): r is { id: string; n: number } => Boolean(r.id)).map((r) => [r.id, r.n]),
  );
}

/** The last invoice each schedule made: its id, number, total and currency. */
export async function recurringLastInvoices(
  tx: Transaction,
): Promise<
  Map<string, { id: string; numberText: string | null; total: string; currency: string }>
> {
  const rows = await tx
    .selectDistinctOn([documents.recurringProfileId], {
      profileId: documents.recurringProfileId,
      id: documents.id,
      numberText: documents.numberText,
      total: documents.total,
      currency: documents.currency,
    })
    .from(documents)
    .where(isNotNull(documents.recurringProfileId))
    .orderBy(documents.recurringProfileId, desc(documents.createdAt));
  const out = new Map<
    string,
    { id: string; numberText: string | null; total: string; currency: string }
  >();
  for (const r of rows) {
    if (!r.profileId) continue;
    out.set(r.profileId, {
      id: r.id,
      numberText: r.numberText,
      total: String(r.total),
      currency: r.currency,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Statements

/** A customer's issued documents and payments in one currency, up to `to`, for a statement. */
export async function statementEntries(
  tx: Transaction,
  input: { contactId: string; currency: string; to: string },
): Promise<{ documents: StatementDocument[]; payments: StatementPayment[] }> {
  const docs = await tx
    .select({
      id: documents.id,
      kind: documents.kind,
      numberText: documents.numberText,
      status: documents.status,
      issueDate: documents.issueDate,
      dueDate: documents.dueDate,
      total: documents.total,
      amountPaid: documents.amountPaid,
    })
    .from(documents)
    .where(
      and(
        eq(documents.contactId, input.contactId),
        eq(documents.currency, input.currency),
        sql`${documents.status} not in ('draft', 'void')`,
        lte(documents.issueDate, input.to),
      ),
    )
    .orderBy(asc(documents.issueDate));
  const ids = docs.map((d) => d.id);
  const pays = ids.length
    ? await tx
        .select({
          documentId: documentPayments.documentId,
          paidOn: documentPayments.paidOn,
          amount: documentPayments.amount,
          method: documentPayments.method,
          reference: documentPayments.reference,
          creditDocumentId: documentPayments.creditDocumentId,
        })
        .from(documentPayments)
        .where(
          and(
            inArray(documentPayments.documentId, ids),
            isNull(documentPayments.voidedAt),
            lte(documentPayments.paidOn, input.to),
          ),
        )
    : [];
  const numbers = new Map(docs.map((d) => [d.id, d.numberText]));
  return {
    documents: docs.map((d) => ({
      ...d,
      kind: d.kind as InvoiceDocumentKind,
      status: d.status as StatementDocument["status"],
      total: String(d.total),
      amountPaid: String(d.amountPaid),
    })),
    payments: pays.map((p) => ({
      ...p,
      amount: String(p.amount),
      documentNumber: numbers.get(p.documentId) ?? null,
    })),
  };
}

/** The currencies a customer has been billed in, most used first. */
export async function customerCurrencies(tx: Transaction, contactId: string): Promise<string[]> {
  const rows = await tx
    .select({ currency: documents.currency, n: sql<number>`count(*)::int` })
    .from(documents)
    .where(
      and(eq(documents.contactId, contactId), sql`${documents.status} not in ('draft', 'void')`),
    )
    .groupBy(documents.currency)
    .orderBy(desc(sql`count(*)`));
  return rows.map((r) => r.currency);
}
