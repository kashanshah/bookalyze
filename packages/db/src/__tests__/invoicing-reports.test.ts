import { arAging, invoiceTaxSummary, salesByCustomer, salesByItem } from "@bookalyze/core";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Transaction, withOrg } from "../client";
import { createDocument, type DocumentWrite } from "../invoicing";
import {
  computeDocumentTotals,
  issueDocument,
  linesWithTotals,
  recordDocumentPayment,
  storedTotals,
  voidDocument,
} from "../invoicing-books";
import {
  agingDocuments,
  hasMarketplaceDocuments,
  salesDocuments,
  salesLines,
  taxDocuments,
} from "../invoicing-reports";
import { createDefaultChart } from "../ledger";
import * as schema from "../schema";

/**
 * Invoicing reports read documents, lines and payments: AR aging as of a day (payments and credits
 * dated after it don't count yet), sales and tax net of credit notes, drafts, void documents,
 * quotes and (by default) marketplace documents left out, and one company never sees another's.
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
let otherOrgId: string;
let customerId: string;
let gstId: string;
let bankId: string;
let tokenSeq = 0;

const scoped = <T>(fn: (tx: Transaction) => Promise<T>, org = orgId) =>
  withOrg(app.db, { orgId: org }, fn);
const ctx = () => ({ orgId, userId: null, baseCurrency: "CAD" });
const token = () => `reportsTestToken_${String(++tokenSeq).padStart(24, "0")}`;

async function draft(
  over: Partial<DocumentWrite> = {},
  line: { quantity?: string; unitPrice?: string; description?: string } = {},
) {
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
        description: line.description ?? "Bookkeeping",
        quantity: line.quantity ?? "2",
        unitPrice: line.unitPrice ?? "100",
        discount: null,
        taxRateIds: [gstId],
      },
    ];
    const totals = await computeDocumentTotals(tx, {
      currency: base.currency,
      taxMode: "exclusive",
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

let invoiceA: string;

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
  const orgs = await owner.db
    .insert(schema.organization)
    .values([
      { name: "Invoicing Reports", slug: "invoicing-reports", createdAt: new Date() },
      { name: "Other Reports Org", slug: "other-invoicing-reports", createdAt: new Date() },
    ])
    .returning({ id: schema.organization.id });
  orgId = orgs[0]?.id ?? "";
  otherOrgId = orgs[1]?.id ?? "";
  await owner.db.insert(schema.organizationProfiles).values({
    organizationId: orgId,
    legalName: "Invoicing Reports Inc.",
    countryCode: "CA",
    baseCurrency: "CAD",
    timezone: "America/Toronto",
    locale: "en-CA",
  });
  await scoped((tx) => createDefaultChart(tx, { orgId, baseCurrency: "CAD" }));
  const accounts = await scoped((tx) => tx.select().from(schema.accounts));
  bankId = accounts.find((a) => a.code === "1000")?.id ?? "";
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
  const [gst] = await scoped((tx) =>
    tx
      .insert(schema.taxRates)
      .values({ organizationId: orgId, name: "GST", rate: "5", accountId: gstAccount?.id ?? "" })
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

  // A: CAD 210 issued in September, due 1 October; 50 paid on 10 November; a credit note of 105
  // on 15 November comes off it, leaving 55.
  const a = await draft({ issueDate: "2026-09-01", dueDate: "2026-10-01" });
  invoiceA = a.id;
  await issue(a.id);
  await scoped((tx) =>
    recordDocumentPayment(tx, {
      ...ctx(),
      documentId: a.id,
      amount: "50",
      paidOn: "2026-11-10",
      method: "bank_transfer",
      accountId: bankId,
    }),
  );
  const credit = await draft(
    { kind: "credit_note", issueDate: "2026-11-15", dueDate: null, relatedDocumentId: a.id },
    { quantity: "1" },
  );
  await issue(credit.id);

  // B: USD 210 at 1.4 (CAD 294), issued 2 November, due 2 December.
  const b = await draft({ currency: "USD" });
  await issue(b.id, "1.4");

  // Never counted: a draft, a void invoice and a quote.
  await draft({ issueDate: "2026-11-05" });
  const voided = await draft({ issueDate: "2026-11-06" });
  await issue(voided.id);
  await scoped((tx) => voidDocument(tx, { ...ctx(), documentId: voided.id, reason: "Mistake" }));
  const quote = await draft({ kind: "quote", dueDate: null, expiryDate: "2026-12-31" });
  await issue(quote.id);

  // A marketplace order invoice: left out unless asked for.
  // Issued already paid and never posted, as saveMarketplaceDocument does (issueDocument refuses
  // marketplace documents).
  const market = await draft({ issueDate: "2026-11-20", source: "marketplace_order" });
  await scoped((tx) =>
    tx
      .update(schema.documents)
      .set({
        status: "paid",
        number: 9001,
        numberText: "INV-9001",
        amountPaid: sql`${schema.documents.total}`,
        issuedAt: new Date(),
        paidAt: new Date(),
      })
      .where(eq(schema.documents.id, market.id)),
  );
});

afterAll(async () => {
  await owner.pool.end();
  await app.pool.end();
});

describe("AR aging", () => {
  it("counts what's left on each receivable at the end of the month", async () => {
    const aging = arAging(await scoped((tx) => agingDocuments(tx, { asOf: "2026-11-30" })), {
      asOf: "2026-11-30",
      baseCurrency: "CAD",
    });
    const docs = aging.customers.flatMap((c) => c.documents);
    expect(docs.map((d) => [d.kind, d.balance, d.bucket]).sort()).toEqual(
      [
        ["invoice", "210.0000", "current"],
        ["invoice", "55.0000", "days_31_60"],
      ].sort(),
    );
    expect(aging.totals.total).toBe("349.0000");
    expect(aging.currencies.map((c) => [c.currency, c.amounts.total])).toEqual([
      ["CAD", "55.0000"],
      ["USD", "210.0000"],
    ]);
  });

  it("ignores payments and credits dated after the as-of day", async () => {
    const rows = await scoped((tx) => agingDocuments(tx, { asOf: "2026-11-12" }));
    const aging = arAging(rows, { asOf: "2026-11-12", baseCurrency: "CAD" });
    const a = aging.customers[0]?.documents.find((d) => d.id === invoiceA);
    expect(a?.balance).toBe("160.0000");
    expect(rows.some((r) => r.kind === "credit_note")).toBe(false);
    expect(aging.totals.total).toBe("454.0000");
  });

  it("counts marketplace documents only when asked", async () => {
    const without = await scoped((tx) => agingDocuments(tx, { asOf: "2026-11-30" }));
    const withMarket = await scoped((tx) =>
      agingDocuments(tx, { asOf: "2026-11-30", includeMarketplace: true }),
    );
    expect(withMarket.length).toBe(without.length + 1);
    expect(await scoped((tx) => hasMarketplaceDocuments(tx))).toBe(true);
    // Paid on the marketplace: settled in full, so it's never shown as owed.
    const market = withMarket.find((r) => !without.some((w) => w.id === r.id));
    expect(market?.settled).toBe(market?.total);
    const opts = { asOf: "2026-11-30", baseCurrency: "CAD" };
    expect(arAging(withMarket, opts).totals.total).toBe(arAging(without, opts).totals.total);
  });

  it("filters to one customer", async () => {
    const rows = await scoped((tx) =>
      agingDocuments(tx, { asOf: "2026-11-30", contactId: customerId }),
    );
    expect(rows.every((r) => r.contactId === customerId)).toBe(true);
  });
});

describe("sales and tax", () => {
  const november = { from: "2026-11-01", to: "2026-11-30" };

  it("adds sales per customer net of credit notes, at each document's rate", async () => {
    const report = salesByCustomer(await scoped((tx) => salesDocuments(tx, november)), "CAD");
    // B: 280 + 14 tax; credit note: −100 − 5.
    expect(report.totals).toMatchObject({
      net: "180.0000",
      tax: "9.0000",
      total: "189.0000",
      documents: 1,
      creditNotes: 1,
    });
  });

  it("counts marketplace documents when asked", async () => {
    const report = salesByCustomer(
      await scoped((tx) => salesDocuments(tx, { ...november, includeMarketplace: true })),
      "CAD",
    );
    expect(report.totals.net).toBe("380.0000");
  });

  it("splits the same sales by item", async () => {
    const [docs, lines] = await scoped(async (tx) => [
      await salesDocuments(tx, november),
      await salesLines(tx, november),
    ]);
    const report = salesByItem(docs, lines, "CAD");
    expect(report.rows.map((r) => [r.name, r.quantity, r.net])).toEqual([
      ["Bookkeeping", "1.0000", "180.0000"],
    ]);
  });

  it("works tax per rate out from the lines", async () => {
    const report = invoiceTaxSummary(await scoped((tx) => taxDocuments(tx, november)), "CAD");
    expect(report.rows.map((r) => [r.name, r.taxable, r.tax, r.documents])).toEqual([
      ["GST", "180.0000", "9.0000", 2],
    ]);
    expect(report.totalTax).toBe("9.0000");
  });
});

describe("tenancy", () => {
  it("shows another company none of it", async () => {
    const asOf = "2026-11-30";
    const range = { from: "2026-01-01", to: "2026-12-31", includeMarketplace: true };
    const [aging, sales, lines, tax, market] = await scoped(
      async (tx) => [
        await agingDocuments(tx, { asOf, includeMarketplace: true }),
        await salesDocuments(tx, range),
        await salesLines(tx, range),
        await taxDocuments(tx, range),
        await hasMarketplaceDocuments(tx),
      ],
      otherOrgId,
    );
    expect(aging).toEqual([]);
    expect(sales).toEqual([]);
    expect(lines).toEqual([]);
    expect(tax).toEqual([]);
    expect(market).toBe(false);
  });
});
