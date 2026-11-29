import {
  earlyDiscountFor,
  earlyDiscountOffer,
  formatDecimal,
  type LedgerAccount,
  parseDecimal,
  prepareJournalEntry,
  readDocumentEarlyDiscount,
} from "@bookalyze/core";
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { Transaction } from "./client";
import { ensureSystemAccount } from "./cogs";
import {
  type DocumentPaymentRow,
  type DocumentRow,
  InvoicingError,
  insertDocumentPayment,
} from "./invoicing";
import { booksLockedThrough, postJournalEntry, reverseJournalEntry } from "./ledger";
import { accounts, journalEntries } from "./schema/accounting";
import { documentPayments } from "./schema/invoicing";
import { restoreDeposit } from "./settlements";

/**
 * Small pieces shared by payments (`invoicing-books.ts`) and the money screens
 * (`invoicing-money.ts`), kept apart so neither imports the other: the early-payment discount
 * booked beside a payment, and undoing a payment's entry (a matched bank deposit is put back as
 * it was rather than reversed, so the money stays in the bank).
 */

type Ctx = { orgId: string; userId: string | null; baseCurrency: string };

/** Whether the document already had its early-payment discount (a discount row not removed). */
export async function earlyDiscountTaken(tx: Transaction, documentId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: documentPayments.id })
    .from(documentPayments)
    .where(
      and(
        eq(documentPayments.documentId, documentId),
        eq(documentPayments.method, "discount"),
        isNull(documentPayments.voidedAt),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/**
 * The discount a payment of `amount` on `paidOn` earns: the document's frozen offer
 * (`data.earlyDiscount`, set when it was issued) when the payment settles what's left within the
 * window. "0" otherwise.
 */
export async function earlyDiscountOnPayment(
  tx: Transaction,
  doc: Pick<DocumentRow, "id" | "data" | "total" | "amountPaid" | "currency" | "issueDate">,
  input: { amount: string; paidOn: string },
): Promise<string> {
  const terms = readDocumentEarlyDiscount(doc.data);
  if (!terms || terms === "off") return formatDecimal(0n);
  const offer = earlyDiscountOffer({
    terms,
    total: String(doc.total),
    currency: doc.currency,
    issueDate: doc.issueDate,
  });
  if (!offer) return formatDecimal(0n);
  return earlyDiscountFor({
    offer,
    total: String(doc.total),
    amountPaid: String(doc.amountPaid),
    pay: input.amount,
    on: input.paidOn,
    taken: await earlyDiscountTaken(tx, doc.id),
  });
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

/**
 * Books an early-payment discount: Dr Sales discounts (`sales_discounts`, made on first use),
 * Cr Accounts receivable, in the document's currency at its own rate (so no exchange
 * difference), dated the payment's day; and a `discount` payment row so the document is paid in
 * full. The payment that earned it is recorded right after, by the caller.
 */
export async function postEarlyDiscount(
  tx: Transaction,
  ctx: Ctx,
  doc: Pick<DocumentRow, "id" | "currency" | "fxRate" | "numberText" | "contactId">,
  input: { amount: string; paidOn: string; reference?: string | null },
): Promise<DocumentPaymentRow> {
  const [discounts, receivable] = await Promise.all([
    ensureSystemAccount(tx, ctx.orgId, "sales_discounts"),
    ensureSystemAccount(tx, ctx.orgId, "accounts_receivable"),
  ]);
  const same = doc.currency === ctx.baseCurrency;
  const fxRate = same ? "1" : (doc.fxRate ?? "");
  if (!same && !fxRate) throw new InvoicingError("This document has no exchange rate.");
  const memo = `Early-payment discount on ${doc.numberText ?? "a document"}`;
  const prepared = prepareJournalEntry(
    {
      currency: doc.currency,
      baseCurrency: ctx.baseCurrency,
      fxRate: same ? undefined : fxRate,
      lines: [
        { accountId: discounts, description: memo, debit: input.amount },
        { accountId: receivable, description: memo, credit: input.amount },
      ],
    },
    await ledgerAccounts(tx, [discounts, receivable]),
  );
  if (!prepared.ok) {
    throw new InvoicingError(
      prepared.errors.form ?? Object.values(prepared.errors.lines ?? {})[0] ?? "It didn't post.",
    );
  }
  const entry = await postJournalEntry(tx, {
    orgId: ctx.orgId,
    userId: ctx.userId,
    date: input.paidOn,
    reference: input.reference || doc.numberText,
    memo,
    source: "invoice_payment",
    sourceId: doc.id,
    contactId: doc.contactId,
    entry: prepared.entry,
  });
  return insertDocumentPayment(tx, {
    orgId: ctx.orgId,
    userId: ctx.userId,
    documentId: doc.id,
    amount: formatDecimal(parseDecimal(input.amount)),
    paidOn: input.paidOn,
    method: "discount",
    accountId: discounts,
    fxRate,
    reference: input.reference ?? null,
    notes: "Paid early: discount taken.",
    journalEntryId: entry.id,
  });
}

/** The day to post a reversal: the original day if still open, else the first open day. */
async function reversalDate(tx: Transaction, date: string): Promise<string> {
  const locked = await booksLockedThrough(tx);
  if (!locked || date > locked) return date;
  const d = new Date(`${locked}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Takes a payment's entry out of the books: a bank deposit that was matched to the document goes
 * back to how it was before (`restoreDeposit`: the money stays in the bank, categorized as
 * before); anything else is reversed (on its own day while open, else the first open day).
 */
export async function undoPaymentEntry(
  tx: Transaction,
  ctx: Pick<Ctx, "orgId" | "userId">,
  payment: Pick<DocumentPaymentRow, "journalEntryId" | "depositOriginalEntryId">,
): Promise<void> {
  if (!payment.journalEntryId) return;
  if (payment.depositOriginalEntryId) {
    await restoreDeposit(tx, {
      orgId: ctx.orgId,
      userId: ctx.userId,
      currentId: payment.journalEntryId,
      originalId: payment.depositOriginalEntryId,
    });
    return;
  }
  const [entry] = await tx
    .select({ date: journalEntries.date, reversedBy: journalEntries.reversedByEntryId })
    .from(journalEntries)
    .where(eq(journalEntries.id, payment.journalEntryId));
  if (!entry || entry.reversedBy) return;
  await reverseJournalEntry(tx, {
    orgId: ctx.orgId,
    userId: ctx.userId,
    entryId: payment.journalEntryId,
    date: await reversalDate(tx, entry.date),
  });
}

/**
 * The discount rows still on a document (at most one): removed with the payment that earned
 * them, since the document is no longer settled within the window.
 */
export async function removeEarlyDiscounts(
  tx: Transaction,
  ctx: Pick<Ctx, "orgId" | "userId">,
  documentId: string,
): Promise<number> {
  const rows = await tx
    .select()
    .from(documentPayments)
    .where(
      and(
        eq(documentPayments.documentId, documentId),
        eq(documentPayments.method, "discount"),
        isNull(documentPayments.voidedAt),
      ),
    );
  for (const r of rows) {
    await undoPaymentEntry(tx, ctx, r);
    await tx
      .update(documentPayments)
      .set({ voidedAt: new Date() })
      .where(eq(documentPayments.id, r.id));
  }
  return rows.length;
}
