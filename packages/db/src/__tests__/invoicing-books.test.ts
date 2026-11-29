import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Transaction, withOrg } from "../client";
import { createDocument, type DocumentWrite, getDocument } from "../invoicing";
import {
  computeDocumentTotals,
  customerBalances,
  invoicingOverview,
  issueDocument,
  linesWithTotals,
  recordDocumentPayment,
  removeDocumentPayment,
  storedTotals,
  voidDocument,
} from "../invoicing-books";
import { createDefaultChart, LedgerError } from "../ledger";
import * as schema from "../schema";

/**
 * Invoicing in the books: issuing posts receivable, income and tax; payments clear receivable
 * with exchange differences; credit notes reverse in part; void reverses everything.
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
/** Account id → its code (or system key when it has no code), for reading entries back. */
const codeById: Record<string, string> = {};
let usdBank: string;
let tokenSeq = 0;

const scoped = <T>(fn: (tx: Transaction) => Promise<T>) => withOrg(app.db, { orgId }, fn);
const ctx = () => ({ orgId, userId: null, baseCurrency: "CAD" });
const token = () => `booksTestToken_${String(++tokenSeq).padStart(24, "0")}`;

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

async function issue(id: string, fxRate = "1") {
  return scoped((tx) =>
    issueDocument(tx, { ...ctx(), documentId: id, data: {}, fxRate, shareToken: token() }),
  );
}

/** Signed base amounts per account code for one entry. */
async function entryLines(entryId: string) {
  const lines = await scoped((tx) => tx.select().from(schema.journalLines).where(eqEntry(entryId)));
  // Accounts made on demand (exchange gains, Stripe clearing…) aren't in the map yet.
  for (const a of await scoped((tx) => tx.select().from(schema.accounts))) {
    codeById[a.id] = a.code ?? a.systemKey ?? a.id;
  }
  return lines.map((l) => ({
    account: codeById[l.accountId] ?? l.accountId,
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
    .values({ name: "Invoicing Books", slug: "invoicing-books", createdAt: new Date() })
    .returning({ id: schema.organization.id });
  orgId = org?.id ?? "";
  await owner.db.insert(schema.organizationProfiles).values({
    organizationId: orgId,
    legalName: "Invoicing Books Inc.",
    countryCode: "CA",
    baseCurrency: "CAD",
    timezone: "America/Toronto",
    locale: "en-CA",
  });
  await scoped((tx) => createDefaultChart(tx, { orgId, baseCurrency: "CAD" }));
  for (const a of await scoped((tx) => tx.select().from(schema.accounts))) {
    if (a.systemKey) code[a.systemKey] = a.id;
    if (a.code) code[a.code] = a.id;
    codeById[a.id] = a.code ?? a.systemKey ?? a.id;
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

describe("issuing", () => {
  it("numbers the invoice and posts Dr receivable, Cr sales, Cr GST", async () => {
    const doc = await draft();
    const result = await issue(doc.id);
    expect(result.document.numberText).toBe("INV-0001");
    expect(result.document.status).toBe("issued");
    expect(result.journalEntryId).toBeTruthy();
    const lines = await entryLines(result.journalEntryId ?? "");
    expect(lines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ account: "1100", amount: "210.0000" }),
        expect.objectContaining({ account: "4000", amount: "-200.0000" }),
        expect.objectContaining({ account: "2210", amount: "-10.0000" }),
      ]),
    );
    const [entry] = await scoped((tx) =>
      tx
        .select()
        .from(schema.journalEntries)
        .where(eq(schema.journalEntries.id, result.journalEntryId ?? "")),
    );
    expect(entry).toMatchObject({ source: "invoice", sourceId: doc.id, contactId: customerId });
  });

  it("works totals out again on the server, whatever the draft stored", async () => {
    const doc = await draft();
    await scoped((tx) =>
      tx.update(schema.documents).set({ total: "1.0000" }).where(eq(schema.documents.id, doc.id)),
    );
    const result = await issue(doc.id);
    expect(result.document.total).toBe("210.0000");
  });

  it("refuses an issue date in closed books", async () => {
    await scoped((tx) =>
      tx.update(schema.organizationProfiles).set({ booksLockedThrough: "2026-10-31" }),
    );
    const doc = await draft({ issueDate: "2026-10-15", dueDate: "2026-11-14" });
    await expect(issue(doc.id)).rejects.toBeInstanceOf(LedgerError);
    const after = await scoped((tx) => getDocument(tx, doc.id));
    expect(after?.status).toBe("draft");
    await scoped((tx) => tx.update(schema.organizationProfiles).set({ booksLockedThrough: null }));
  });

  it("posts nothing for a quote", async () => {
    const doc = await draft({ kind: "quote", dueDate: null, expiryDate: "2026-12-02" });
    const result = await issue(doc.id);
    expect(result.journalEntryId).toBeNull();
    expect(result.document.numberText).toBe("QUO-0001");
  });
});

describe("payments", () => {
  it("moves through partly paid to paid and empties receivable for the document", async () => {
    const doc = await draft();
    await issue(doc.id);
    const first = await scoped((tx) =>
      recordDocumentPayment(tx, {
        ...ctx(),
        documentId: doc.id,
        amount: "100",
        paidOn: "2026-11-10",
        method: "bank_transfer",
        accountId: code["1000"] ?? "",
      }),
    );
    expect(first.status).toBe("partly_paid");
    const second = await scoped((tx) =>
      recordDocumentPayment(tx, {
        ...ctx(),
        documentId: doc.id,
        amount: "110",
        paidOn: "2026-11-12",
        method: "bank_transfer",
        accountId: code["1000"] ?? "",
      }),
    );
    expect(second.status).toBe("paid");
    expect(second.paid).toBe("210.0000");
    const lines = await entryLines(second.journalEntryId);
    expect(lines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ account: "1000", amount: "110.0000" }),
        expect.objectContaining({ account: "1100", amount: "-110.0000" }),
      ]),
    );
  });

  it("refuses more than is owed, naming the field", async () => {
    const doc = await draft();
    await issue(doc.id);
    await expect(
      scoped((tx) =>
        recordDocumentPayment(tx, {
          ...ctx(),
          documentId: doc.id,
          amount: "500",
          paidOn: "2026-11-10",
          method: "cash",
          accountId: code["1000"] ?? "",
        }),
      ),
    ).rejects.toMatchObject({ field: "amount" });
  });

  it("books the exchange difference on a USD invoice paid at a better rate", async () => {
    const doc = await draft({ currency: "USD" });
    await issue(doc.id, "1.35");
    // USD 210 at 1.35 = CAD 283.50 on receivable; paid at 1.38 = CAD 289.80.
    const paid = await scoped((tx) =>
      recordDocumentPayment(tx, {
        ...ctx(),
        documentId: doc.id,
        amount: "210",
        paidOn: "2026-11-20",
        method: "bank_transfer",
        accountId: usdBank,
        fxRate: "1.38",
      }),
    );
    expect(paid.status).toBe("paid");
    expect(paid.exchangeDifference).toBe("6.3000");
    const lines = await entryLines(paid.journalEntryId);
    expect(lines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ account: "1010", currency: "USD", base: "289.8000" }),
        expect.objectContaining({ account: "1100", currency: "USD", base: "-283.5000" }),
        expect.objectContaining({ account: "fx_gain", currency: "CAD", base: "-6.3000" }),
      ]),
    );
  });

  it("removing a payment reverses it and reopens the document", async () => {
    const doc = await draft();
    await issue(doc.id);
    const paid = await scoped((tx) =>
      recordDocumentPayment(tx, {
        ...ctx(),
        documentId: doc.id,
        amount: "210",
        paidOn: "2026-11-10",
        method: "cash",
        accountId: code["1000"] ?? "",
      }),
    );
    const removed = await scoped((tx) =>
      removeDocumentPayment(tx, { ...ctx(), paymentId: paid.payment.id }),
    );
    expect(removed.status).toBe("issued");
    const [entry] = await scoped((tx) =>
      tx
        .select()
        .from(schema.journalEntries)
        .where(eq(schema.journalEntries.id, paid.journalEntryId)),
    );
    expect(entry?.reversedByEntryId).toBeTruthy();
  });
});

describe("credit notes and void", () => {
  it("a credit note reverses in part and comes off its invoice", async () => {
    const invoice = await draft();
    await issue(invoice.id);
    const credit = await draft(
      { kind: "credit_note", dueDate: null, relatedDocumentId: invoice.id },
      { unitPrice: "25" },
    );
    const result = await issue(credit.id);
    expect(result.creditApplied).toBe("52.5000");
    const lines = await entryLines(result.journalEntryId ?? "");
    expect(lines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ account: "1100", amount: "-52.5000" }),
        expect.objectContaining({ account: "4000", amount: "50.0000" }),
        expect.objectContaining({ account: "2210", amount: "2.5000" }),
      ]),
    );
    const after = await scoped((tx) => getDocument(tx, invoice.id));
    expect(after).toMatchObject({ status: "partly_paid", amountPaid: "52.5000" });

    // Voiding the credit note puts the amount back on the invoice.
    await scoped((tx) => voidDocument(tx, { ...ctx(), documentId: credit.id, reason: "Wrong" }));
    const reopened = await scoped((tx) => getDocument(tx, invoice.id));
    expect(reopened).toMatchObject({ status: "issued", amountPaid: "0.0000" });
  });

  it("settling a USD invoice after a credit note books only the real exchange difference", async () => {
    // USD 210 at 3.67 = CAD 770.70 on receivable; a USD 63 credit note at 3.67 takes CAD 231.21
    // off; the USD 147 left is paid at 3.70 = CAD 543.90. Receivable for the invoice ends at
    // zero and the gain is 147 × (3.70 − 3.67) = CAD 4.41, not a loss.
    const invoice = await draft({ currency: "USD" });
    const issued = await issue(invoice.id, "3.67");
    const credit = await draft(
      { currency: "USD", kind: "credit_note", dueDate: null, relatedDocumentId: invoice.id },
      { unitPrice: "30" },
    );
    const credited = await issue(credit.id, "3.67");
    expect(credited.creditApplied).toBe("63.0000");
    const paid = await scoped((tx) =>
      recordDocumentPayment(tx, {
        ...ctx(),
        documentId: invoice.id,
        amount: "147",
        paidOn: "2026-11-20",
        method: "bank_transfer",
        accountId: usdBank,
        fxRate: "3.70",
      }),
    );
    expect(paid.status).toBe("paid");
    expect(paid.exchangeDifference).toBe("4.4100");
    const receivable = [
      ...(await entryLines(issued.journalEntryId ?? "")),
      ...(await entryLines(credited.journalEntryId ?? "")),
      ...(await entryLines(paid.journalEntryId)),
    ].filter((l) => l.account === "1100");
    const sum = (key: "amount" | "base") =>
      receivable.reduce((s, l) => s + Math.round(Number(l[key]) * 10_000), 0);
    expect(sum("amount")).toBe(0);
    expect(sum("base")).toBe(0);
  });

  it("void reverses the document and its payments", async () => {
    const before = await balance("1100");
    const doc = await draft();
    const issued = await issue(doc.id);
    const paid = await scoped((tx) =>
      recordDocumentPayment(tx, {
        ...ctx(),
        documentId: doc.id,
        amount: "50",
        paidOn: "2026-11-10",
        method: "cash",
        accountId: code["1000"] ?? "",
      }),
    );
    const voided = await scoped((tx) =>
      voidDocument(tx, { ...ctx(), documentId: doc.id, reason: "Sent to the wrong customer" }),
    );
    expect(voided.status).toBe("void");
    for (const id of [issued.journalEntryId ?? "", paid.journalEntryId]) {
      const [entry] = await scoped((tx) =>
        tx.select().from(schema.journalEntries).where(eq(schema.journalEntries.id, id)),
      );
      expect(entry?.reversedByEntryId).toBeTruthy();
    }
    expect(await balance("1100")).toBe(before);
    const detail = await scoped((tx) => getDocument(tx, doc.id));
    expect(detail?.payments.every((p) => p.voidedAt)).toBe(true);
    expect(detail?.events.at(-1)).toMatchObject({ type: "voided" });
  });
});

describe("sales receipts", () => {
  it("posts Dr bank straight away and is paid", async () => {
    const doc = await draft({ kind: "sales_receipt", dueDate: null });
    const result = await scoped((tx) =>
      issueDocument(tx, {
        ...ctx(),
        documentId: doc.id,
        data: {},
        fxRate: "1",
        shareToken: token(),
        paidInto: { accountId: code["1000"] ?? "", method: "card" },
      }),
    );
    expect(result.document.status).toBe("paid");
    const lines = await entryLines(result.journalEntryId ?? "");
    expect(lines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ account: "1000", amount: "210.0000" }),
        expect.objectContaining({ account: "4000", amount: "-200.0000" }),
      ]),
    );
    expect(lines.some((l) => l.account === "1100")).toBe(false);
  });
});

describe("overview", () => {
  it("adds up what's owed in the main currency", async () => {
    const overview = await scoped((tx) =>
      invoicingOverview(tx, { today: "2026-12-31", monthStart: "2026-11-01" }),
    );
    expect(overview.outstanding.count).toBeGreaterThan(0);
    expect(Number(overview.overdue.amount)).toBeGreaterThan(0);
    expect(overview.paidThisMonth.count).toBeGreaterThan(0);
    const balances = await scoped((tx) => customerBalances(tx, "2026-12-31"));
    expect(balances.get(customerId)?.open).toBe(overview.outstanding.count);
  });
});
