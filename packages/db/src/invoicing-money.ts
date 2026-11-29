import {
  baseValue,
  checkRefundAmount,
  creditLeftToRefund,
  type DocumentStatus,
  depositMatchScore,
  documentKindInfo,
  earlyDiscountOffer,
  formatDecimal,
  type InvoiceDocumentKind,
  isMarketplaceSource,
  isOpen,
  type LedgerAccount,
  MONEY_ACCOUNT_SUBTYPES,
  minorUnits,
  parseDecimal,
  prepareJournalEntry,
  readDocumentEarlyDiscount,
  refundableOnPayment,
} from "@bookalyze/core";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Transaction } from "./client";
import { ensureSystemAccount } from "./cogs";
import {
  addDocumentEvent,
  type DocumentPaymentRow,
  type DocumentRow,
  InvoicingError,
} from "./invoicing";
import { earlyDiscountOnPayment, postEarlyDiscount } from "./invoicing-adjustments";
import { refreshDocumentPaid } from "./invoicing-books";
import { formatEntryNumber, postJournalEntry } from "./ledger";
import { accounts, contacts, journalEntries, journalLines } from "./schema/accounting";
import {
  documentAttachments,
  documentPayments,
  documents,
  type PaymentMethod,
} from "./schema/invoicing";
import { type DepositCandidate, depositCandidates, moveDepositToClearing } from "./settlements";

/**
 * Money around a document beyond plain payments (docs/INVOICING.md §2): refunds paid back outside
 * Stripe, bank deposits matched to invoices, and files attached to documents. Run inside
 * `withOrg()`.
 */

type Ctx = { orgId: string; userId: string | null; baseCurrency: string };

const MONEY = sql.raw(MONEY_ACCOUNT_SUBTYPES.map((t) => `'${t}'`).join(", "));
const PAYABLE_KINDS = (
  ["invoice", "debit_note", "commercial_invoice", "deposit_invoice"] as const
).filter((k) => documentKindInfo(k).payable);

async function lockDocument(tx: Transaction, id: string): Promise<DocumentRow> {
  const [row] = await tx.select().from(documents).where(eq(documents.id, id)).for("update");
  if (!row) throw new InvoicingError("That document wasn't found.");
  return row;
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

/** A bank or cash account money can go out of. */
async function moneyAccount(tx: Transaction, id: string) {
  const [row] = await tx
    .select({
      id: accounts.id,
      name: accounts.name,
      type: accounts.type,
      subtype: accounts.subtype,
      currency: accounts.currency,
      isArchived: accounts.isArchived,
    })
    .from(accounts)
    .where(eq(accounts.id, id));
  if (!row) throw new InvoicingError("That account wasn't found.", "accountId");
  if (row.isArchived) throw new InvoicingError(`${row.name} is archived.`, "accountId");
  if (row.type !== "asset" || !["cash_bank", "money_in_transit"].includes(row.subtype)) {
    throw new InvoicingError("Choose a bank or cash account.", "accountId");
  }
  return row;
}

function checkMinorUnits(amount: string, currency: string): void {
  const decimals = minorUnits(currency);
  const step = 10n ** BigInt(4 - Math.min(decimals, 4));
  if (parseDecimal(amount) % step !== 0n) {
    throw new InvoicingError(
      decimals === 0
        ? `${currency} amounts have no decimals.`
        : `${currency} amounts have at most ${decimals} decimals.`,
      "amount",
    );
  }
}

// ---------------------------------------------------------------------------------------------
// Refunds outside Stripe

export type RefundOptions =
  | {
      kind: "payments";
      payments: {
        id: string;
        amount: string;
        paidOn: string;
        method: string;
        reference: string | null;
        refundable: string;
      }[];
    }
  | { kind: "credit"; left: string }
  | { kind: "none"; reason: string };

/** Refunds already recorded against each payment, keyed by the payment. */
async function refundsByPayment(tx: Transaction, documentId: string) {
  const rows = await tx
    .select({ of: documentPayments.refundOfPaymentId, amount: documentPayments.amount })
    .from(documentPayments)
    .where(
      and(
        eq(documentPayments.documentId, documentId),
        isNull(documentPayments.voidedAt),
        sql`${documentPayments.refundOfPaymentId} is not null`,
      ),
    );
  const map = new Map<string, string[]>();
  for (const r of rows) {
    if (!r.of) continue;
    map.set(r.of, [...(map.get(r.of) ?? []), String(r.amount)]);
  }
  return map;
}

/** Unused credit on a credit note: its total less credit applied and credit paid back. */
export async function creditNoteLeft(tx: Transaction, creditNote: DocumentRow): Promise<string> {
  const [applied, refunds] = await Promise.all([
    tx
      .select({ amount: documentPayments.amount })
      .from(documentPayments)
      .where(
        and(
          eq(documentPayments.creditDocumentId, creditNote.id),
          isNull(documentPayments.voidedAt),
        ),
      ),
    tx
      .select({ amount: documentPayments.amount })
      .from(documentPayments)
      .where(
        and(
          eq(documentPayments.documentId, creditNote.id),
          eq(documentPayments.isRefund, true),
          isNull(documentPayments.voidedAt),
        ),
      ),
  ]);
  return creditLeftToRefund({
    total: String(creditNote.total),
    applied: applied.map((a) => String(a.amount)),
    refunds: refunds.map((r) => String(r.amount)),
  });
}

/**
 * What a document can refund: its payments (money in, not Stripe's, not credit or discount) with
 * what's left on each; or, for a credit note, the credit the customer hasn't used.
 */
export async function refundOptions(tx: Transaction, documentId: string): Promise<RefundOptions> {
  const [doc] = await tx.select().from(documents).where(eq(documents.id, documentId));
  if (!doc) return { kind: "none", reason: "This document no longer exists." };
  if (isMarketplaceSource(doc.source)) {
    return { kind: "none", reason: "Refund a marketplace order on the marketplace." };
  }
  if (doc.status === "draft" || doc.status === "void") {
    return { kind: "none", reason: "Only issued documents can be refunded." };
  }
  if (doc.kind === "credit_note") {
    const left = await creditNoteLeft(tx, doc);
    return parseDecimal(left) > 0n
      ? { kind: "credit", left }
      : { kind: "none", reason: "All of this credit has been used or paid back." };
  }
  const info = documentKindInfo(doc.kind as InvoiceDocumentKind);
  if (!info.payable && info.posting !== "paid") {
    return { kind: "none", reason: `A ${info.label.toLowerCase()} takes no money.` };
  }
  const payments = await tx
    .select()
    .from(documentPayments)
    .where(and(eq(documentPayments.documentId, doc.id), isNull(documentPayments.voidedAt)))
    .orderBy(asc(documentPayments.paidOn), asc(documentPayments.createdAt));
  const refunds = await refundsByPayment(tx, doc.id);
  const list = payments
    .filter(
      (p) =>
        parseDecimal(String(p.amount)) > 0n &&
        !p.creditDocumentId &&
        p.method !== "discount" &&
        !p.stripePaymentIntentId,
    )
    .map((p) => ({
      id: p.id,
      amount: String(p.amount),
      paidOn: p.paidOn,
      method: p.method,
      reference: p.reference,
      refundable: refundableOnPayment({
        amount: String(p.amount),
        refunds: refunds.get(p.id) ?? [],
      }),
    }))
    .filter((p) => parseDecimal(p.refundable) > 0n);
  if (!list.length) {
    return {
      kind: "none",
      reason: payments.some((p) => p.stripePaymentIntentId)
        ? "Card payments are refunded in Stripe; the refund shows here by itself."
        : "There's no payment on it to refund.",
    };
  }
  return { kind: "payments", payments: list };
}

export type RefundInput = Ctx & {
  documentId: string;
  /** The payment refunded (invoices); left out for a credit note's unused credit. */
  paymentId?: string | null;
  /** In the document's currency. */
  amount: string;
  paidOn: string;
  /** The bank or cash account the money left. */
  accountId: string;
  method: PaymentMethod;
  reference?: string | null;
  notes?: string | null;
};

/**
 * Records money paid back to a customer outside Stripe: Dr Accounts receivable, Cr the bank or
 * cash account, in the document's currency (at the payment's rate for a refunded payment, the
 * credit note's for credit). A refunded payment owes again on the invoice (issue a credit note
 * first when the customer shouldn't owe it); credit paid out lowers the credit left to use.
 */
export async function recordDocumentRefund(tx: Transaction, input: RefundInput) {
  const doc = await lockDocument(tx, input.documentId);
  if (isMarketplaceSource(doc.source)) {
    throw new InvoicingError("Refund a marketplace order on the marketplace.");
  }
  if (doc.status === "draft" || doc.status === "void") {
    throw new InvoicingError("Only issued documents can be refunded.");
  }
  if (input.paidOn < doc.issueDate) {
    throw new InvoicingError("The refund can't be before the document's date.", "paidOn");
  }
  checkMinorUnits(input.amount, doc.currency);
  let fxRate: string;
  let refundOf: DocumentPaymentRow | null = null;
  if (doc.kind === "credit_note") {
    if (input.paymentId) throw new InvoicingError("A credit note's refund isn't of a payment.");
    const left = await creditNoteLeft(tx, doc);
    const checked = checkRefundAmount(input.amount, left);
    if (!checked.ok) throw new InvoicingError(checked.message, "amount");
    fxRate = doc.fxRate ?? "1";
  } else {
    if (!input.paymentId) throw new InvoicingError("Choose the payment to refund.", "paymentId");
    const [payment] = await tx
      .select()
      .from(documentPayments)
      .where(
        and(
          eq(documentPayments.id, input.paymentId),
          eq(documentPayments.documentId, doc.id),
          isNull(documentPayments.voidedAt),
        ),
      )
      .for("update");
    if (!payment || parseDecimal(String(payment.amount)) <= 0n) {
      throw new InvoicingError("That payment wasn't found.", "paymentId");
    }
    if (payment.stripePaymentIntentId) {
      throw new InvoicingError(
        "This came through Stripe. Refund it in your Stripe dashboard and it shows here by itself.",
        "paymentId",
      );
    }
    if (payment.creditDocumentId || payment.method === "discount") {
      throw new InvoicingError("Only money received can be refunded.", "paymentId");
    }
    const refunds = (await refundsByPayment(tx, doc.id)).get(payment.id) ?? [];
    const left = refundableOnPayment({ amount: String(payment.amount), refunds });
    const checked = checkRefundAmount(input.amount, left);
    if (!checked.ok) throw new InvoicingError(checked.message, "amount");
    if (input.paidOn < payment.paidOn) {
      throw new InvoicingError("The refund can't be before the payment.", "paidOn");
    }
    fxRate = payment.fxRate ?? doc.fxRate ?? "1";
    refundOf = payment;
  }

  const money = await moneyAccount(tx, input.accountId);
  const receivable = await ensureSystemAccount(tx, input.orgId, "accounts_receivable");
  const same = doc.currency === input.baseCurrency;
  const memo = `Refund to the customer for ${doc.numberText ?? "a document"}`;
  const amount = formatDecimal(parseDecimal(input.amount));
  const prepared = prepareJournalEntry(
    {
      currency: doc.currency,
      baseCurrency: input.baseCurrency,
      fxRate: same ? undefined : fxRate,
      lines: [
        { accountId: receivable, description: memo, debit: amount },
        { accountId: money.id, description: memo, credit: amount },
      ],
    },
    await ledgerAccounts(tx, [receivable, money.id]),
  );
  if (!prepared.ok) {
    throw new InvoicingError(
      prepared.errors.form ??
        Object.values(prepared.errors.lines ?? {})[0] ??
        `${money.name} can't pay out ${doc.currency}. Choose an account in ${doc.currency}.`,
      "accountId",
    );
  }
  const entry = await postJournalEntry(tx, {
    orgId: input.orgId,
    userId: input.userId,
    date: input.paidOn,
    reference: input.reference || doc.numberText,
    memo,
    source: "invoice_payment",
    sourceId: doc.id,
    contactId: doc.contactId,
    entry: prepared.entry,
  });
  const [refund] = await tx
    .insert(documentPayments)
    .values({
      organizationId: input.orgId,
      createdBy: input.userId,
      documentId: doc.id,
      amount: formatDecimal(-parseDecimal(amount)),
      paidOn: input.paidOn,
      method: input.method,
      accountId: money.id,
      fxRate: same ? "1" : fxRate,
      reference: input.reference ?? null,
      notes: input.notes ?? null,
      journalEntryId: entry.id,
      refundOfPaymentId: refundOf?.id ?? null,
      isRefund: true,
    })
    .returning();
  if (!refund) throw new InvoicingError("The refund wasn't saved.");
  const result =
    doc.kind === "credit_note"
      ? { status: doc.status as DocumentStatus, paid: String(doc.amountPaid) }
      : await refreshDocumentPaid(tx, input, doc.id);
  await addDocumentEvent(tx, {
    orgId: input.orgId,
    documentId: doc.id,
    type: "refunded",
    userId: input.userId,
    data: { amount, paidOn: input.paidOn, method: input.method, account: money.name },
  });
  return { refund, journalEntryId: entry.id, ...result };
}

// ---------------------------------------------------------------------------------------------
// Bank deposits matched to invoices

export type BankDeposit = {
  entryId: string;
  entryNumber: number;
  date: string;
  amount: string;
  currency: string;
  description: string | null;
  accountId: string;
  accountName: string;
};

/** A bank deposit as matching needs it: its one money line in, and what it says. */
export async function bankDeposit(tx: Transaction, entryId: string): Promise<BankDeposit | null> {
  const rows = await tx.execute<{
    entry_id: string;
    entry_number: number;
    date: string;
    amount: string;
    currency: string;
    description: string | null;
    account_id: string;
    account_name: string;
  }>(sql`
    select e.id as entry_id, e.entry_number, e.date::text as date, m.amount::text as amount,
      m.currency, coalesce(nullif(e.memo, ''), nullif(m.description, ''), e.reference) as description,
      a.id as account_id, a.name as account_name
    from journal_entries e
    join journal_lines m on m.journal_entry_id = e.id and m.amount > 0
    join accounts a on a.id = m.account_id and a.subtype in (${MONEY})
    where e.id = ${entryId} and e.reversed_by_entry_id is null
    order by m.line_no
    limit 1`);
  const r = rows.rows[0];
  return r
    ? {
        entryId: r.entry_id,
        entryNumber: r.entry_number,
        date: r.date,
        amount: r.amount,
        currency: r.currency,
        description: r.description,
        accountId: r.account_id,
        accountName: r.account_name,
      }
    : null;
}

/** Not a document's own posting, not money already recorded against one. */
const notInvoiceMoney = sql`e.source not in ('invoice', 'invoice_payment')`;

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export type DocumentDepositCandidate = DepositCandidate & {
  /** The early-payment discount this deposit would settle the invoice with ("0" when none). */
  discount: string;
};

/**
 * Bank deposits that could pay an open invoice: in its currency, on or after its date, of
 * exactly what's owed (or what's owed less its early-payment discount, within the window), not
 * matched or recorded against anything already. Exact fits only: a deposit in another currency
 * is recorded as a payment instead.
 */
export async function documentDepositCandidates(
  tx: Transaction,
  documentId: string,
  options: { anyAmount?: boolean } = {},
): Promise<DocumentDepositCandidate[]> {
  const [doc] = await tx.select().from(documents).where(eq(documents.id, documentId));
  if (!doc || isMarketplaceSource(doc.source)) return [];
  if (!isOpen(doc.status as DocumentStatus)) return [];
  if (!documentKindInfo(doc.kind as InvoiceDocumentKind).payable) return [];
  const owed = formatDecimal(
    parseDecimal(String(doc.total)) - parseDecimal(String(doc.amountPaid)),
  );
  const window = {
    from: doc.issueDate,
    to: addDays(doc.issueDate, 400),
    anchor: doc.dueDate ?? doc.issueDate,
  };
  const found = new Map<string, DocumentDepositCandidate>();
  const add = async (total: string) => {
    const rows = await depositCandidates(tx, {
      total,
      currency: doc.currency,
      ...window,
      clearing: null,
      notDismissed: notInvoiceMoney,
    });
    for (const c of rows) {
      if (c.fit.kind !== "exact" || found.has(c.entryId)) continue;
      const discount = await earlyDiscountOnPayment(tx, doc, { amount: c.amount, paidOn: c.date });
      found.set(c.entryId, { ...c, discount });
    }
  };
  await add(owed);
  const terms = readDocumentEarlyDiscount(doc.data);
  const offer =
    terms && terms !== "off"
      ? earlyDiscountOffer({
          terms,
          total: String(doc.total),
          currency: doc.currency,
          issueDate: doc.issueDate,
        })
      : null;
  if (offer) {
    const discounted = parseDecimal(owed) - parseDecimal(offer.amount);
    if (discounted > 0n) await add(formatDecimal(discounted));
  }
  if (options.anyAmount) {
    // Smaller deposits (part payments) in the same currency, newest first.
    const rows = await tx.execute<{ id: string }>(sql`
      select e.id from journal_entries e
      join journal_lines m on m.journal_entry_id = e.id and m.amount > 0
      join accounts a on a.id = m.account_id and a.subtype in (${MONEY})
      where e.reversed_by_entry_id is null and e.reverses_entry_id is null
        and ${notInvoiceMoney}
        and m.currency = ${doc.currency} and m.amount <= ${owed}::numeric
        and e.date between ${window.from}::date and ${window.to}::date
      order by e.date desc limit 40`);
    for (const r of rows.rows) {
      if (found.has(r.id)) continue;
      const dep = await bankDeposit(tx, r.id);
      if (!dep) continue;
      const [c] = await depositCandidates(tx, {
        total: dep.amount,
        currency: dep.currency,
        ...window,
        clearing: null,
        notDismissed: notInvoiceMoney,
        onlyEntryId: r.id,
      });
      if (c && c.fit.kind === "exact") found.set(c.entryId, { ...c, discount: "0" });
    }
  }
  return [...found.values()].slice(0, 20);
}

export type InvoiceSuggestion = {
  documentId: string;
  numberText: string;
  contactName: string | null;
  currency: string;
  /** What's still owed. */
  balance: string;
  dueDate: string | null;
  /** The early-payment discount the deposit would settle it with ("0" when none). */
  discount: string;
  /** 2 the number is in the deposit's words, 1 the customer's name is, 0 only the amount fits. */
  score: number;
};

type OpenInvoice = {
  id: string;
  numberText: string | null;
  currency: string;
  total: string;
  amountPaid: string;
  issueDate: string;
  dueDate: string | null;
  data: Record<string, unknown>;
  contactName: string | null;
};

async function openInvoices(tx: Transaction, currencies: string[]): Promise<OpenInvoice[]> {
  if (!currencies.length) return [];
  const rows = await tx
    .select({
      id: documents.id,
      numberText: documents.numberText,
      currency: documents.currency,
      total: documents.total,
      amountPaid: documents.amountPaid,
      issueDate: documents.issueDate,
      dueDate: documents.dueDate,
      data: documents.data,
      contactName: contacts.name,
    })
    .from(documents)
    .leftJoin(contacts, eq(contacts.id, documents.contactId))
    .where(
      and(
        inArray(documents.kind, [...PAYABLE_KINDS]),
        inArray(documents.status, ["issued", "sent", "viewed", "partly_paid"]),
        inArray(documents.currency, currencies),
        sql`${documents.source} <> 'marketplace_order'`,
      ),
    )
    .orderBy(asc(documents.dueDate), asc(documents.issueDate))
    .limit(2000);
  return rows.map((r) => ({ ...r, total: String(r.total), amountPaid: String(r.amountPaid) }));
}

function discountedBalance(inv: OpenInvoice, on: string): { balance: string; discount: string } {
  const owed = parseDecimal(inv.total) - parseDecimal(inv.amountPaid);
  const terms = readDocumentEarlyDiscount(inv.data);
  const offer =
    terms && terms !== "off"
      ? earlyDiscountOffer({
          terms,
          total: inv.total,
          currency: inv.currency,
          issueDate: inv.issueDate,
        })
      : null;
  if (!offer || on > offer.deadline || owed <= parseDecimal(offer.amount)) {
    return { balance: formatDecimal(owed), discount: "0" };
  }
  return { balance: formatDecimal(owed - parseDecimal(offer.amount)), discount: offer.amount };
}

/**
 * Open invoices each deposit could pay: same currency, issued on or before the deposit, and what's
 * owed (or owed less a discount still open on the deposit's day) is exactly the deposit. The
 * deposit's words decide the order (invoice number, then the customer's name). At most 3 each.
 */
export async function depositInvoiceSuggestions(
  tx: Transaction,
  deposits: readonly Pick<
    BankDeposit,
    "entryId" | "amount" | "currency" | "date" | "description"
  >[],
): Promise<Map<string, InvoiceSuggestion[]>> {
  const out = new Map<string, InvoiceSuggestion[]>();
  const invoices = await openInvoices(tx, [...new Set(deposits.map((d) => d.currency))]);
  if (!invoices.length) return out;
  for (const d of deposits) {
    const amount = parseDecimal(d.amount);
    const fits: InvoiceSuggestion[] = [];
    for (const inv of invoices) {
      if (inv.currency !== d.currency || inv.issueDate > d.date) continue;
      const owed = parseDecimal(inv.total) - parseDecimal(inv.amountPaid);
      const early = discountedBalance(inv, d.date);
      const plain = owed === amount;
      const discounted = !plain && parseDecimal(early.balance) === amount;
      if (!plain && !discounted) continue;
      fits.push({
        documentId: inv.id,
        numberText: inv.numberText ?? "",
        contactName: inv.contactName,
        currency: inv.currency,
        balance: formatDecimal(owed),
        dueDate: inv.dueDate,
        discount: discounted ? early.discount : "0",
        score: depositMatchScore({
          description: d.description,
          customerName: inv.contactName,
          numberText: inv.numberText,
        }),
      });
    }
    if (fits.length) out.set(d.entryId, fits.sort((a, b) => b.score - a.score).slice(0, 3));
  }
  return out;
}

/**
 * Open invoices in the deposit's currency it could go towards (what's owed, less a discount
 * still open, at least the deposit), best fits first: for picking one by hand.
 */
export async function invoicesForDeposit(
  tx: Transaction,
  entryId: string,
): Promise<{ deposit: BankDeposit | null; invoices: InvoiceSuggestion[] }> {
  const deposit = await bankDeposit(tx, entryId);
  if (!deposit) return { deposit: null, invoices: [] };
  const amount = parseDecimal(deposit.amount);
  const invoices = (await openInvoices(tx, [deposit.currency]))
    .filter((inv) => inv.issueDate <= deposit.date)
    .map((inv) => {
      const owed = parseDecimal(inv.total) - parseDecimal(inv.amountPaid);
      const early = discountedBalance(inv, deposit.date);
      const discounted = parseDecimal(early.balance) === amount && owed !== amount;
      return {
        inv,
        owed,
        fit: owed === amount || discounted ? 0 : 1,
        suggestion: {
          documentId: inv.id,
          numberText: inv.numberText ?? "",
          contactName: inv.contactName,
          currency: inv.currency,
          balance: formatDecimal(owed),
          dueDate: inv.dueDate,
          discount: discounted ? early.discount : "0",
          score: depositMatchScore({
            description: deposit.description,
            customerName: inv.contactName,
            numberText: inv.numberText,
          }),
        },
      };
    })
    .filter((x) => x.owed >= amount || x.fit === 0)
    .sort((a, b) => a.fit - b.fit || b.suggestion.score - a.suggestion.score)
    .slice(0, 50)
    .map((x) => x.suggestion);
  return { deposit, invoices };
}

/** What's still on receivable for a document, in the main currency (entries not reversed). */
async function receivableLeft(tx: Transaction, doc: DocumentRow, receivable: string) {
  const payments = await tx
    .select({ entryId: documentPayments.journalEntryId })
    .from(documentPayments)
    .where(and(eq(documentPayments.documentId, doc.id), isNull(documentPayments.voidedAt)));
  const ids = [doc.journalEntryId, ...payments.map((p) => p.entryId)].filter((id): id is string =>
    Boolean(id),
  );
  if (!ids.length) return 0n;
  const rows = await tx
    .select({ base: journalLines.baseAmount })
    .from(journalLines)
    .innerJoin(journalEntries, eq(journalEntries.id, journalLines.journalEntryId))
    .where(
      and(
        inArray(journalLines.journalEntryId, ids),
        eq(journalLines.accountId, receivable),
        isNull(journalEntries.reversedByEntryId),
      ),
    );
  return rows.reduce((s, r) => s + parseDecimal(String(r.base)), 0n);
}

/**
 * Records a bank deposit as a payment on an open invoice without counting the money twice: the
 * deposit keeps its bank line and what it was categorized as (usually Uncategorized income)
 * moves to Accounts receivable (`moveDepositToClearing`, the same move a Stripe or Amazon payout
 * match makes), so no second entry for the money is posted. Any exchange difference goes to
 * exchange gain or loss. Within an early-payment window, a deposit that settles what's left books
 * the discount too. Removing the payment puts the deposit back as it was.
 */
export async function matchDepositToDocument(
  tx: Transaction,
  input: Ctx & { documentId: string; entryId: string },
) {
  const doc = await lockDocument(tx, input.documentId);
  if (isMarketplaceSource(doc.source)) {
    throw new InvoicingError("A marketplace order's invoice is paid on the marketplace.");
  }
  if (!documentKindInfo(doc.kind as InvoiceDocumentKind).payable) {
    throw new InvoicingError("Only invoices the customer pays can be matched to a deposit.");
  }
  if (!isOpen(doc.status as DocumentStatus)) {
    throw new InvoicingError(
      doc.status === "paid"
        ? "This is already paid in full."
        : "Only open documents take payments.",
    );
  }
  const deposit = await bankDeposit(tx, input.entryId);
  if (!deposit) throw new InvoicingError("That deposit wasn't found.", "entryId");
  if (deposit.currency !== doc.currency) {
    throw new InvoicingError(
      `This deposit is in ${deposit.currency} and the invoice in ${doc.currency}. Record the payment with its exchange rate instead.`,
      "entryId",
    );
  }
  if (deposit.date < doc.issueDate) {
    throw new InvoicingError("The deposit is before the invoice's date.", "entryId");
  }
  const [candidate] = await depositCandidates(tx, {
    total: deposit.amount,
    currency: deposit.currency,
    from: deposit.date,
    to: deposit.date,
    anchor: deposit.date,
    clearing: null,
    notDismissed: notInvoiceMoney,
    onlyEntryId: deposit.entryId,
  });
  if (!candidate) {
    throw new InvoicingError(
      "This deposit can't be matched: it's already matched or recorded against something else. Refresh to see the latest.",
      "entryId",
    );
  }
  checkMinorUnits(deposit.amount, doc.currency);
  const early = parseDecimal(
    await earlyDiscountOnPayment(tx, doc, { amount: deposit.amount, paidOn: deposit.date }),
  );
  const owed = parseDecimal(String(doc.total)) - parseDecimal(String(doc.amountPaid)) - early;
  const amountUnits = parseDecimal(deposit.amount);
  if (amountUnits > owed) {
    throw new InvoicingError(
      `This deposit is more than the ${formatDecimal(owed).replace(/\.?0+$/, "")} ${doc.currency} still owed.`,
      "entryId",
    );
  }
  const label =
    `${documentKindInfo(doc.kind as InvoiceDocumentKind).label} ${doc.numberText ?? ""}`.trim();
  if (early > 0n) {
    await postEarlyDiscount(tx, input, doc, {
      amount: formatDecimal(early),
      paidOn: deposit.date,
      reference: `JE-${String(deposit.entryNumber).padStart(4, "0")}`,
    });
  }
  const receivable = await ensureSystemAccount(tx, input.orgId, "accounts_receivable");
  const settles = amountUnits === owed;
  const receivableBase = settles
    ? formatDecimal(await receivableLeft(tx, doc, receivable))
    : baseValue(deposit.amount, doc.fxRate, input.baseCurrency);
  const posted = await moveDepositToClearing(tx, {
    orgId: input.orgId,
    userId: input.userId,
    entryId: deposit.entryId,
    clearing: receivable,
    currency: doc.currency,
    baseCurrency: input.baseCurrency,
    total: deposit.amount,
    payoutBase: receivableBase,
    description: `Payment for ${label}`,
  });
  const [entry] = await tx
    .select({ fxRate: journalEntries.fxRate, currency: journalEntries.currency })
    .from(journalEntries)
    .where(eq(journalEntries.id, deposit.entryId));
  const fxRate =
    doc.currency === input.baseCurrency
      ? "1"
      : entry?.currency === doc.currency && entry.fxRate
        ? String(entry.fxRate)
        : (doc.fxRate ?? null);
  const [payment] = await tx
    .insert(documentPayments)
    .values({
      organizationId: input.orgId,
      createdBy: input.userId,
      documentId: doc.id,
      amount: formatDecimal(amountUnits),
      paidOn: deposit.date,
      method: "bank_transfer",
      accountId: deposit.accountId,
      fxRate,
      reference: deposit.description?.slice(0, 200) ?? null,
      notes: `Matched to the bank deposit ${formatEntryNumber(deposit.entryNumber)} in ${deposit.accountName}.`,
      journalEntryId: posted.id,
      depositOriginalEntryId: deposit.entryId,
    })
    .returning();
  if (!payment) throw new InvoicingError("The payment wasn't saved.");
  // The deposit is now the customer's payment: name them on it, if it named nobody.
  if (doc.contactId) {
    await tx
      .update(journalEntries)
      .set({ contactId: doc.contactId })
      .where(and(eq(journalEntries.id, posted.id), isNull(journalEntries.contactId)));
  }
  const { status, paid } = await refreshDocumentPaid(tx, input, doc.id);
  await addDocumentEvent(tx, {
    orgId: input.orgId,
    documentId: doc.id,
    type: status === "paid" ? "paid" : "payment",
    userId: input.userId,
    data: {
      amount: payment.amount,
      method: "bank_transfer",
      paidOn: deposit.date,
      deposit: formatEntryNumber(deposit.entryNumber),
      ...(early > 0n ? { earlyDiscount: formatDecimal(early) } : {}),
    },
  });
  return {
    payment,
    status,
    paid,
    journalEntryId: posted.id,
    deposit,
    earlyDiscount: early > 0n ? formatDecimal(early) : null,
  };
}

/** Deposits matched to invoices among these entries, keyed by the entry (for the bank list). */
export async function invoicePaymentsForEntries(
  tx: Transaction,
  entryIds: readonly string[],
): Promise<Map<string, { documentId: string; numberText: string | null }>> {
  if (!entryIds.length) return new Map();
  const rows = await tx
    .select({
      entryId: documentPayments.journalEntryId,
      documentId: documentPayments.documentId,
      numberText: documents.numberText,
    })
    .from(documentPayments)
    .innerJoin(documents, eq(documents.id, documentPayments.documentId))
    .where(
      and(
        inArray(documentPayments.journalEntryId, [...entryIds]),
        isNull(documentPayments.voidedAt),
      ),
    );
  return new Map(
    rows
      .filter((r): r is typeof r & { entryId: string } => Boolean(r.entryId))
      .map((r) => [r.entryId, { documentId: r.documentId, numberText: r.numberText }]),
  );
}

// ---------------------------------------------------------------------------------------------
// Attachments

export type DocumentAttachmentRow = typeof documentAttachments.$inferSelect;

/** Files a document can carry. */
export const DOCUMENT_ATTACHMENT_LIMITS = { files: 10, bytes: 4 * 1024 * 1024 } as const;

export async function listDocumentAttachments(
  tx: Transaction,
  documentId: string,
  options: { hostedOnly?: boolean } = {},
): Promise<DocumentAttachmentRow[]> {
  return tx
    .select()
    .from(documentAttachments)
    .where(
      and(
        eq(documentAttachments.documentId, documentId),
        options.hostedOnly ? eq(documentAttachments.onHostedPage, true) : undefined,
      ),
    )
    .orderBy(asc(documentAttachments.createdAt));
}

export async function getDocumentAttachment(
  tx: Transaction,
  id: string,
): Promise<DocumentAttachmentRow | null> {
  const [row] = await tx.select().from(documentAttachments).where(eq(documentAttachments.id, id));
  return row ?? null;
}

export async function addDocumentAttachment(
  tx: Transaction,
  input: {
    orgId: string;
    userId: string | null;
    id: string;
    documentId: string;
    storageKey: string;
    fileName: string;
    contentType: string;
    sizeBytes: number;
  },
): Promise<DocumentAttachmentRow> {
  const [doc] = await tx
    .select({ id: documents.id, status: documents.status })
    .from(documents)
    .where(eq(documents.id, input.documentId))
    .for("update");
  if (!doc) throw new InvoicingError("That document wasn't found.");
  if (doc.status === "void") throw new InvoicingError("A void document can't take new files.");
  const [count] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(documentAttachments)
    .where(eq(documentAttachments.documentId, input.documentId));
  if (Number(count?.n ?? 0) >= DOCUMENT_ATTACHMENT_LIMITS.files) {
    throw new InvoicingError(
      `A document can carry up to ${DOCUMENT_ATTACHMENT_LIMITS.files} files. Remove one first.`,
      "file",
    );
  }
  const [row] = await tx
    .insert(documentAttachments)
    .values({
      id: input.id,
      organizationId: input.orgId,
      documentId: input.documentId,
      storageKey: input.storageKey,
      fileName: input.fileName,
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
      createdBy: input.userId,
    })
    .returning();
  if (!row) throw new InvoicingError("The file wasn't saved.");
  return row;
}

/** Removes a file's row and returns its storage key (the caller deletes the file). */
export async function removeDocumentAttachment(
  tx: Transaction,
  input: { documentId: string; id: string },
): Promise<DocumentAttachmentRow | null> {
  const [row] = await tx
    .delete(documentAttachments)
    .where(
      and(
        eq(documentAttachments.id, input.id),
        eq(documentAttachments.documentId, input.documentId),
      ),
    )
    .returning();
  return row ?? null;
}

export async function setDocumentAttachmentHosted(
  tx: Transaction,
  input: { documentId: string; id: string; onHostedPage: boolean },
): Promise<DocumentAttachmentRow | null> {
  const [row] = await tx
    .update(documentAttachments)
    .set({ onHostedPage: input.onHostedPage })
    .where(
      and(
        eq(documentAttachments.id, input.id),
        eq(documentAttachments.documentId, input.documentId),
      ),
    )
    .returning();
  return row ?? null;
}

/** How many files each document carries, for lists. */
export async function countDocumentAttachments(
  tx: Transaction,
  documentIds: readonly string[],
): Promise<Map<string, number>> {
  if (!documentIds.length) return new Map();
  const rows = await tx
    .select({
      documentId: documentAttachments.documentId,
      n: sql<number>`count(*)::int`,
    })
    .from(documentAttachments)
    .where(inArray(documentAttachments.documentId, [...documentIds]))
    .groupBy(documentAttachments.documentId)
    .orderBy(desc(sql`count(*)`));
  return new Map(rows.map((r) => [r.documentId, Number(r.n)]));
}
