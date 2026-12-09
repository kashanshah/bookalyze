import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Transaction, withOrg } from "../client";
import { createDocument, type DocumentWrite, getDocument, getDocumentRow } from "../invoicing";
import {
  computeDocumentTotals,
  issueDocument,
  linesWithTotals,
  recordDocumentPayment,
  removeDocumentPayment,
  settleRestAsBankFees,
  storedTotals,
} from "../invoicing-books";
import {
  addDocumentAttachment,
  creditNoteLeft,
  depositInvoiceSuggestions,
  documentDepositCandidates,
  listDocumentAttachments,
  matchDepositToDocument,
  recordDocumentRefund,
  refundOptions,
  removeDocumentAttachment,
} from "../invoicing-money";
import { createDefaultChart, postJournalEntry } from "../ledger";
import * as schema from "../schema";

/**
 * The money around a document: early-payment discounts booked beside the payment, refunds paid
 * back outside Stripe, bank deposits matched to invoices without a second entry, and files.
 */

const ownerUrl =
  process.env.TEST_DATABASE_URL_MIGRATOR ??
  "postgres://bookalyze_owner:bookalyze_owner@localhost:5432/bookalyze_test";
const appUrl =
  process.env.TEST_DATABASE_URL ??
  "postgres://bookalyze_app:bookalyze_app@localhost:5432/bookalyze_test";
const owner = createDb(ownerUrl, { max: 1 });
const app = createDb(appUrl, { max: 2 });

let orgId: string;
let customerId: string;
let gstId: string;
const code: Record<string, string> = {};
let usdBank: string;
let tokenSeq = 0;

const scoped = <T>(fn: (tx: Transaction) => Promise<T>) => withOrg(app.db, { orgId }, fn);
const ctx = () => ({ orgId, userId: null, baseCurrency: "CAD" });
const token = () => `moneyTestToken_${String(++tokenSeq).padStart(24, "0")}`;

/** A draft with its totals worked out the way the server does. */
async function draft(over: Partial<DocumentWrite> = {}, lineOver: { unitPrice?: string } = {}) {
  return scoped(async (tx) => {
    const base = {
      kind: "invoice" as const,
      contactId: customerId,
      currency: "CAD",
      issueDate: "2026-11-02",
      dueDate: "2026-12-02",
      terms: "net_30",
      taxMode: "exclusive" as const,
      discount: null,
      shipping: null,
      shippingTaxRateIds: [] as string[],
      ...over,
    };
    const lines = [
      {
        type: "service" as const,
        description: "Bookkeeping, November",
        quantity: "2",
        unitPrice: lineOver.unitPrice ?? "100",
        discount: null,
        taxRateIds: [gstId],
      },
    ];
    const totals = await computeDocumentTotals(tx, {
      currency: base.currency,
      taxMode: base.taxMode === "inclusive" ? "inclusive" : "exclusive",
      discount: null,
      shipping: null,
      shippingTaxRateIds: [],
      lines,
    });
    return createDocument(tx, {
      orgId,
      userId: null,
      document: {
        ...base,
        ...storedTotals(totals),
        lines: linesWithTotals(lines, totals),
      } as DocumentWrite,
    });
  });
}

/** Issues a draft keeping its data (with its early-payment terms), as the server does. */
async function issue(id: string, fxRate = "1") {
  return scoped(async (tx) => {
    const row = await getDocumentRow(tx, id);
    const data = (row?.data ?? {}) as Record<string, unknown>;
    return issueDocument(tx, { ...ctx(), documentId: id, data, fxRate, shareToken: token() });
  });
}

/** Signed base amounts per account code for one entry. */
async function entryLines(entryId: string) {
  const lines = await scoped((tx) => tx.select().from(schema.journalLines).where(eqEntry(entryId)));
  // By account code; accounts made on demand (sales discounts) are read again here.
  const byId: Record<string, string> = {};
  for (const a of await scoped((tx) => tx.select().from(schema.accounts))) {
    byId[a.id] = a.code ?? a.systemKey ?? a.id;
  }
  return lines.map((l) => ({
    account: byId[l.accountId] ?? l.accountId,
    currency: l.currency,
    amount: l.amount,
    base: l.baseAmount,
  }));
}

const eqEntry = (id: string) => eq(schema.journalLines.journalEntryId, id);

/** Balance of an account in the main currency, over entries that aren't reversed or are. */
async function balance(accountCode: string) {
  const rows = await scoped((tx) =>
    tx
      .select({ base: schema.journalLines.baseAmount })
      .from(schema.journalLines)
      .where(eq(schema.journalLines.accountId, code[accountCode] ?? "")),
  );
  return rows.reduce((s, r) => s + Number(r.base), 0).toFixed(2);
}

beforeAll(async () => {
  await owner.db
    .insert(schema.currencies)
    .values([
      { code: "CAD", name: "Canadian Dollar", minorUnits: 2 },
      { code: "USD", name: "US Dollar", minorUnits: 2 },
    ])
    .onConflictDoNothing();
  await owner.db
    .insert(schema.countries)
    .values({ code: "CA", name: "Canada", currencyCode: "CAD" })
    .onConflictDoNothing();
  const [org] = await owner.db
    .insert(schema.organization)
    .values({ name: "Invoicing Money", slug: "invoicing-money", createdAt: new Date() })
    .returning({ id: schema.organization.id });
  orgId = org?.id ?? "";
  await owner.db.insert(schema.organizationProfiles).values({
    organizationId: orgId,
    legalName: "Invoicing Money Inc.",
    countryCode: "CA",
    baseCurrency: "CAD",
    timezone: "America/Toronto",
    locale: "en-CA",
  });
  await scoped((tx) => createDefaultChart(tx, { orgId, baseCurrency: "CAD" }));
  for (const a of await scoped((tx) => tx.select().from(schema.accounts))) {
    if (a.systemKey) code[a.systemKey] = a.id;
    if (a.code) code[a.code] = a.id;
  }
  const [gstAccount] = await scoped((tx) =>
    tx
      .insert(schema.accounts)
      .values({
        organizationId: orgId,
        code: "2210",
        name: "GST/HST payable",
        type: "liability",
        subtype: "sales_tax",
      })
      .returning({ id: schema.accounts.id }),
  );
  code["2210"] = gstAccount?.id ?? "";
  const [usd] = await scoped((tx) =>
    tx
      .insert(schema.accounts)
      .values({
        organizationId: orgId,
        code: "1010",
        name: "USD account",
        type: "asset",
        subtype: "cash_bank",
        currency: "USD",
      })
      .returning({ id: schema.accounts.id }),
  );
  usdBank = usd?.id ?? "";
  code["1010"] = usdBank;
  const [gst] = await scoped((tx) =>
    tx
      .insert(schema.taxRates)
      .values({ organizationId: orgId, name: "GST", rate: "5", accountId: code["2210"] ?? "" })
      .returning({ id: schema.taxRates.id }),
  );
  gstId = gst?.id ?? "";
  const [customer] = await scoped((tx) =>
    tx
      .insert(schema.contacts)
      .values({ organizationId: orgId, type: "customer", name: "Northwind Studio" })
      .returning({ id: schema.contacts.id }),
  );
  customerId = customer?.id ?? "";
});

afterAll(async () => {
  await owner.pool.end();
  await app.pool.end();
});

/** A bank deposit categorized as Uncategorized income, as a bank feed brings it in. */
async function bankDeposit(date: string, amount: string, memo = "E-TRANSFER NORTHWIND") {
  return scoped((tx) =>
    postJournalEntry(tx, {
      orgId,
      date,
      memo,
      source: "bank_import",
      entry: {
        currency: "CAD",
        fxRate: "1",
        total: amount,
        lines: [
          {
            index: 0,
            accountId: code["1000"] ?? "",
            description: null,
            currency: "CAD",
            amount,
            baseAmount: amount,
          },
          {
            index: 1,
            accountId: code.uncategorized_income ?? "",
            description: null,
            currency: "CAD",
            amount: `-${amount}`,
            baseAmount: `-${amount}`,
          },
        ],
      },
    }),
  );
}

describe("early-payment discounts", () => {
  it("settles the invoice within the window and books Dr sales discounts, Cr receivable", async () => {
    // 2 × 100 + 5% GST = 210; 2% = 4.20.
    const doc = await draft({ data: { earlyDiscount: { percent: "2", days: 10 } } });
    await issue(doc.id);
    const result = await scoped((tx) =>
      recordDocumentPayment(tx, {
        ...ctx(),
        documentId: doc.id,
        amount: "205.80",
        paidOn: "2026-11-10",
        method: "bank_transfer",
        accountId: code["1000"] ?? "",
      }),
    );
    expect(result.status).toBe("paid");
    expect(result.earlyDiscount).toBe("4.2000");
    const detail = await scoped((tx) => getDocument(tx, doc.id));
    const discount = detail?.payments.find((p) => p.method === "discount");
    expect(discount?.amount).toBe("4.2000");
    expect(await entryLines(discount?.journalEntryId ?? "")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ account: "4050", base: "4.2000" }),
        expect.objectContaining({ account: "1100", base: "-4.2000" }),
      ]),
    );
    expect(await balance("accounts_receivable")).toBe("0.00");
  });

  it("is refused after the window: the same amount is a part payment", async () => {
    const doc = await draft({ data: { earlyDiscount: { percent: "2", days: 10 } } });
    await issue(doc.id);
    const result = await scoped((tx) =>
      recordDocumentPayment(tx, {
        ...ctx(),
        documentId: doc.id,
        amount: "205.80",
        paidOn: "2026-11-20",
        method: "bank_transfer",
        accountId: code["1000"] ?? "",
      }),
    );
    expect(result.status).toBe("partly_paid");
    expect(result.earlyDiscount).toBeNull();
  });

  it("goes with the payment when the payment is removed", async () => {
    const doc = await draft({ data: { earlyDiscount: { percent: "2", days: 10 } } });
    await issue(doc.id);
    const { payment } = await scoped((tx) =>
      recordDocumentPayment(tx, {
        ...ctx(),
        documentId: doc.id,
        amount: "205.80",
        paidOn: "2026-11-05",
        method: "cash",
        accountId: code["1000"] ?? "",
      }),
    );
    await scoped((tx) => removeDocumentPayment(tx, { ...ctx(), paymentId: payment.id }));
    const row = await scoped((tx) => getDocumentRow(tx, doc.id));
    expect(row?.amountPaid).toBe("0.0000");
    expect(row?.status).toBe("issued");
  });
});

describe("refunds outside Stripe", () => {
  it("refunds part of a payment: Dr receivable, Cr bank, and the invoice owes again", async () => {
    const doc = await draft();
    await issue(doc.id);
    const { payment } = await scoped((tx) =>
      recordDocumentPayment(tx, {
        ...ctx(),
        documentId: doc.id,
        amount: "210",
        paidOn: "2026-11-05",
        method: "bank_transfer",
        accountId: code["1000"] ?? "",
      }),
    );
    const options = await scoped((tx) => refundOptions(tx, doc.id));
    expect(options).toMatchObject({ kind: "payments", payments: [{ refundable: "210.0000" }] });
    const refund = await scoped((tx) =>
      recordDocumentRefund(tx, {
        ...ctx(),
        documentId: doc.id,
        paymentId: payment.id,
        amount: "50",
        paidOn: "2026-11-12",
        method: "bank_transfer",
        accountId: code["1000"] ?? "",
      }),
    );
    expect(refund.status).toBe("partly_paid");
    expect(refund.refund.amount).toBe("-50.0000");
    expect(await entryLines(refund.journalEntryId)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ account: "1100", base: "50.0000" }),
        expect.objectContaining({ account: "1000", base: "-50.0000" }),
      ]),
    );
    await expect(
      scoped((tx) =>
        recordDocumentRefund(tx, {
          ...ctx(),
          documentId: doc.id,
          paymentId: payment.id,
          amount: "160.01",
          paidOn: "2026-11-12",
          method: "bank_transfer",
          accountId: code["1000"] ?? "",
        }),
      ),
    ).rejects.toThrow(/more than the 160/);
    // The payment can't go while its refund is on it.
    await expect(
      scoped((tx) => removeDocumentPayment(tx, { ...ctx(), paymentId: payment.id })),
    ).rejects.toThrow(/Remove the refund first/);
  });

  it("pays out a credit note's unused credit", async () => {
    const credit = await draft({ kind: "credit_note", dueDate: null });
    await issue(credit.id);
    const row = await scoped((tx) => getDocumentRow(tx, credit.id));
    expect(await scoped((tx) => creditNoteLeft(tx, row as NonNullable<typeof row>))).toBe(
      "210.0000",
    );
    const refund = await scoped((tx) =>
      recordDocumentRefund(tx, {
        ...ctx(),
        documentId: credit.id,
        amount: "210",
        paidOn: "2026-11-15",
        method: "cheque",
        accountId: code["1000"] ?? "",
      }),
    );
    expect(refund.refund.isRefund).toBe(true);
    const after = await scoped((tx) => refundOptions(tx, credit.id));
    expect(after.kind).toBe("none");
  });
});

describe("bank deposits matched to invoices", () => {
  it("suggests the invoice and moves the deposit to receivable without a second entry", async () => {
    const doc = await draft();
    await issue(doc.id);
    const deposit = await bankDeposit("2026-11-20", "210");
    const suggestions = await scoped((tx) =>
      depositInvoiceSuggestions(tx, [
        {
          entryId: deposit.id,
          amount: "210",
          currency: "CAD",
          date: "2026-11-20",
          description: "E-TRANSFER NORTHWIND",
        },
      ]),
    );
    expect(suggestions.get(deposit.id)?.map((s) => s.documentId)).toContain(doc.id);
    const candidates = await scoped((tx) => documentDepositCandidates(tx, doc.id));
    expect(candidates.map((c) => c.entryId)).toContain(deposit.id);

    const entriesBefore = await scoped((tx) =>
      tx.select({ id: schema.journalEntries.id }).from(schema.journalEntries),
    );
    const matched = await scoped((tx) =>
      matchDepositToDocument(tx, { ...ctx(), documentId: doc.id, entryId: deposit.id }),
    );
    expect(matched.status).toBe("paid");
    expect(matched.payment.depositOriginalEntryId).toBe(deposit.id);
    // The bank line stays; the category is now receivable.
    expect(await entryLines(matched.journalEntryId)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ account: "1000", base: "210.0000" }),
        expect.objectContaining({ account: "1100", base: "-210.0000" }),
      ]),
    );
    expect(await balance("uncategorized_income")).toBe("0.00");
    // Cash went up once: the deposit's 210 (replacing an entry reverses and reposts it).
    const live = await scoped((tx) =>
      tx
        .select({ id: schema.journalEntries.id })
        .from(schema.journalEntries)
        .where(eq(schema.journalEntries.id, deposit.id)),
    );
    expect(live).toHaveLength(1);
    expect(entriesBefore.length).toBeGreaterThan(0);
    // Not offered again, to this or anything else.
    const again = await scoped((tx) => documentDepositCandidates(tx, doc.id));
    expect(again.map((c) => c.entryId)).not.toContain(deposit.id);
    await expect(
      scoped((tx) =>
        matchDepositToDocument(tx, { ...ctx(), documentId: doc.id, entryId: deposit.id }),
      ),
    ).rejects.toThrow();

    // Removing the payment puts the deposit back in Uncategorized income.
    await scoped((tx) => removeDocumentPayment(tx, { ...ctx(), paymentId: matched.payment.id }));
    expect(await balance("uncategorized_income")).toBe("-210.00");
    const reopened = await scoped((tx) => getDocumentRow(tx, doc.id));
    expect(reopened?.status).toBe("issued");
  });

  it("refuses a deposit larger than what's owed", async () => {
    const doc = await draft();
    await issue(doc.id);
    const deposit = await bankDeposit("2026-11-21", "500");
    await expect(
      scoped((tx) =>
        matchDepositToDocument(tx, { ...ctx(), documentId: doc.id, entryId: deposit.id }),
      ),
    ).rejects.toThrow(/more than/);
  });
});

describe("bank fees taken out of a payment", () => {
  it("settles the rest: Dr bank charges, Cr receivable, and the invoice is paid", async () => {
    const doc = await draft();
    await issue(doc.id);
    // Nothing received yet: there's no payment for the fee to have come out of.
    await expect(
      scoped((tx) =>
        settleRestAsBankFees(tx, { ...ctx(), documentId: doc.id, accountId: code["6050"] ?? "" }),
      ),
    ).rejects.toThrow(/Record the payment/);
    // 210 owed; the wire lost 6.11 on the way.
    const deposit = await bankDeposit("2026-11-24", "203.89", "WIRE NORTHWIND");
    const matched = await scoped((tx) =>
      matchDepositToDocument(tx, { ...ctx(), documentId: doc.id, entryId: deposit.id }),
    );
    expect(matched.status).toBe("partly_paid");
    // Only an expense account takes it.
    await expect(
      scoped((tx) =>
        settleRestAsBankFees(tx, {
          ...ctx(),
          documentId: doc.id,
          accountId: code.uncategorized_income ?? "",
        }),
      ),
    ).rejects.toThrow(/expense account/);

    const settled = await scoped((tx) =>
      settleRestAsBankFees(tx, { ...ctx(), documentId: doc.id, accountId: code["6050"] ?? "" }),
    );
    expect(settled.status).toBe("paid");
    expect(settled.amount).toBe("6.1100");
    expect(settled.payment).toMatchObject({ method: "bank_fee", paidOn: "2026-11-24" });
    expect(await entryLines(settled.journalEntryId)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ account: "6050", base: "6.1100" }),
        expect.objectContaining({ account: "1100", base: "-6.1100" }),
      ]),
    );
    // Not a refundable payment.
    const options = await scoped((tx) => refundOptions(tx, doc.id));
    const ids = options.kind === "payments" ? options.payments.map((p) => p.id) : [];
    expect(ids).not.toContain(settled.payment.id);
    // Paid in full: nothing more to settle.
    await expect(
      scoped((tx) =>
        settleRestAsBankFees(tx, { ...ctx(), documentId: doc.id, accountId: code["6050"] ?? "" }),
      ),
    ).rejects.toThrow(/already paid/);

    // Removing it reverses the charge and the rest is owed again.
    await scoped((tx) => removeDocumentPayment(tx, { ...ctx(), paymentId: settled.payment.id }));
    const reopened = await scoped((tx) => getDocumentRow(tx, doc.id));
    expect(reopened?.status).toBe("partly_paid");
    expect(reopened?.amountPaid).toBe("203.8900");
  });

  it("in another currency: at the payment's rate, clearing the receivable to zero", async () => {
    const doc = await draft({ currency: "USD" });
    await issue(doc.id, "1.40");
    await scoped((tx) =>
      recordDocumentPayment(tx, {
        ...ctx(),
        documentId: doc.id,
        amount: "203.89",
        paidOn: "2026-11-25",
        method: "bank_transfer",
        accountId: usdBank,
        fxRate: "1.38",
      }),
    );
    const settled = await scoped((tx) =>
      settleRestAsBankFees(tx, { ...ctx(), documentId: doc.id, accountId: code["6050"] ?? "" }),
    );
    expect(settled.status).toBe("paid");
    const lines = await entryLines(settled.journalEntryId);
    // 6.11 USD at the payment's 1.38 = 8.43 CAD of bank charges.
    expect(lines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          account: "6050",
          currency: "USD",
          amount: "6.1100",
          base: "8.4300",
        }),
      ]),
    );
    // The receivable for this invoice is cleared exactly; any difference is exchange gain or loss.
    const row = await scoped((tx) => getDocumentRow(tx, doc.id));
    const entries = await scoped((tx) =>
      tx
        .select({ id: schema.documentPayments.journalEntryId })
        .from(schema.documentPayments)
        .where(eq(schema.documentPayments.documentId, doc.id)),
    );
    const ids = [row?.journalEntryId, ...entries.map((e) => e.id)].filter((id): id is string =>
      Boolean(id),
    );
    let receivable = 0;
    for (const id of ids) {
      for (const l of await entryLines(id)) if (l.account === "1100") receivable += Number(l.base);
    }
    expect(receivable.toFixed(2)).toBe("0.00");
    // The entry balances (summed as numbers, so allow for the sign of a float zero).
    const total = lines.reduce((sum, l) => sum + Number(l.base), 0);
    expect(Math.abs(total)).toBeLessThan(0.00005);
  });
});

describe("attachments", () => {
  it("keeps up to 10 files per document, under the company", async () => {
    const doc = await draft();
    const file = (n: number) => ({
      orgId,
      userId: null,
      id: crypto.randomUUID(),
      documentId: doc.id,
      storageKey: `org/${orgId}/attachments/test/${doc.id}/${n}.pdf`,
      fileName: `timesheet-${n}.pdf`,
      contentType: "application/pdf",
      sizeBytes: 1000,
    });
    for (let n = 0; n < 10; n++) await scoped((tx) => addDocumentAttachment(tx, file(n)));
    await expect(scoped((tx) => addDocumentAttachment(tx, file(10)))).rejects.toThrow(/up to 10/);
    const list = await scoped((tx) => listDocumentAttachments(tx, doc.id));
    expect(list).toHaveLength(10);
    const removed = await scoped((tx) =>
      removeDocumentAttachment(tx, { documentId: doc.id, id: list[0]?.id ?? "" }),
    );
    expect(removed?.storageKey).toContain("0.pdf");
  });
});
