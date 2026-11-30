import {
  addDaysToDate,
  type ConnectAccountSnapshot,
  type ConnectStatus,
  convertUnits,
  formatDecimal,
  type LedgerAccount,
  minorUnits,
  parseDecimal,
  prepareJournalEntry,
  refundStillToRecord,
  settlementDepositWindow,
} from "@bookalyze/core";
import { and, desc, eq, gte, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import type { Database, Transaction } from "./client";
import { ensureSystemAccount } from "./cogs";
import { fxRateOn } from "./fx";
import { addDocumentEvent, InvoicingError } from "./invoicing";
import { recordDocumentPayment, refreshDocumentPaid } from "./invoicing-books";
import { formatEntryNumber, LedgerError, postJournalEntry } from "./ledger";
import { accounts, journalEntries } from "./schema/accounting";
import { documentEvents, documentPayments, documents, invoicingSettings } from "./schema/invoicing";
import { stripeConnectEvents, stripePayouts } from "./schema/stripe-connect";
import {
  type DepositCandidate,
  depositCandidates,
  moveDepositToClearing,
  restoreDeposit,
} from "./settlements";

/**
 * Pay now through Stripe Connect (docs/INVOICING.md §8, PR 7), in the books. Run inside
 * `withOrg()`, except `invoicingOrgForStripeAccount` (the webhook's way in).
 *
 * - A payment is a `document_payments` row into the **Stripe clearing** account (system key
 *   `stripe_clearing`, made on first use): Dr Stripe clearing, Cr Accounts receivable, through the
 *   same `recordDocumentPayment` as a payment typed in. Its PaymentIntent id is unique, so a
 *   resent event never records it twice.
 * - Stripe's fee (its processing fee plus the Bookalyze platform fee, both on the company's own
 *   account for a direct charge) is posted once the charge's balance transaction is known:
 *   Dr Stripe fees (`stripe_fees`, adopting the chart's "Payment processing fees"), Cr clearing.
 * - A refund is a negative payment linked to the one it refunds, dated the day of the refund:
 *   Dr Accounts receivable, Cr clearing at the original payment's rate. The invoice reopens for
 *   what was refunded. Fees aren't returned by Stripe on a refund, so they stay.
 * - A payout is saved and matched to its bank deposit with the shared deposit matcher: the
 *   deposit's category moves to the clearing account (Dr bank, Cr clearing).
 */

type Ctx = { orgId: string; userId: string | null; baseCurrency: string };

// ---------------------------------------------------------------------------------------------
// Outside any tenant

/** The company a connected Stripe account belongs to, or null. Via a security-definer function. */
export async function invoicingOrgForStripeAccount(
  db: Database,
  accountId: string,
): Promise<string | null> {
  if (!/^acct_[A-Za-z0-9]+$/.test(accountId)) return null;
  const result = await db.execute<{ org: string | null }>(
    sql`select invoicing_org_for_stripe_account(${accountId}) as org`,
  );
  return result.rows[0]?.org ?? null;
}

// ---------------------------------------------------------------------------------------------
// Events, once each

/**
 * Claims a webhook event for this company: true the first time, false when it was handled
 * already. In the same transaction as the work, so a failure frees it for Stripe's retry.
 */
export async function claimConnectEvent(
  tx: Transaction,
  input: { orgId: string; eventId: string; type: string; result?: string },
): Promise<boolean> {
  const rows = await tx
    .insert(stripeConnectEvents)
    .values({
      organizationId: input.orgId,
      eventId: input.eventId,
      type: input.type.slice(0, 80),
      result: input.result ?? "applied",
    })
    .onConflictDoNothing()
    .returning({ id: stripeConnectEvents.id });
  return rows.length > 0;
}

export async function setConnectEventResult(tx: Transaction, eventId: string, result: string) {
  await tx
    .update(stripeConnectEvents)
    .set({ result: result.slice(0, 80) })
    .where(eq(stripeConnectEvents.eventId, eventId));
}

// ---------------------------------------------------------------------------------------------
// The connection

/** Saves the company's connected account (after Stripe's consent page). */
export async function connectStripeAccount(
  tx: Transaction,
  input: {
    orgId: string;
    userId: string | null;
    accountId: string;
    snapshot: ConnectAccountSnapshot | null;
    status: ConnectStatus;
  },
) {
  const values = {
    stripeAccountId: input.accountId,
    stripeAccountStatus: input.status,
    stripeAccount: input.snapshot,
    stripeConnectedAt: new Date(),
    stripeConnectedBy: input.userId,
    updatedBy: input.userId,
  };
  await tx
    .insert(invoicingSettings)
    .values({ organizationId: input.orgId, ...values })
    .onConflictDoUpdate({ target: invoicingSettings.organizationId, set: values });
}

/** What Stripe now says about the account (account.updated, or Refresh). */
export async function updateStripeAccountSnapshot(
  tx: Transaction,
  input: { accountId: string; snapshot: ConnectAccountSnapshot; status: ConnectStatus },
): Promise<boolean> {
  const rows = await tx
    .update(invoicingSettings)
    .set({ stripeAccountStatus: input.status, stripeAccount: input.snapshot })
    .where(eq(invoicingSettings.stripeAccountId, input.accountId))
    .returning({ id: invoicingSettings.organizationId });
  return rows.length > 0;
}

/** Forgets the connected account: disconnected here, or the company removed us in Stripe. */
export async function disconnectStripeAccount(
  tx: Transaction,
  input: { accountId: string; userId: string | null },
): Promise<boolean> {
  const rows = await tx
    .update(invoicingSettings)
    .set({
      stripeAccountId: null,
      stripeAccountStatus: null,
      stripeAccount: null,
      stripeConnectedAt: null,
      stripeConnectedBy: null,
      updatedBy: input.userId,
    })
    .where(eq(invoicingSettings.stripeAccountId, input.accountId))
    .returning({ id: invoicingSettings.organizationId });
  return rows.length > 0;
}

// ---------------------------------------------------------------------------------------------
// Payments

export type StripePaymentRow = typeof documentPayments.$inferSelect;

export async function paymentByIntent(
  tx: Transaction,
  paymentIntentId: string,
): Promise<StripePaymentRow | null> {
  const [row] = await tx
    .select()
    .from(documentPayments)
    .where(eq(documentPayments.stripePaymentIntentId, paymentIntentId));
  return row ?? null;
}

/**
 * Serialises everything about one PaymentIntent until the transaction ends: Checkout's event and
 * the PaymentIntent's own often arrive together, and the second must see the first's payment
 * rather than find the invoice paid and call the money unapplied.
 */
export async function lockPaymentIntent(tx: Transaction, paymentIntentId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`stripe_pi:${paymentIntentId}`}))`);
}

/**
 * Whether a document already has a Stripe notice of this type for this PaymentIntent (a payment
 * that couldn't be recorded, or its fee), so the other event for the same payment doesn't note it
 * and email the company twice.
 */
export async function hasStripeNotice(
  tx: Transaction,
  input: { documentId: string; type: string; paymentIntentId: string },
): Promise<boolean> {
  const rows = await tx
    .select({ id: documentEvents.id })
    .from(documentEvents)
    .where(
      and(
        eq(documentEvents.documentId, input.documentId),
        eq(documentEvents.type, input.type),
        sql`${documentEvents.data} ->> 'paymentIntentId' = ${input.paymentIntentId}`,
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export type StripePaymentInput = Ctx & {
  documentId: string;
  /** In the document's currency. */
  amount: string;
  paidOn: string;
  /** Main-currency units per one document unit that day; null uses the document's rate. */
  fxRate: string | null;
  paymentIntentId: string;
  chargeId: string | null;
  checkoutSessionId: string | null;
};

/**
 * Records a Pay now payment into Stripe clearing, once per PaymentIntent. `duplicate` when it was
 * recorded already (the event came twice, or both the Checkout and PaymentIntent events came).
 * Throws InvoicingError when the document can't take it (paid meanwhile, void, more than owed).
 */
export async function recordStripePayment(tx: Transaction, input: StripePaymentInput) {
  await lockPaymentIntent(tx, input.paymentIntentId);
  const existing = await paymentByIntent(tx, input.paymentIntentId);
  if (existing) {
    const patch = {
      ...(input.chargeId && !existing.stripeChargeId ? { stripeChargeId: input.chargeId } : {}),
      ...(input.checkoutSessionId && !existing.stripeCheckoutSessionId
        ? { stripeCheckoutSessionId: input.checkoutSessionId }
        : {}),
    };
    if (Object.keys(patch).length) {
      await tx.update(documentPayments).set(patch).where(eq(documentPayments.id, existing.id));
    }
    return { duplicate: true as const, payment: { ...existing, ...patch } };
  }
  const clearing = await ensureSystemAccount(tx, input.orgId, "stripe_clearing");
  const recorded = await recordDocumentPayment(tx, {
    orgId: input.orgId,
    userId: input.userId,
    baseCurrency: input.baseCurrency,
    documentId: input.documentId,
    amount: input.amount,
    paidOn: input.paidOn,
    method: "stripe",
    accountId: clearing,
    fxRate: input.fxRate,
    reference: input.paymentIntentId,
    notes: "Paid online with Pay now (Stripe).",
  });
  const [payment] = await tx
    .update(documentPayments)
    .set({
      stripePaymentIntentId: input.paymentIntentId,
      stripeChargeId: input.chargeId,
      stripeCheckoutSessionId: input.checkoutSessionId,
    })
    .where(eq(documentPayments.id, recorded.payment.id))
    .returning();
  return { duplicate: false as const, ...recorded, payment: payment ?? recorded.payment };
}

async function ledgerAccounts(tx: Transaction, ids: string[]) {
  const rows = await tx
    .select({
      id: accounts.id,
      name: accounts.name,
      currency: accounts.currency,
      isArchived: accounts.isArchived,
    })
    .from(accounts)
    .where(inArray(accounts.id, ids));
  return new Map<string, LedgerAccount>(rows.map((a) => [a.id, a]));
}

/** Posts Dr `debit`, Cr `credit` for `amount` in `currency` at `fxRate` (an invoice_payment). */
async function postPair(
  tx: Transaction,
  input: Ctx & {
    date: string;
    currency: string;
    fxRate: string;
    amount: string;
    debit: string;
    credit: string;
    memo: string;
    reference: string | null;
    documentId: string;
    contactId: string | null;
  },
) {
  const prepared = prepareJournalEntry(
    {
      currency: input.currency,
      baseCurrency: input.baseCurrency,
      fxRate: input.currency === input.baseCurrency ? undefined : input.fxRate,
      lines: [
        { accountId: input.debit, description: input.memo, debit: input.amount },
        { accountId: input.credit, description: input.memo, credit: input.amount },
      ],
    },
    await ledgerAccounts(tx, [input.debit, input.credit]),
  );
  if (!prepared.ok) {
    throw new InvoicingError(
      prepared.errors.form ?? Object.values(prepared.errors.lines ?? {})[0] ?? "It didn't post.",
    );
  }
  return postJournalEntry(tx, {
    orgId: input.orgId,
    userId: input.userId,
    date: input.date,
    reference: input.reference,
    memo: input.memo,
    source: "invoice_payment",
    sourceId: input.documentId,
    contactId: input.contactId,
    entry: prepared.entry,
  });
}

/** A decimal trimmed to the currency's minor units, for postings ("1.2300" USD → "1.23"). */
function trimTo(amount: string, currency: string): string {
  const d = minorUnits(currency);
  const [w, f = ""] = formatDecimal(parseDecimal(amount)).split(".");
  return d === 0 ? (w ?? "0") : `${w}.${f.slice(0, d)}`;
}

/**
 * Posts Stripe's fee on a payment once (Dr Stripe fees, Cr Stripe clearing), dated the payment's
 * day. `fee` is in `feeCurrency` (the charge's balance transaction). Skipped, and left for the
 * company, when the fee's currency is neither the document's nor the main one and there's no
 * rate for it. Returns whether it posted.
 */
export async function postStripeFee(
  tx: Transaction,
  input: Ctx & { paymentId: string; fee: string; feeCurrency: string },
): Promise<"posted" | "already" | "zero" | "no_rate"> {
  const [payment] = await tx
    .select()
    .from(documentPayments)
    .where(eq(documentPayments.id, input.paymentId))
    .for("update");
  if (!payment) throw new InvoicingError("That payment wasn't found.");
  if (payment.feeEntryId) return "already";
  const feeUnits = parseDecimal(input.fee);
  const currency = input.feeCurrency.toUpperCase();
  if (feeUnits <= 0n) {
    await tx
      .update(documentPayments)
      .set({ fee: "0", feeCurrency: currency })
      .where(eq(documentPayments.id, payment.id));
    return "zero";
  }
  const [doc] = await tx
    .select({
      currency: documents.currency,
      numberText: documents.numberText,
      contactId: documents.contactId,
    })
    .from(documents)
    .where(eq(documents.id, payment.documentId));
  if (!doc) throw new InvoicingError("That document wasn't found.");
  let rate: string | null = null;
  if (currency === input.baseCurrency) rate = "1";
  else if (currency === doc.currency) rate = payment.fxRate ?? null;
  else {
    rate =
      (await fxRateOn(tx, { base: input.baseCurrency, quote: currency, date: payment.paidOn }))
        ?.rate ?? null;
  }
  if (!rate) {
    await tx
      .update(documentPayments)
      .set({ fee: input.fee, feeCurrency: currency })
      .where(eq(documentPayments.id, payment.id));
    return "no_rate";
  }
  const [fees, clearing] = await Promise.all([
    ensureSystemAccount(tx, input.orgId, "stripe_fees"),
    ensureSystemAccount(tx, input.orgId, "stripe_clearing"),
  ]);
  const entry = await postPair(tx, {
    ...input,
    date: payment.paidOn,
    currency,
    fxRate: rate,
    amount: trimTo(input.fee, currency),
    debit: fees,
    credit: clearing,
    memo: `Stripe fees on the payment for ${doc.numberText ?? "a document"}`,
    reference: payment.stripePaymentIntentId,
    documentId: payment.documentId,
    contactId: doc.contactId,
  });
  await tx
    .update(documentPayments)
    .set({ fee: input.fee, feeCurrency: currency, feeEntryId: entry.id })
    .where(eq(documentPayments.id, payment.id));
  return "posted";
}

/** Refunds recorded against a payment (negative amounts), not removed. */
async function refundsOf(tx: Transaction, paymentId: string) {
  return tx
    .select({ id: documentPayments.id, amount: documentPayments.amount })
    .from(documentPayments)
    .where(
      and(eq(documentPayments.refundOfPaymentId, paymentId), isNull(documentPayments.voidedAt)),
    );
}

/**
 * Records what's newly refunded on a Stripe payment: `amountRefunded` is the charge's running
 * total (in the document's currency), so a resent or later event only adds the difference.
 * Posts Dr Accounts receivable, Cr Stripe clearing at the payment's rate, on `refundedOn`.
 * Returns the amount recorded now (null when nothing new) and the document's status.
 */
export async function recordStripeRefund(
  tx: Transaction,
  input: Ctx & { paymentIntentId: string; amountRefunded: string; refundedOn: string },
) {
  const payment = await paymentByIntent(tx, input.paymentIntentId);
  if (!payment) return null;
  await tx
    .select({ id: documentPayments.id })
    .from(documentPayments)
    .where(eq(documentPayments.id, payment.id))
    .for("update");
  if (payment.voidedAt) {
    return { documentId: payment.documentId, recorded: null, reason: "payment removed" as const };
  }
  const already = await refundsOf(tx, payment.id);
  const capped =
    parseDecimal(input.amountRefunded) > parseDecimal(payment.amount)
      ? payment.amount
      : input.amountRefunded;
  const left = refundStillToRecord(
    capped,
    already.map((r) => r.amount),
  );
  if (parseDecimal(left) <= 0n) {
    return { documentId: payment.documentId, recorded: null, reason: "nothing new" as const };
  }
  const [doc] = await tx
    .select({
      currency: documents.currency,
      numberText: documents.numberText,
      contactId: documents.contactId,
      issueDate: documents.issueDate,
    })
    .from(documents)
    .where(eq(documents.id, payment.documentId));
  if (!doc) throw new InvoicingError("That document wasn't found.");
  const [receivable, clearing] = await Promise.all([
    ensureSystemAccount(tx, input.orgId, "accounts_receivable"),
    ensureSystemAccount(tx, input.orgId, "stripe_clearing"),
  ]);
  const date = input.refundedOn < payment.paidOn ? payment.paidOn : input.refundedOn;
  const entry = await postPair(tx, {
    ...input,
    date,
    currency: doc.currency,
    fxRate: payment.fxRate ?? "1",
    amount: trimTo(left, doc.currency),
    debit: receivable,
    credit: clearing,
    memo: `Stripe refund for ${doc.numberText ?? "a document"}`,
    reference: input.paymentIntentId,
    documentId: payment.documentId,
    contactId: doc.contactId,
  });
  const [refund] = await tx
    .insert(documentPayments)
    .values({
      organizationId: input.orgId,
      createdBy: input.userId,
      documentId: payment.documentId,
      amount: formatDecimal(-parseDecimal(left)),
      paidOn: date,
      method: "stripe",
      accountId: clearing,
      fxRate: payment.fxRate,
      reference: input.paymentIntentId,
      notes: "Refunded in Stripe.",
      journalEntryId: entry.id,
      stripeChargeId: payment.stripeChargeId,
      refundOfPaymentId: payment.id,
    })
    .returning();
  const { status, paid } = await refreshDocumentPaid(tx, input, payment.documentId);
  await addDocumentEvent(tx, {
    orgId: input.orgId,
    documentId: payment.documentId,
    type: "refunded",
    userId: input.userId,
    data: { amount: left, paidOn: date, method: "stripe" },
  });
  return { documentId: payment.documentId, recorded: left, refund, status, paid };
}

/** Whether a payment has refunds still on it (it can't be removed before they are). */
export async function paymentHasRefunds(tx: Transaction, paymentId: string): Promise<boolean> {
  return (await refundsOf(tx, paymentId)).length > 0;
}

// ---------------------------------------------------------------------------------------------
// Payouts

export type StripePayoutRow = typeof stripePayouts.$inferSelect;

/** Saves a payout as Stripe reports it (new, or its status and amount updated). */
export async function saveStripePayout(
  tx: Transaction,
  input: {
    orgId: string;
    stripeAccountId: string;
    payoutId: string;
    status: "paid" | "failed" | "canceled";
    currency: string;
    amount: string;
    arrivalDate: string;
  },
): Promise<StripePayoutRow> {
  const [row] = await tx
    .insert(stripePayouts)
    .values({
      organizationId: input.orgId,
      stripeAccountId: input.stripeAccountId,
      payoutId: input.payoutId,
      status: input.status,
      currency: input.currency,
      amount: input.amount,
      arrivalDate: input.arrivalDate,
    })
    .onConflictDoUpdate({
      target: [stripePayouts.organizationId, stripePayouts.payoutId],
      set: {
        status: input.status,
        amount: input.amount,
        currency: input.currency,
        arrivalDate: input.arrivalDate,
      },
    })
    .returning();
  if (!row) throw new InvoicingError("The payout wasn't saved.");
  return row;
}

export type StripePayoutListRow = StripePayoutRow & {
  matched: { entryId: string; entryLabel: string; date: string } | null;
};

const depositLive = sql<boolean>`exists (select 1 from journal_entries d
  where d.id = ${stripePayouts.depositEntryId} and d.reversed_by_entry_id is null)`;

/** The latest payouts, newest first, with their matched deposit. */
export async function listStripePayouts(tx: Transaction, limit = 10) {
  const rows = await tx
    .select({
      payout: stripePayouts,
      live: depositLive,
      entryNumber: journalEntries.entryNumber,
      entryDate: journalEntries.date,
    })
    .from(stripePayouts)
    .leftJoin(journalEntries, eq(journalEntries.id, stripePayouts.depositEntryId))
    .orderBy(desc(stripePayouts.arrivalDate), desc(stripePayouts.createdAt))
    .limit(limit);
  return rows.map(
    (r): StripePayoutListRow => ({
      ...r.payout,
      matched:
        r.live && r.payout.depositEntryId && r.entryNumber !== null && r.entryDate
          ? {
              entryId: r.payout.depositEntryId,
              entryLabel: formatEntryNumber(r.entryNumber),
              date: r.entryDate,
            }
          : null,
    }),
  );
}

async function payoutForUpdate(tx: Transaction, id: string) {
  const [row] = await tx.select().from(stripePayouts).where(eq(stripePayouts.id, id)).for("update");
  return row ?? null;
}

async function stripeClearingId(tx: Transaction): Promise<string | null> {
  const [row] = await tx
    .select({ id: accounts.id })
    .from(accounts)
    .where(eq(accounts.systemKey, "stripe_clearing"));
  return row?.id ?? null;
}

/**
 * Bank deposits that could be a payout (the shared `depositCandidates`): its amount, a few days
 * before Stripe's arrival date to ten after, not on the clearing account already.
 */
export async function stripePayoutCandidates(
  tx: Transaction,
  payoutRowId: string,
  onlyEntryId?: string,
): Promise<DepositCandidate[]> {
  const [p] = await tx.select().from(stripePayouts).where(eq(stripePayouts.id, payoutRowId));
  if (p?.status !== "paid" || parseDecimal(String(p.amount)) === 0n) return [];
  const { from, to } = settlementDepositWindow({
    depositDate: p.arrivalDate,
    endDate: p.arrivalDate,
  });
  return depositCandidates(tx, {
    total: String(p.amount),
    currency: p.currency,
    from,
    to,
    anchor: p.arrivalDate,
    clearing: await stripeClearingId(tx),
    notDismissed: sql`true`,
    onlyEntryId,
  });
}

/**
 * Matches a payout to its bank deposit: the deposit keeps its bank line and the rest moves to
 * Stripe clearing (`moveDepositToClearing`), so the payout empties clearing instead of counting
 * as income again.
 */
export async function matchStripePayout(
  tx: Transaction,
  input: Ctx & { payoutRowId: string; entryId: string },
) {
  const p = await payoutForUpdate(tx, input.payoutRowId);
  if (!p) throw new LedgerError("This payout no longer exists.");
  if (p.status !== "paid") throw new LedgerError("Stripe didn't pay this payout out.");
  if (p.depositEntryId) throw new LedgerError("This payout's deposit is matched already.");
  const [candidate] = await stripePayoutCandidates(tx, p.id, input.entryId);
  if (!candidate) {
    throw new LedgerError(
      "This deposit can't be matched to the payout (it changed, or doesn't fit). Refresh to see the latest.",
    );
  }
  const clearing = await ensureSystemAccount(tx, input.orgId, "stripe_clearing");
  const total = String(p.amount);
  let payoutBase = total;
  if (p.currency !== input.baseCurrency) {
    const quote = await fxRateOn(tx, {
      base: input.baseCurrency,
      quote: p.currency,
      date: p.arrivalDate,
    });
    if (!quote) {
      throw new LedgerError(
        `There's no ${p.currency} to ${input.baseCurrency} exchange rate for ${p.arrivalDate} yet. Try again tomorrow.`,
      );
    }
    payoutBase = formatDecimal(
      convertUnits(parseDecimal(total), quote.rate, minorUnits(input.baseCurrency)),
    );
  }
  const posted = await moveDepositToClearing(tx, {
    orgId: input.orgId,
    userId: input.userId,
    entryId: input.entryId,
    clearing,
    currency: p.currency,
    baseCurrency: input.baseCurrency,
    total,
    payoutBase,
    description: `Stripe payout ${p.payoutId}`,
  });
  await tx
    .update(stripePayouts)
    .set({ depositEntryId: posted.id, depositOriginalEntryId: input.entryId })
    .where(eq(stripePayouts.id, p.id));
  return { ...posted, label: formatEntryNumber(posted.entryNumber) };
}

/** How long after its arrival day a payout is still matched by itself (then it's left to a person). */
export const PAYOUT_AUTO_MATCH_DAYS = 14;

/**
 * Matches every paid payout not matched yet, from the last PAYOUT_AUTO_MATCH_DAYS days, that has
 * exactly one deposit of the same amount and currency (no look needed). Payouts someone unmatched
 * are left alone. Each payout is matched in its own savepoint, so one that fails (no exchange
 * rate yet, a deposit that changed) is skipped without undoing the others.
 */
export async function autoMatchStripePayouts(
  tx: Transaction,
  input: Ctx & { limit?: number; today?: string },
): Promise<{ matched: number; failed: number }> {
  const today = input.today ?? new Date().toISOString().slice(0, 10);
  const since = addDaysToDate(today, -PAYOUT_AUTO_MATCH_DAYS);
  const open = await tx
    .select({ id: stripePayouts.id })
    .from(stripePayouts)
    .where(
      and(
        eq(stripePayouts.status, "paid"),
        isNull(stripePayouts.depositEntryId),
        eq(stripePayouts.autoMatch, true),
        gte(stripePayouts.arrivalDate, since),
      ),
    )
    .orderBy(stripePayouts.arrivalDate)
    .limit(input.limit ?? 25);
  let matched = 0;
  let failed = 0;
  for (const p of open) {
    try {
      const done = await tx.transaction(async (sp) => {
        const exact = (await stripePayoutCandidates(sp, p.id)).filter(
          (c) => c.fit.kind === "exact",
        );
        if (exact.length !== 1 || !exact[0]) return false;
        await matchStripePayout(sp, { ...input, payoutRowId: p.id, entryId: exact[0].entryId });
        return true;
      });
      if (done) matched++;
    } catch (error) {
      if (!(error instanceof LedgerError) && !(error instanceof InvoicingError)) throw error;
      failed++;
    }
  }
  return { matched, failed };
}

/** Undoes a match: the deposit goes back to how it was, and it's not matched again by itself. */
export async function unmatchStripePayout(
  tx: Transaction,
  input: { orgId: string; userId: string | null; payoutRowId: string },
) {
  const p = await payoutForUpdate(tx, input.payoutRowId);
  if (!p?.depositEntryId || !p.depositOriginalEntryId) {
    throw new LedgerError("This payout's deposit isn't matched.");
  }
  const posted = await restoreDeposit(tx, {
    orgId: input.orgId,
    userId: input.userId,
    currentId: p.depositEntryId,
    originalId: p.depositOriginalEntryId,
  });
  await tx
    .update(stripePayouts)
    .set({ depositEntryId: null, depositOriginalEntryId: null, autoMatch: false })
    .where(eq(stripePayouts.id, p.id));
  return posted;
}

/** Stripe payments recorded with a known charge but no fee yet (for a later fee lookup). */
export async function stripePaymentsWithoutFee(tx: Transaction, limit = 20) {
  return tx
    .select()
    .from(documentPayments)
    .where(
      and(
        isNotNull(documentPayments.stripePaymentIntentId),
        isNull(documentPayments.feeEntryId),
        isNull(documentPayments.fee),
        isNull(documentPayments.voidedAt),
      ),
    )
    .limit(limit);
}
