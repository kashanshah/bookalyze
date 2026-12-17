import {
  appliedCreditReceivable,
  baseValue,
  computeTotals,
  type Discount,
  type DocumentStatus,
  type DocumentTotals,
  documentKindInfo,
  documentPostingLines,
  formatDecimal,
  formatDocumentNumber,
  type InvoiceDocumentKind,
  isMarketplaceSource,
  isOpen,
  type LedgerAccount,
  type LineType,
  minorUnits,
  type PostingIncomeLine,
  parseDecimal,
  paymentPosting,
  prepareJournalEntry,
  statusAfterPayment,
  type TaxRef,
} from "@bookalyze/core";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, sql } from "drizzle-orm";
import type { Transaction } from "./client";
import { ensureSystemAccount } from "./cogs";
import {
  addDocumentEvent,
  type DocumentLineWrite,
  type DocumentRow,
  getInvoicingSettings,
  InvoicingError,
  insertDocumentPayment,
  markDocumentIssued,
  nextDocumentNumber,
} from "./invoicing";
import {
  earlyDiscountOnPayment,
  postEarlyDiscount,
  removeEarlyDiscounts,
  undoPaymentEntry,
} from "./invoicing-adjustments";
import { booksLockedThrough, postJournalEntry, reverseJournalEntry } from "./ledger";
import { accounts, contacts, journalEntries, journalLines } from "./schema/accounting";
import {
  documentEvents,
  documentLines,
  documentPayments,
  documents,
  invoiceItems,
  type PaymentMethod,
} from "./schema/invoicing";
import { taxRates } from "./schema/tax";

/**
 * Invoicing in the books (docs/INVOICING.md §6): totals worked out from the stored lines, issuing
 * (number, posting, credit applied), payments with exchange differences, and voiding. Run inside
 * `withOrg()`. The lines of each entry come from core's `documentPostingLines` and
 * `paymentPosting`; this file resolves the accounts, posts and keeps the document in step.
 */

// ---------------------------------------------------------------------------------------------
// Totals

export type TotalsLineInput = {
  type: LineType;
  quantity: string;
  unitPrice: string;
  discount: Discount | null;
  taxRateIds: readonly string[];
};

export type TotalsDocumentInput = {
  currency: string;
  taxMode: "exclusive" | "inclusive";
  discount: Discount | null;
  shipping: string | null;
  shippingTaxRateIds: readonly string[];
  lines: readonly TotalsLineInput[];
  amountPaid?: string;
};

/** Tax rates by id (archived ones too: issued documents keep the rates they used). */
export async function taxRefsById(
  tx: Transaction,
): Promise<Map<string, TaxRef & { accountId: string; isArchived: boolean }>> {
  const rows = await tx
    .select({
      id: taxRates.id,
      name: taxRates.name,
      rate: taxRates.rate,
      accountId: taxRates.accountId,
      isArchived: taxRates.isArchived,
    })
    .from(taxRates);
  return new Map(rows.map((r) => [r.id, { ...r, rate: String(r.rate) }]));
}

/**
 * The document's totals worked out on the server from its lines and the company's tax rates
 * (the editor's figures are never trusted). Unknown or archived rates are refused with the line
 * they're on, unless `allowArchived` (re-working an issued document).
 */
export async function computeDocumentTotals(
  tx: Transaction,
  input: TotalsDocumentInput,
  options: { allowArchived?: boolean } = {},
): Promise<DocumentTotals> {
  const rates = await taxRefsById(tx);
  const refs = (ids: readonly string[], field: string) =>
    ids.map((id) => {
      const rate = rates.get(id);
      if (!rate || (rate.isArchived && !options.allowArchived)) {
        throw new InvoicingError("That tax rate isn't available any more. Choose another.", field);
      }
      return { id: rate.id, name: rate.name, rate: rate.rate };
    });
  return computeTotals({
    currency: input.currency,
    taxMode: input.taxMode,
    discount: input.discount,
    shipping: input.shipping
      ? { amount: input.shipping, taxes: refs(input.shippingTaxRateIds, "shippingTaxRateIds") }
      : null,
    lines: input.lines.map((l, i) => ({
      type: l.type,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      discount: l.discount,
      taxes: refs(l.taxRateIds, `lines.${i}.taxRateIds`),
    })),
    paid: input.amountPaid ?? "0",
  });
}

/** The stored totals of a document and its lines, from `computeDocumentTotals`. */
export function storedTotals(totals: DocumentTotals) {
  return {
    subtotal: totals.subtotal,
    discountTotal: totals.discount,
    taxTotal: totals.taxTotal,
    total: totals.total,
  };
}

/** Lines with their worked-out amount and net, ready for `createDocument`/`updateDraftDocument`. */
export function linesWithTotals(
  lines: readonly Omit<DocumentLineWrite, "amount" | "net">[],
  totals: DocumentTotals,
): DocumentLineWrite[] {
  return lines.map((l, i) => ({
    ...l,
    amount: totals.lines[i]?.amount ?? "0",
    net: totals.lines[i]?.net ?? "0",
  }));
}

// ---------------------------------------------------------------------------------------------
// Accounts

type Ledger = Map<string, LedgerAccount & { type: string; subtype: string }>;

async function ledgerFor(tx: Transaction, ids: readonly string[]): Promise<Ledger> {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const rows = await tx
    .select({
      id: accounts.id,
      name: accounts.name,
      currency: accounts.currency,
      isArchived: accounts.isArchived,
      type: accounts.type,
      subtype: accounts.subtype,
    })
    .from(accounts)
    .where(inArray(accounts.id, unique));
  return new Map(rows.map((r) => [r.id, r]));
}

/**
 * Where a sale posts when its line and item name no account: Settings' income account, else the
 * company's first income account (its "Sales"), else Uncategorized income.
 */
export async function defaultIncomeAccount(tx: Transaction, orgId: string): Promise<string> {
  const settings = await getInvoicingSettings(tx);
  if (settings?.incomeAccountId) {
    const [row] = await tx
      .select({ id: accounts.id })
      .from(accounts)
      .where(
        and(
          eq(accounts.id, settings.incomeAccountId),
          eq(accounts.type, "income"),
          eq(accounts.isArchived, false),
        ),
      );
    if (row) return row.id;
  }
  const [first] = await tx
    .select({ id: accounts.id })
    .from(accounts)
    .where(
      and(
        eq(accounts.type, "income"),
        eq(accounts.subtype, "income"),
        eq(accounts.isArchived, false),
      ),
    )
    .orderBy(asc(accounts.code), asc(accounts.createdAt))
    .limit(1);
  if (first) return first.id;
  return ensureSystemAccount(tx, orgId, "uncategorized_income");
}

/** Money accounts a payment can go into: bank, cash and money in transit. */
const MONEY_SUBTYPES = ["cash_bank", "money_in_transit"];

async function moneyAccount(tx: Transaction, id: string) {
  const [row] = await tx
    .select({
      id: accounts.id,
      name: accounts.name,
      currency: accounts.currency,
      type: accounts.type,
      subtype: accounts.subtype,
      isArchived: accounts.isArchived,
    })
    .from(accounts)
    .where(eq(accounts.id, id));
  if (!row) throw new InvoicingError("That account wasn't found.", "accountId");
  if (row.isArchived) throw new InvoicingError(`${row.name} is archived.`, "accountId");
  if (row.type !== "asset" || !MONEY_SUBTYPES.includes(row.subtype)) {
    throw new InvoicingError("Choose a bank or cash account.", "accountId");
  }
  return row;
}

/** The day to post a reversal: the original day if still open, else the first open day. */
async function reversalDate(tx: Transaction, date: string): Promise<string> {
  const locked = await booksLockedThrough(tx);
  if (!locked || date > locked) return date;
  const d = new Date(`${locked}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

async function entryDate(tx: Transaction, entryId: string): Promise<string | null> {
  const [row] = await tx
    .select({ date: journalEntries.date, reversedBy: journalEntries.reversedByEntryId })
    .from(journalEntries)
    .where(eq(journalEntries.id, entryId));
  if (!row || row.reversedBy) return null;
  return row.date;
}

async function reverse(tx: Transaction, orgId: string, userId: string | null, entryId: string) {
  const date = await entryDate(tx, entryId);
  if (!date) return;
  await reverseJournalEntry(tx, { orgId, userId, entryId, date: await reversalDate(tx, date) });
}

// ---------------------------------------------------------------------------------------------
// Issuing

type Ctx = { orgId: string; userId: string | null; baseCurrency: string };

async function lockDocument(tx: Transaction, id: string): Promise<DocumentRow> {
  const [row] = await tx.select().from(documents).where(eq(documents.id, id)).for("update");
  if (!row) throw new InvoicingError("That document wasn't found.");
  return row;
}

/**
 * Marketplace order invoices never reach the books (core `documentPostsToBooks`): the sale is
 * already there through the marketplace's settlements. Refuses anything that would post one.
 */
function refuseMarketplace(doc: DocumentRow, what: string): void {
  if (isMarketplaceSource(doc.source)) {
    throw new InvoicingError(
      `This invoice is for a marketplace order, already paid there and in your books through its settlements, so it can't be ${what}. Correct it from the order.`,
    );
  }
}

async function storedLines(tx: Transaction, documentId: string) {
  return tx
    .select()
    .from(documentLines)
    .where(eq(documentLines.documentId, documentId))
    .orderBy(asc(documentLines.position));
}

function totalsInput(
  doc: DocumentRow,
  lines: Awaited<ReturnType<typeof storedLines>>,
  amountPaid = doc.amountPaid,
): TotalsDocumentInput {
  return {
    currency: doc.currency,
    taxMode: doc.taxMode === "inclusive" ? "inclusive" : "exclusive",
    discount: doc.discount ?? null,
    shipping: doc.shipping,
    shippingTaxRateIds: doc.shippingTaxRateIds,
    lines: lines.map((l) => ({
      type: l.type as LineType,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      discount: l.discount ?? null,
      taxRateIds: l.taxRateIds,
    })),
    amountPaid,
  };
}

/**
 * Posts an issued document. Income per line: the line's account, else its saved item's, else the
 * default income account; shipping posts to the default income account. Returns the entry's id,
 * or null when the kind doesn't post or the document is worth nothing.
 */
async function postDocument(
  tx: Transaction,
  ctx: Ctx,
  doc: DocumentRow,
  lines: Awaited<ReturnType<typeof storedLines>>,
  totals: DocumentTotals,
  options: { counterAccountId: string; postAs: InvoiceDocumentKind },
): Promise<string | null> {
  if (documentKindInfo(options.postAs).posting === "none") return null;
  refuseMarketplace(doc, "posted");
  const income = await defaultIncomeAccount(tx, ctx.orgId);
  const itemIds = lines.map((l) => l.itemId).filter((id): id is string => Boolean(id));
  const items = itemIds.length
    ? await tx
        .select({ id: invoiceItems.id, accountId: invoiceItems.incomeAccountId })
        .from(invoiceItems)
        .where(inArray(invoiceItems.id, itemIds))
    : [];
  const itemAccount = new Map(items.map((i) => [i.id, i.accountId]));
  const rates = await taxRefsById(tx);

  const postingLines: PostingIncomeLine[] = [];
  lines.forEach((l, i) => {
    const net = totals.lines[i]?.net ?? "0";
    if (parseDecimal(net) === 0n) return;
    postingLines.push({
      accountId: l.accountId ?? (l.itemId ? itemAccount.get(l.itemId) : null) ?? income,
      net,
      taxRateIds: l.taxRateIds,
    });
  });
  if (parseDecimal(totals.shippingNet) !== 0n) {
    postingLines.push({
      accountId: income,
      net: totals.shippingNet,
      taxRateIds: doc.shippingTaxRateIds,
    });
  }
  const taxes = totals.taxes
    .filter((t) => parseDecimal(t.amount) !== 0n)
    .map((t) => {
      const rate = rates.get(t.id);
      if (!rate) throw new InvoicingError(`The tax rate ${t.name} wasn't found.`);
      return { taxRateId: t.id, accountId: rate.accountId, amount: t.amount };
    });

  const description = `${doc.numberText ?? documentKindInfo(doc.kind as InvoiceDocumentKind).label}`;
  const journal = documentPostingLines({
    kind: options.postAs,
    total: totals.total,
    lines: postingLines,
    taxes,
    counterAccountId: options.counterAccountId,
    description,
  });
  if (!journal.length) return null;
  const ledger = await ledgerFor(
    tx,
    journal.map((l) => l.accountId),
  );
  const prepared = prepareJournalEntry(
    {
      currency: doc.currency,
      baseCurrency: ctx.baseCurrency,
      fxRate: doc.fxRate ?? "1",
      lines: journal,
    },
    ledger,
  );
  if (!prepared.ok) {
    const lineError = Object.values(prepared.errors.lines ?? {})[0];
    throw new InvoicingError(
      `This couldn't be posted to your books: ${prepared.errors.fxRate ?? prepared.errors.form ?? lineError ?? "it doesn't balance"}`,
      prepared.errors.fxRate ? "fxRate" : undefined,
    );
  }
  const entry = await postJournalEntry(tx, {
    orgId: ctx.orgId,
    userId: ctx.userId,
    date: doc.issueDate,
    reference: doc.numberText,
    memo: description,
    source: "invoice",
    sourceId: doc.id,
    contactId: doc.contactId,
    entry: prepared.entry,
  });
  return entry.id;
}

export type IssueInput = Ctx & {
  documentId: string;
  /** The printed snapshot: seller, customer, brand (`DocumentData`). */
  data: Record<string, unknown>;
  /** Main-currency units per unit of the document's currency on the issue date. */
  fxRate: string;
  shareToken: string;
  /** A sales receipt: where the money went, and how it was paid. */
  paidInto?: { accountId: string; method: PaymentMethod } | null;
};

export type IssueResult = {
  document: DocumentRow;
  journalEntryId: string | null;
  /** A credit note applied to its invoice: how much came off it. */
  creditApplied: string | null;
};

/**
 * Issues a draft: gives it the next number in its kind's series, works its totals out again from
 * the stored lines, posts it (kinds that post), freezes the snapshot and records the event. A
 * sales receipt is paid at once into `paidInto`; a credit note comes off the invoice it relates
 * to. Fails with the field to fix when something is missing.
 */
export async function issueDocument(tx: Transaction, input: IssueInput): Promise<IssueResult> {
  const doc = await lockDocument(tx, input.documentId);
  refuseMarketplace(doc, "issued again");
  if (doc.status !== "draft") throw new InvoicingError("This document is already issued.");
  const kind = doc.kind as InvoiceDocumentKind;
  const info = documentKindInfo(kind);
  if (!doc.contactId) throw new InvoicingError("Choose a customer first.", "contactId");
  const lines = await storedLines(tx, doc.id);
  if (!lines.some((l) => l.description.trim() || parseDecimal(l.unitPrice) !== 0n)) {
    throw new InvoicingError("Add at least one line.", "lines");
  }
  const sameCurrency = doc.currency === input.baseCurrency;
  const fxRate = sameCurrency ? "1" : input.fxRate.trim();
  if (!sameCurrency && (!/^\d+(\.\d+)?$/.test(fxRate) || parseDecimal(fxRate, 10) <= 0n)) {
    throw new InvoicingError(
      `Enter how many ${input.baseCurrency} one ${doc.currency} is worth.`,
      "fxRate",
    );
  }
  if (info.posting === "paid" && !input.paidInto) {
    throw new InvoicingError("Choose the bank or cash account it was paid into.", "accountId");
  }

  const totals = await computeDocumentTotals(tx, totalsInput(doc, lines, "0"), {
    allowArchived: true,
  });
  // Keep the stored figures exactly as worked out now.
  await tx
    .update(documents)
    .set({ ...storedTotals(totals), fxRate })
    .where(eq(documents.id, doc.id));
  for (const [i, l] of lines.entries()) {
    await tx
      .update(documentLines)
      .set({ amount: totals.lines[i]?.amount ?? "0", net: totals.lines[i]?.net ?? "0" })
      .where(eq(documentLines.id, l.id));
  }

  const { number, prefix, suffix } = await nextDocumentNumber(tx, input.orgId, kind);
  const numberText = formatDocumentNumber(number, { prefix, suffix }, doc.issueDate);
  const numbered: DocumentRow = { ...doc, ...storedTotals(totals), fxRate, number, numberText };

  // A sales receipt into an account in the document's currency posts in one entry; into an
  // account in another currency it posts like an invoice and is paid straight away.
  let receipt: Awaited<ReturnType<typeof moneyAccount>> | null = null;
  if (info.posting === "paid" && input.paidInto) {
    receipt = await moneyAccount(tx, input.paidInto.accountId);
  }
  const receiptInOneEntry = Boolean(
    receipt && (receipt.currency === null || receipt.currency === doc.currency),
  );
  const receivable = await ensureSystemAccount(tx, input.orgId, "accounts_receivable");
  const journalEntryId = await postDocument(tx, input, numbered, lines, totals, {
    counterAccountId: receiptInOneEntry && receipt ? receipt.id : receivable,
    postAs: receipt && !receiptInOneEntry ? "invoice" : kind,
  });

  const issued = await markDocumentIssued(tx, {
    id: doc.id,
    userId: input.userId,
    number,
    numberText,
    data: input.data,
    fxRate,
    shareToken: input.shareToken,
    journalEntryId,
  });
  await addDocumentEvent(tx, {
    orgId: input.orgId,
    documentId: doc.id,
    type: "issued",
    userId: input.userId,
    data: { number: numberText, total: totals.total, journalEntryId },
  });

  let document = issued;
  if (receipt && input.paidInto && parseDecimal(totals.total) > 0n) {
    if (receiptInOneEntry) {
      await insertDocumentPayment(tx, {
        orgId: input.orgId,
        userId: input.userId,
        documentId: doc.id,
        amount: totals.total,
        paidOn: doc.issueDate,
        method: input.paidInto.method,
        accountId: receipt.id,
        fxRate,
        notes: "Paid when the receipt was issued.",
      });
      await setPaid(tx, input, issued, totals.total);
    } else {
      await recordDocumentPayment(tx, {
        ...input,
        documentId: doc.id,
        amount: totals.total,
        paidOn: doc.issueDate,
        method: input.paidInto.method,
        accountId: receipt.id,
        fxRate,
        notes: "Paid when the receipt was issued.",
      });
    }
    document = (await tx.select().from(documents).where(eq(documents.id, doc.id)))[0] ?? issued;
  }

  let creditApplied: string | null = null;
  if (kind === "credit_note" && doc.relatedDocumentId) {
    creditApplied = await applyCredit(tx, input, document, doc.relatedDocumentId);
  }
  return { document, journalEntryId, creditApplied };
}

async function setPaid(tx: Transaction, ctx: Ctx, doc: DocumentRow, paid: string) {
  const status = statusAfterPayment(
    doc.status as DocumentStatus,
    parseDecimal(doc.total),
    parseDecimal(paid),
    Boolean(doc.viewedAt),
    Boolean(doc.sentAt),
  );
  // A stored PDF stamped (or not) "Paid" no longer matches: it's printed again on next download.
  const restamp = status !== doc.status && (status === "paid" || doc.status === "paid");
  await tx
    .update(documents)
    .set({
      amountPaid: paid,
      status,
      paidAt: status === "paid" ? (doc.paidAt ?? new Date()) : null,
      updatedBy: ctx.userId,
      ...(restamp ? { storageKey: null, fileName: null } : {}),
    })
    .where(eq(documents.id, doc.id));
  return status;
}

/**
 * Works out what's been paid on a document again (payments and credits not removed) and sets
 * its status to match: paid, partly paid, or back to issued, sent or viewed.
 */
export async function refreshDocumentPaid(
  tx: Transaction,
  ctx: Ctx,
  documentId: string,
): Promise<{ status: DocumentStatus; paid: string }> {
  const doc = await lockDocument(tx, documentId);
  const all = await tx
    .select({ amount: documentPayments.amount })
    .from(documentPayments)
    .where(and(eq(documentPayments.documentId, documentId), isNull(documentPayments.voidedAt)));
  const paid = formatDecimal(all.reduce((s, p) => s + parseDecimal(p.amount), 0n));
  const current = doc.status as DocumentStatus;
  if (!isOpen(current) && current !== "paid") return { status: current, paid };
  const status = await setPaid(tx, ctx, doc, paid);
  return { status, paid };
}

/** Takes a credit note off the invoice it relates to: as much as is still owed on it. */
async function applyCredit(
  tx: Transaction,
  ctx: Ctx,
  creditNote: DocumentRow,
  invoiceId: string,
): Promise<string | null> {
  const invoice = await lockDocument(tx, invoiceId);
  if (!documentKindInfo(invoice.kind as InvoiceDocumentKind).payable) return null;
  if (!isOpen(invoice.status as DocumentStatus)) return null;
  if (invoice.currency !== creditNote.currency) return null;
  const owed = parseDecimal(invoice.total) - parseDecimal(invoice.amountPaid);
  const credit = parseDecimal(creditNote.total);
  const amount = owed < credit ? owed : credit;
  if (amount <= 0n) return null;
  const value = formatDecimal(amount);
  await insertDocumentPayment(tx, {
    orgId: ctx.orgId,
    userId: ctx.userId,
    documentId: invoice.id,
    amount: value,
    paidOn: creditNote.issueDate,
    method: "credit",
    creditDocumentId: creditNote.id,
    reference: creditNote.numberText,
  });
  const { status } = await refreshDocumentPaid(tx, ctx, invoice.id);
  await addDocumentEvent(tx, {
    orgId: ctx.orgId,
    documentId: invoice.id,
    type: "credited",
    userId: ctx.userId,
    data: { creditNote: creditNote.numberText, amount: value, status },
  });
  return value;
}

// ---------------------------------------------------------------------------------------------
// Payments

export type PaymentInput = Ctx & {
  documentId: string;
  /** In the document's currency. */
  amount: string;
  paidOn: string;
  method: PaymentMethod;
  /** The bank or cash account it went into. */
  accountId: string;
  /** Main-currency units per unit of the document's currency on the day paid. */
  fxRate?: string | null;
  reference?: string | null;
  notes?: string | null;
};

/** The receivable lines of some entries (not reversed), main currency, summed. */
async function receivableBaseOf(tx: Transaction, entryIds: string[], receivable: string) {
  if (!entryIds.length) return 0n;
  const rows = await tx
    .select({ base: journalLines.baseAmount })
    .from(journalLines)
    .innerJoin(journalEntries, eq(journalEntries.id, journalLines.journalEntryId))
    .where(
      and(
        inArray(journalLines.journalEntryId, entryIds),
        eq(journalLines.accountId, receivable),
        isNull(journalEntries.reversedByEntryId),
      ),
    );
  return rows.reduce((s, r) => s + parseDecimal(r.base), 0n);
}

/**
 * What's still on receivable for a document, in the main currency (entries not reversed): its
 * own entry, its payments' entries, and the share of each credit note applied to it (a credit
 * note posts its own entry, so its row here has none).
 */
async function receivableLeft(
  tx: Transaction,
  doc: DocumentRow,
  receivable: string,
  baseCurrency: string,
) {
  const payments = await tx
    .select({
      entryId: documentPayments.journalEntryId,
      amount: documentPayments.amount,
      creditDocumentId: documentPayments.creditDocumentId,
    })
    .from(documentPayments)
    .where(and(eq(documentPayments.documentId, doc.id), isNull(documentPayments.voidedAt)));
  const ids = [doc.journalEntryId, ...payments.map((p) => p.entryId)].filter((id): id is string =>
    Boolean(id),
  );
  let left = await receivableBaseOf(tx, ids, receivable);
  for (const p of payments) {
    if (!p.creditDocumentId) continue;
    const [credit] = await tx
      .select({ total: documents.total, journalEntryId: documents.journalEntryId })
      .from(documents)
      .where(eq(documents.id, p.creditDocumentId));
    if (!credit?.journalEntryId) continue;
    const creditBase = await receivableBaseOf(tx, [credit.journalEntryId], receivable);
    left += parseDecimal(
      appliedCreditReceivable({
        creditReceivableBase: formatDecimal(creditBase),
        applied: p.amount,
        creditTotal: credit.total,
        baseCurrency,
      }),
    );
  }
  return left;
}

/**
 * Records money received against an open invoice (or debit note, commercial or deposit
 * invoice): posts Dr bank, Cr receivable with any exchange difference, saves the payment and
 * moves the status on. Refuses more than is owed.
 */
export async function recordDocumentPayment(tx: Transaction, input: PaymentInput) {
  const doc = await lockDocument(tx, input.documentId);
  refuseMarketplace(doc, "given a payment");
  const kind = doc.kind as InvoiceDocumentKind;
  const info = documentKindInfo(kind);
  const paidFlow = info.posting === "paid";
  if (!info.payable && !paidFlow) {
    throw new InvoicingError(`A ${info.label.toLowerCase()} doesn't take payments.`);
  }
  if (!isOpen(doc.status as DocumentStatus)) {
    throw new InvoicingError(
      doc.status === "paid"
        ? "This is already paid in full."
        : "Only open documents take payments.",
    );
  }
  const decimals = minorUnits(doc.currency);
  const amountUnits = parseDecimal(input.amount);
  if (amountUnits <= 0n) throw new InvoicingError("Enter an amount above zero.", "amount");
  // Settling what's left within an early-payment window: the discount covers the rest.
  const early = parseDecimal(
    await earlyDiscountOnPayment(tx, doc, { amount: input.amount, paidOn: input.paidOn }),
  );
  const owed = parseDecimal(doc.total) - parseDecimal(doc.amountPaid) - early;
  if (amountUnits > owed) {
    throw new InvoicingError(
      `That's more than the ${formatDecimal(owed).replace(/\.?0+$/, "")} ${doc.currency} still owed.`,
      "amount",
    );
  }
  const step = 10n ** BigInt(4 - Math.min(decimals, 4));
  if (amountUnits % step !== 0n) {
    throw new InvoicingError(
      decimals === 0
        ? `${doc.currency} amounts have no decimals.`
        : `${doc.currency} amounts have at most ${decimals} decimals.`,
      "amount",
    );
  }
  if (input.paidOn < doc.issueDate) {
    throw new InvoicingError("The payment can't be before the document's date.", "paidOn");
  }

  const money = await moneyAccount(tx, input.accountId);
  if (early > 0n) {
    await postEarlyDiscount(tx, input, doc, {
      amount: formatDecimal(early),
      paidOn: input.paidOn,
      reference: input.reference ?? null,
    });
  }
  const receivable = await ensureSystemAccount(tx, input.orgId, "accounts_receivable");
  const sameCurrency = doc.currency === input.baseCurrency;
  const fxRate = sameCurrency ? "1" : input.fxRate?.trim() || doc.fxRate || "";
  if (!sameCurrency && !fxRate) {
    throw new InvoicingError(
      `Enter how many ${input.baseCurrency} one ${doc.currency} was worth on the day.`,
      "fxRate",
    );
  }
  const settles = amountUnits === owed;
  const receivableBase = settles
    ? formatDecimal(await receivableLeft(tx, doc, receivable, input.baseCurrency))
    : baseValue(input.amount, doc.fxRate, input.baseCurrency);
  const [gain, loss] = sameCurrency
    ? [receivable, receivable]
    : await Promise.all([
        ensureSystemAccount(tx, input.orgId, "fx_gain"),
        ensureSystemAccount(tx, input.orgId, "fx_loss"),
      ]);
  const posting = paymentPosting({
    documentCurrency: doc.currency,
    baseCurrency: input.baseCurrency,
    amount: input.amount,
    receivableBase,
    fxRate,
    money: { accountId: money.id, currency: money.currency },
    receivableAccountId: receivable,
    fxGainAccountId: gain,
    fxLossAccountId: loss,
    description: `Payment for ${doc.numberText ?? "a document"}`,
  });
  if (!posting.ok) throw new InvoicingError(posting.message, posting.field);
  const entry = await postJournalEntry(tx, {
    orgId: input.orgId,
    userId: input.userId,
    date: input.paidOn,
    reference: input.reference || doc.numberText,
    memo: `Payment for ${doc.numberText ?? "a document"}`,
    source: "invoice_payment",
    sourceId: doc.id,
    contactId: doc.contactId,
    entry: posting.entry,
  });
  const payment = await insertDocumentPayment(tx, {
    orgId: input.orgId,
    userId: input.userId,
    documentId: doc.id,
    amount: formatDecimal(amountUnits),
    paidOn: input.paidOn,
    method: input.method,
    accountId: money.id,
    fxRate,
    reference: input.reference ?? null,
    notes: input.notes ?? null,
    journalEntryId: entry.id,
  });
  const { status, paid } = await refreshDocumentPaid(tx, input, doc.id);
  await addDocumentEvent(tx, {
    orgId: input.orgId,
    documentId: doc.id,
    type: status === "paid" ? "paid" : "payment",
    userId: input.userId,
    data: {
      amount: payment.amount,
      method: input.method,
      paidOn: input.paidOn,
      exchangeDifference: posting.difference,
      ...(early > 0n ? { earlyDiscount: formatDecimal(early) } : {}),
    },
  });
  return {
    earlyDiscount: early > 0n ? formatDecimal(early) : null,
    payment,
    status,
    paid,
    journalEntryId: entry.id,
    exchangeDifference: posting.difference,
  };
}

/** Money actually received on a document: payments, not credit notes, discounts or bank fees. */
function isReceived(p: {
  amount: string;
  method: string;
  creditDocumentId: string | null;
  voidedAt: Date | null;
}): boolean {
  return (
    !p.voidedAt &&
    !p.creditDocumentId &&
    p.method !== "discount" &&
    p.method !== "bank_fee" &&
    parseDecimal(String(p.amount)) > 0n
  );
}

/**
 * Settles what's left on a part-paid invoice as bank fees: the customer paid in full, but banks
 * took some of it on the way (common on international wires). Posts Dr the chosen expense account
 * (e.g. Bank service charges), Cr Accounts receivable for the rest, dated the last payment's day
 * unless told otherwise, at that payment's rate, with any exchange difference like a payment's.
 * Saves a `bank_fee` payment row, so the invoice is paid; removing it puts the balance back.
 */
export async function settleRestAsBankFees(
  tx: Transaction,
  input: Ctx & { documentId: string; accountId: string; paidOn?: string | null },
) {
  const doc = await lockDocument(tx, input.documentId);
  refuseMarketplace(doc, "settled with bank fees");
  if (!documentKindInfo(doc.kind as InvoiceDocumentKind).payable) {
    throw new InvoicingError("Only invoices the customer pays can be settled with bank fees.");
  }
  if (!isOpen(doc.status as DocumentStatus)) {
    throw new InvoicingError(
      doc.status === "paid"
        ? "This is already paid in full."
        : "Only open documents take payments.",
    );
  }
  const owed = parseDecimal(doc.total) - parseDecimal(doc.amountPaid);
  if (owed <= 0n) throw new InvoicingError("Nothing is left to settle.");
  const received = (
    await tx
      .select({
        amount: documentPayments.amount,
        method: documentPayments.method,
        creditDocumentId: documentPayments.creditDocumentId,
        voidedAt: documentPayments.voidedAt,
        paidOn: documentPayments.paidOn,
        fxRate: documentPayments.fxRate,
      })
      .from(documentPayments)
      .where(eq(documentPayments.documentId, doc.id))
      .orderBy(asc(documentPayments.paidOn), asc(documentPayments.createdAt))
  ).filter((p) => isReceived({ ...p, amount: String(p.amount) }));
  const last = received.at(-1);
  if (!last) {
    throw new InvoicingError(
      "Record the payment that arrived first. Bank fees are what's missing from a payment.",
    );
  }
  const paidOn = input.paidOn || last.paidOn;
  if (paidOn < doc.issueDate) {
    throw new InvoicingError("The date can't be before the document's date.", "paidOn");
  }
  const [expense] = await tx
    .select({
      id: accounts.id,
      name: accounts.name,
      type: accounts.type,
      isArchived: accounts.isArchived,
    })
    .from(accounts)
    .where(eq(accounts.id, input.accountId));
  if (!expense) throw new InvoicingError("That account wasn't found.", "accountId");
  if (expense.isArchived) throw new InvoicingError(`${expense.name} is archived.`, "accountId");
  if (expense.type !== "expense") {
    throw new InvoicingError(
      "Choose an expense account, such as Bank service charges.",
      "accountId",
    );
  }

  const receivable = await ensureSystemAccount(tx, input.orgId, "accounts_receivable");
  const sameCurrency = doc.currency === input.baseCurrency;
  // At the rate the money arrived at: the fee came out of that payment.
  const fxRate = sameCurrency ? "1" : (last.fxRate ? String(last.fxRate) : doc.fxRate) || "";
  if (!sameCurrency && !fxRate) throw new InvoicingError("This document has no exchange rate.");
  const [gain, loss] = sameCurrency
    ? [receivable, receivable]
    : await Promise.all([
        ensureSystemAccount(tx, input.orgId, "fx_gain"),
        ensureSystemAccount(tx, input.orgId, "fx_loss"),
      ]);
  const amount = formatDecimal(owed);
  const memo = `Bank charges on the payment for ${doc.numberText ?? "a document"}`;
  const posting = paymentPosting({
    documentCurrency: doc.currency,
    baseCurrency: input.baseCurrency,
    amount,
    receivableBase: formatDecimal(await receivableLeft(tx, doc, receivable, input.baseCurrency)),
    fxRate,
    money: { accountId: expense.id, currency: doc.currency },
    receivableAccountId: receivable,
    fxGainAccountId: gain,
    fxLossAccountId: loss,
    description: memo,
  });
  if (!posting.ok) throw new InvoicingError(posting.message, posting.field);
  const entry = await postJournalEntry(tx, {
    orgId: input.orgId,
    userId: input.userId,
    date: paidOn,
    reference: doc.numberText,
    memo,
    source: "invoice_payment",
    sourceId: doc.id,
    contactId: doc.contactId,
    entry: posting.entry,
  });
  const payment = await insertDocumentPayment(tx, {
    orgId: input.orgId,
    userId: input.userId,
    documentId: doc.id,
    amount,
    paidOn,
    method: "bank_fee",
    accountId: expense.id,
    fxRate,
    reference: null,
    notes: `Taken by the banks on the way: booked to ${expense.name}.`,
    journalEntryId: entry.id,
  });
  const { status, paid } = await refreshDocumentPaid(tx, input, doc.id);
  await addDocumentEvent(tx, {
    orgId: input.orgId,
    documentId: doc.id,
    type: status === "paid" ? "paid" : "payment",
    userId: input.userId,
    data: {
      amount,
      method: "bank_fee",
      paidOn,
      account: expense.name,
      exchangeDifference: posting.difference,
    },
  });
  return { payment, status, paid, journalEntryId: entry.id, amount };
}

/** Removes a payment: reverses its entry and puts the amount back on the document. */
export async function removeDocumentPayment(tx: Transaction, input: Ctx & { paymentId: string }) {
  const [payment] = await tx
    .select()
    .from(documentPayments)
    .where(and(eq(documentPayments.id, input.paymentId), isNull(documentPayments.voidedAt)))
    .for("update");
  if (!payment) throw new InvoicingError("That payment wasn't found or is already removed.");
  if (payment.creditDocumentId) {
    throw new InvoicingError("This is a credit note. Void the credit note to take it off.");
  }
  if (payment.method === "discount") {
    throw new InvoicingError(
      "This is an early-payment discount. Remove the payment it came with and it goes too.",
    );
  }
  const [refund] = await tx
    .select({ id: documentPayments.id })
    .from(documentPayments)
    .where(
      and(eq(documentPayments.refundOfPaymentId, payment.id), isNull(documentPayments.voidedAt)),
    )
    .limit(1);
  if (refund) throw new InvoicingError("This payment has a refund. Remove the refund first.");
  if (payment.stripePaymentIntentId || (payment.refundOfPaymentId && payment.method === "stripe")) {
    throw new InvoicingError(
      "This came through Stripe. Refund it in your Stripe dashboard and the refund shows here by itself.",
    );
  }
  await undoPaymentEntry(tx, input, payment);
  await tx
    .update(documentPayments)
    .set({ voidedAt: new Date() })
    .where(eq(documentPayments.id, payment.id));
  // Money in removed: the document is no longer settled early, so its discount goes too.
  if (parseDecimal(payment.amount) > 0n) await removeEarlyDiscounts(tx, input, payment.documentId);
  // Credit paid back from a credit note leaves the credit note's own figures alone.
  const result =
    payment.isRefund && !payment.refundOfPaymentId
      ? { status: (await lockDocument(tx, payment.documentId)).status as DocumentStatus, paid: "0" }
      : await refreshDocumentPaid(tx, input, payment.documentId);
  await addDocumentEvent(tx, {
    orgId: input.orgId,
    documentId: payment.documentId,
    type: "payment_removed",
    userId: input.userId,
    data: { amount: payment.amount, paidOn: payment.paidOn },
  });
  return { documentId: payment.documentId, ...result };
}

// ---------------------------------------------------------------------------------------------
// Voiding

/**
 * Voids an issued document: reverses its entry and every payment's (on their own dates while
 * the period is open, else on the first open day), removes credits applied to or from it, and
 * marks it void with the reason.
 */
export async function voidDocument(
  tx: Transaction,
  input: Ctx & { documentId: string; reason: string | null },
): Promise<DocumentRow> {
  const doc = await lockDocument(tx, input.documentId);
  refuseMarketplace(doc, "voided");
  if (doc.status === "draft") throw new InvoicingError("A draft is deleted, not voided.");
  if (doc.status === "void") throw new InvoicingError("This document is already void.");

  const payments = await tx
    .select()
    .from(documentPayments)
    .where(and(eq(documentPayments.documentId, doc.id), isNull(documentPayments.voidedAt)));
  // Money taken through Stripe stays taken until it's refunded there; voiding here would undo
  // it in the books only. A payment refunded in full nets to zero and may be voided.
  const stripeNet = payments
    .filter((p) => p.stripePaymentIntentId || p.refundOfPaymentId)
    .reduce((sum, p) => sum + parseDecimal(p.amount), 0n);
  if (stripeNet > 0n) {
    throw new InvoicingError(
      "This was paid through Stripe. Refund it in Stripe first; the refund will be recorded here, and then you can void it.",
    );
  }
  for (const p of payments) await undoPaymentEntry(tx, input, p);
  if (payments.length) {
    await tx
      .update(documentPayments)
      .set({ voidedAt: new Date() })
      .where(and(eq(documentPayments.documentId, doc.id), isNull(documentPayments.voidedAt)));
  }
  // A credit note that came off other invoices: those invoices owe it again.
  const credits = await tx
    .select()
    .from(documentPayments)
    .where(and(eq(documentPayments.creditDocumentId, doc.id), isNull(documentPayments.voidedAt)));
  for (const c of credits) {
    await tx
      .update(documentPayments)
      .set({ voidedAt: new Date() })
      .where(eq(documentPayments.id, c.id));
    await refreshDocumentPaid(tx, input, c.documentId);
    await addDocumentEvent(tx, {
      orgId: input.orgId,
      documentId: c.documentId,
      type: "credit_removed",
      userId: input.userId,
      data: { creditNote: doc.numberText, amount: c.amount },
    });
  }
  if (doc.journalEntryId) await reverse(tx, input.orgId, input.userId, doc.journalEntryId);

  const [row] = await tx
    .update(documents)
    .set({
      status: "void",
      voidedAt: new Date(),
      amountPaid: "0",
      updatedBy: input.userId,
      // The stored PDF shows the old status; it's printed again on the next download.
      storageKey: null,
      fileName: null,
    })
    .where(eq(documents.id, doc.id))
    .returning();
  await addDocumentEvent(tx, {
    orgId: input.orgId,
    documentId: doc.id,
    type: "voided",
    userId: input.userId,
    data: { reason: input.reason, payments: payments.length },
  });
  if (!row) throw new InvoicingError("That document wasn't found.");
  return row;
}

// ---------------------------------------------------------------------------------------------
// Overview and customers

const OPEN_STATUSES = ["issued", "sent", "viewed", "partly_paid"] as const;
const PAYABLE_KINDS = (
  ["invoice", "debit_note", "commercial_invoice", "deposit_invoice"] as const
).filter((k) => documentKindInfo(k).payable);

/** What's owed in the main currency: each open document's balance at its own rate. */
const balanceBase = sql<string>`coalesce(sum(round((${documents.total} - ${documents.amountPaid}) * coalesce(${documents.fxRate}, 1), 4)), 0)::text`;

export type InvoicingOverview = {
  outstanding: { amount: string; count: number };
  overdue: { amount: string; count: number };
  paidThisMonth: { amount: string; count: number };
  drafts: number;
  openQuotes: { amount: string; count: number };
};

/** The Overview's figures, in the main currency. `monthStart` is the first day of this month. */
export async function invoicingOverview(
  tx: Transaction,
  input: { today: string; monthStart: string },
): Promise<InvoicingOverview> {
  const open = and(
    inArray(documents.kind, [...PAYABLE_KINDS]),
    inArray(documents.status, [...OPEN_STATUSES]),
  );
  const [outstanding] = await tx
    .select({ amount: balanceBase, count: sql<number>`count(*)::int` })
    .from(documents)
    .where(open);
  const [overdue] = await tx
    .select({ amount: balanceBase, count: sql<number>`count(*)::int` })
    .from(documents)
    .where(and(open, lt(documents.dueDate, input.today)));
  const [paid] = await tx
    .select({
      amount: sql<string>`coalesce(sum(round(${documentPayments.amount} * coalesce(${documentPayments.fxRate}, ${documents.fxRate}, 1), 4)), 0)::text`,
      count: sql<number>`count(*)::int`,
    })
    .from(documentPayments)
    .innerJoin(documents, eq(documents.id, documentPayments.documentId))
    .where(
      and(
        isNull(documentPayments.voidedAt),
        isNull(documentPayments.creditDocumentId),
        gte(documentPayments.paidOn, input.monthStart),
        lte(documentPayments.paidOn, input.today),
      ),
    );
  const [drafts] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(documents)
    .where(eq(documents.status, "draft"));
  const [quotes] = await tx
    .select({
      amount: sql<string>`coalesce(sum(round(${documents.total} * coalesce(${documents.fxRate}, 1), 4)), 0)::text`,
      count: sql<number>`count(*)::int`,
    })
    .from(documents)
    .where(and(eq(documents.kind, "quote"), inArray(documents.status, [...OPEN_STATUSES])));
  return {
    outstanding: { amount: outstanding?.amount ?? "0", count: Number(outstanding?.count ?? 0) },
    overdue: { amount: overdue?.amount ?? "0", count: Number(overdue?.count ?? 0) },
    paidThisMonth: { amount: paid?.amount ?? "0", count: Number(paid?.count ?? 0) },
    drafts: Number(drafts?.count ?? 0),
    openQuotes: { amount: quotes?.amount ?? "0", count: Number(quotes?.count ?? 0) },
  };
}

export type InvoicingActivity = {
  id: string;
  type: string;
  at: Date;
  data: Record<string, unknown>;
  documentId: string;
  kind: string;
  numberText: string | null;
  currency: string;
  total: string;
  contactName: string | null;
};

/** The latest things that happened to any document, newest first. */
export async function recentInvoicingActivity(
  tx: Transaction,
  limit = 8,
): Promise<InvoicingActivity[]> {
  return tx
    .select({
      id: documentEvents.id,
      type: documentEvents.type,
      at: documentEvents.at,
      data: documentEvents.data,
      documentId: documents.id,
      kind: documents.kind,
      numberText: documents.numberText,
      currency: documents.currency,
      total: documents.total,
      contactName: contacts.name,
    })
    .from(documentEvents)
    .innerJoin(documents, eq(documents.id, documentEvents.documentId))
    .leftJoin(contacts, eq(contacts.id, documents.contactId))
    .orderBy(desc(documentEvents.at))
    .limit(limit);
}

export type CustomerBalance = {
  contactId: string;
  open: number;
  overdue: number;
  /** What they owe, in the main currency. */
  balance: string;
  documents: number;
  lastIssued: string | null;
};

/** Per customer: open and overdue documents, what they owe and their last document's date. */
export async function customerBalances(
  tx: Transaction,
  today: string,
  contactId?: string,
): Promise<Map<string, CustomerBalance>> {
  const isOpenPayable = sql`${documents.kind} in (${sql.join(
    PAYABLE_KINDS.map((k) => sql`${k}`),
    sql`, `,
  )}) and ${documents.status} in ('issued', 'sent', 'viewed', 'partly_paid')`;
  const rows = await tx
    .select({
      contactId: documents.contactId,
      open: sql<number>`count(*) filter (where ${isOpenPayable})::int`,
      overdue: sql<number>`count(*) filter (where ${isOpenPayable} and ${documents.dueDate} < ${today})::int`,
      balance: sql<string>`coalesce(sum(round((${documents.total} - ${documents.amountPaid}) * coalesce(${documents.fxRate}, 1), 4)) filter (where ${isOpenPayable}), 0)::text`,
      documents: sql<number>`count(*) filter (where ${documents.status} <> 'draft')::int`,
      lastIssued: sql<
        string | null
      >`max(${documents.issueDate}) filter (where ${documents.status} <> 'draft')`,
    })
    .from(documents)
    .where(contactId ? eq(documents.contactId, contactId) : isNotNull(documents.contactId))
    .groupBy(documents.contactId);
  return new Map(
    rows
      .filter((r): r is typeof r & { contactId: string } => Boolean(r.contactId))
      .map((r) => [
        r.contactId,
        {
          contactId: r.contactId,
          open: Number(r.open),
          overdue: Number(r.overdue),
          balance: r.balance,
          documents: Number(r.documents),
          lastIssued: r.lastIssued,
        },
      ]),
  );
}

// ---------------------------------------------------------------------------------------------
// Customers and accounts for the screens

/**
 * Finds a customer by name (case aside) or adds one. A vendor with that name becomes "both", so
 * the same company can be bought from and sold to.
 */
export async function addCustomer(
  tx: Transaction,
  input: {
    orgId: string;
    userId: string | null;
    name: string;
    kind?: "person" | "business" | null;
    contactName?: string | null;
    email?: string | null;
    address?: string | null;
    taxNumber?: string | null;
  },
): Promise<{ id: string; name: string; created: boolean }> {
  const name = input.name.trim();
  if (!name) throw new InvoicingError("Enter the customer's name.", "name");
  const [found] = await tx
    .select({ id: contacts.id, name: contacts.name, type: contacts.type, email: contacts.email })
    .from(contacts)
    .where(sql`lower(${contacts.name}) = lower(${name})`)
    .orderBy(sql`case ${contacts.type} when 'customer' then 0 when 'both' then 1 else 2 end`)
    .limit(1);
  if (found) {
    await tx
      .update(contacts)
      .set({
        isArchived: false,
        type: found.type === "vendor" ? "both" : found.type,
        ...(input.email && !found.email ? { email: input.email } : {}),
      })
      .where(eq(contacts.id, found.id));
    return { id: found.id, name: found.name, created: false };
  }
  const [created] = await tx
    .insert(contacts)
    .values({
      organizationId: input.orgId,
      type: "customer",
      name,
      kind: input.kind ?? null,
      contactName: input.kind === "business" ? (input.contactName ?? null) : null,
      email: input.email ?? null,
      address: input.address ?? null,
      taxNumber: input.taxNumber ?? null,
      createdBy: input.userId,
    })
    .returning({ id: contacts.id, name: contacts.name });
  if (!created) throw new InvoicingError("The customer wasn't saved.", "name");
  return { ...created, created: true };
}

/** Finds a customer by email (case aside), for agents that know only the email. */
export async function findCustomerByEmail(
  tx: Transaction,
  email: string,
): Promise<{ id: string; name: string } | null> {
  const [row] = await tx
    .select({ id: contacts.id, name: contacts.name })
    .from(contacts)
    .where(sql`lower(${contacts.email}) = lower(${email.trim()})`)
    .orderBy(sql`case ${contacts.type} when 'customer' then 0 when 'both' then 1 else 2 end`)
    .limit(1);
  return row ?? null;
}

export type InvoicingAccountOption = {
  id: string;
  name: string;
  code: string | null;
  currency: string | null;
};

/**
 * Accounts the Invoicing screens choose from: where money is received (bank, cash, money in
 * transit) and the income accounts lines can be credited to.
 */
export async function invoicingAccountOptions(tx: Transaction): Promise<{
  money: InvoicingAccountOption[];
  income: InvoicingAccountOption[];
  expense: InvoicingAccountOption[];
}> {
  const rows = await tx
    .select({
      id: accounts.id,
      name: accounts.name,
      code: accounts.code,
      currency: accounts.currency,
      type: accounts.type,
      subtype: accounts.subtype,
    })
    .from(accounts)
    .where(eq(accounts.isArchived, false))
    .orderBy(asc(accounts.code), asc(accounts.name));
  const pick = ({ id, name, code, currency }: (typeof rows)[number]) => ({
    id,
    name,
    code,
    currency,
  });
  return {
    money: rows
      .filter((a) => a.subtype === "cash_bank" || a.subtype === "money_in_transit")
      .map(pick),
    income: rows.filter((a) => a.type === "income").map(pick),
    expense: rows.filter((a) => a.type === "expense").map(pick),
  };
}

/** Fixes a draft's template before it's issued, so the printout never changes later. */
export async function freezeDraftTemplate(
  tx: Transaction,
  id: string,
  template: { builtinTemplate: string | null; templateId: string | null },
): Promise<void> {
  await tx
    .update(documents)
    .set(template)
    .where(and(eq(documents.id, id), eq(documents.status, "draft")));
}

/** Customers (and contacts that are both) with what a document prints about them. */
export async function customerParties(tx: Transaction): Promise<
  {
    id: string;
    name: string;
    type: string;
    email: string | null;
    phone: string | null;
    address: string | null;
    taxNumber: string | null;
    contactName: string | null;
  }[]
> {
  return tx
    .select({
      id: contacts.id,
      name: contacts.name,
      type: contacts.type,
      contactName: contacts.contactName,
      email: contacts.email,
      phone: contacts.phone,
      address: contacts.address,
      taxNumber: contacts.taxNumber,
    })
    .from(contacts)
    .where(eq(contacts.isArchived, false))
    .orderBy(asc(sql`lower(${contacts.name})`));
}
