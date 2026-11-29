import { describe, expect, it } from "vitest";
import {
  type AgingDocumentInput,
  agingBucket,
  arAging,
  arAgingCsv,
  convertParts,
  invoiceTaxSummary,
  invoiceTaxSummaryCsv,
  RECEIVABLE_DOCUMENT_KINDS,
  SALES_DOCUMENT_KINDS,
  type SalesDocumentInput,
  salesByCustomer,
  salesByCustomerCsv,
  salesByItem,
  salesByItemCsv,
  shareOfLargest,
} from "../invoicing/reports";
import { computeTotals } from "../invoicing/totals";

const meta = (report: string) => ({
  company: "Northwind Ltd",
  report,
  period: "2026-11-01 to 2026-11-30",
  currency: "CAD",
});

const doc = (over: Partial<AgingDocumentInput>): AgingDocumentInput => ({
  id: "d1",
  kind: "invoice",
  numberText: "INV-0001",
  contactId: "c1",
  contactName: "Acme",
  currency: "CAD",
  fxRate: "1",
  issueDate: "2026-10-01",
  dueDate: "2026-10-31",
  total: "100.0000",
  settled: "0",
  ...over,
});

describe("kinds", () => {
  it("counts every kind that posts as a sale, and only invoice-like kinds as receivable", () => {
    expect([...SALES_DOCUMENT_KINDS].sort()).toEqual(
      [
        "commercial_invoice",
        "credit_note",
        "debit_note",
        "deposit_invoice",
        "invoice",
        "sales_receipt",
      ].sort(),
    );
    expect(SALES_DOCUMENT_KINDS).not.toContain("quote");
    expect(SALES_DOCUMENT_KINDS).not.toContain("proforma");
    expect(SALES_DOCUMENT_KINDS).not.toContain("delivery_note");
    expect([...RECEIVABLE_DOCUMENT_KINDS].sort()).toEqual(
      ["commercial_invoice", "debit_note", "deposit_invoice", "invoice"].sort(),
    );
  });
});

describe("aging buckets", () => {
  it.each([
    [-5, "current"],
    [0, "current"],
    [1, "days_1_30"],
    [30, "days_1_30"],
    [31, "days_31_60"],
    [60, "days_31_60"],
    [61, "days_61_90"],
    [90, "days_61_90"],
    [91, "days_over_90"],
    [400, "days_over_90"],
  ])("%i days past due is %s", (days, bucket) => {
    expect(agingBucket(days)).toBe(bucket);
  });
});

describe("arAging", () => {
  const asOf = "2026-11-30";

  it("ages each balance from its due date, by customer, biggest first", () => {
    const aging = arAging(
      [
        doc({ id: "a", dueDate: "2026-12-15", total: "50" }), // current
        doc({ id: "b", dueDate: "2026-11-29", total: "100", settled: "40" }), // 1 day: 60 left
        doc({ id: "c", dueDate: "2026-09-30", total: "70" }), // 61 days
        doc({ id: "d", dueDate: null, issueDate: "2026-07-01", total: "10" }), // 152 days
        doc({ id: "e", contactId: "c2", contactName: "Bolt", total: "500", dueDate: "2026-11-30" }),
        doc({ id: "f", total: "80", settled: "80" }), // paid: left out
      ],
      { asOf, baseCurrency: "CAD" },
    );
    expect(aging.customers.map((c) => c.name)).toEqual(["Bolt", "Acme"]);
    const acme = aging.customers[1];
    expect(acme?.amounts).toEqual({
      current: "50.0000",
      days_1_30: "60.0000",
      days_31_60: "0.0000",
      days_61_90: "70.0000",
      days_over_90: "10.0000",
      total: "190.0000",
    });
    expect(acme?.documents.map((d) => d.id)).toEqual(["d", "c", "b", "a"]);
    expect(acme?.documents.find((d) => d.id === "c")?.daysOverdue).toBe(61);
    expect(aging.totals.total).toBe("690.0000");
    expect(aging.totals.current).toBe("550.0000");
    expect(aging.documentCount).toBe(5);
  });

  it("converts at each document's rate and keeps a breakdown per currency", () => {
    const aging = arAging(
      [
        doc({ id: "u", currency: "USD", fxRate: "1.3650000000", total: "100.0000" }),
        doc({ id: "v", currency: "USD", fxRate: "1.4", total: "0.0100" }),
        doc({ id: "c", total: "10" }),
      ],
      { asOf, baseCurrency: "CAD" },
    );
    expect(aging.totals.total).toBe("146.5100"); // 136.50 + 0.01 (0.014 rounds) + 10
    expect(aging.currencies.map((c) => [c.currency, c.amounts.total, c.documents])).toEqual([
      ["CAD", "10.0000", 1],
      ["USD", "100.0100", 2],
    ]);
  });

  it("puts unused credit in Current and against the customer's balance", () => {
    const aging = arAging(
      [
        doc({ id: "i", total: "100", dueDate: "2026-10-01" }),
        doc({ id: "cn", kind: "credit_note", total: "30", settled: "10", dueDate: null }),
        doc({ id: "cn2", kind: "credit_note", total: "25", settled: "25" }),
      ],
      { asOf, baseCurrency: "CAD" },
    );
    expect(aging.customers[0]?.amounts.current).toBe("-20.0000");
    expect(aging.customers[0]?.amounts.days_31_60).toBe("100.0000");
    expect(aging.totals.total).toBe("80.0000");
    expect(aging.documentCount).toBe(2);
  });

  it("names documents without a customer", () => {
    const aging = arAging([doc({ contactId: null, contactName: null })], {
      asOf,
      baseCurrency: "CAD",
    });
    expect(aging.customers[0]?.name).toBe("No customer");
  });

  it("rounds to the main currency's minor units (none for JPY)", () => {
    const aging = arAging([doc({ currency: "USD", fxRate: "151.2345", total: "10.0000" })], {
      asOf,
      baseCurrency: "JPY",
    });
    expect(aging.totals.total).toBe("1512.0000");
  });

  it("exports a CSV row per document with customer and grand totals", () => {
    const aging = arAging([doc({}), doc({ id: "x", contactName: "=cmd", contactId: "c9" })], {
      asOf,
      baseCurrency: "CAD",
    });
    const csv = arAgingCsv(aging, meta("AR aging"));
    expect(csv).toContain("Customer,Document,Issued,Due,Days overdue");
    expect(csv).toContain("Acme,INV-0001,2026-10-01,2026-10-31,30,CAD,100.00,,100.00,,,,100.00");
    expect(csv).toContain("'=cmd");
    expect(csv).toContain("Total,,,,,,,0.00,200.00,0.00,0.00,0.00,200.00");
  });
});

const sale = (over: Partial<SalesDocumentInput>): SalesDocumentInput => ({
  id: "s1",
  kind: "invoice",
  contactId: "c1",
  contactName: "Acme",
  currency: "CAD",
  fxRate: "1",
  total: "113.0000",
  taxTotal: "13.0000",
  ...over,
});

describe("salesByCustomer", () => {
  it("adds sales per customer, net of credit notes, biggest first", () => {
    const report = salesByCustomer(
      [
        sale({ id: "1" }),
        sale({ id: "2", total: "226", taxTotal: "26" }),
        sale({ id: "3", kind: "credit_note", total: "56.50", taxTotal: "6.50" }),
        sale({
          id: "4",
          kind: "sales_receipt",
          contactId: "c2",
          contactName: "Bolt",
          total: "500",
          taxTotal: "0",
        }),
      ],
      "CAD",
    );
    expect(
      report.rows.map((r) => [r.name, r.net, r.tax, r.total, r.documents, r.creditNotes]),
    ).toEqual([
      ["Bolt", "500.0000", "0.0000", "500.0000", 1, 0],
      ["Acme", "250.0000", "32.5000", "282.5000", 2, 1],
    ]);
    expect(report.totals).toEqual({
      net: "750.0000",
      tax: "32.5000",
      total: "782.5000",
      documents: 3,
      creditNotes: 1,
    });
  });

  it("converts each document and keeps net + tax = total exactly", () => {
    const report = salesByCustomer(
      [sale({ currency: "USD", fxRate: "1.3333333333", total: "10.0100", taxTotal: "1.0100" })],
      "CAD",
    );
    const row = report.rows[0];
    expect(row?.total).toBe("13.3500");
    expect(row?.tax).toBe("1.3500");
    expect(row?.net).toBe("12.0000");
    expect(report.currencies).toEqual([
      { currency: "USD", net: "9.0000", tax: "1.0100", total: "10.0100", documents: 1 },
    ]);
  });

  it("exports a CSV with a total row", () => {
    const csv = salesByCustomerCsv(salesByCustomer([sale({})], "CAD"), meta("Sales by customer"));
    expect(csv).toContain("Acme,1,0,100.00,13.00,113.00");
    expect(csv).toContain("Total,1,0,100.00,13.00,113.00");
  });
});

describe("salesByItem", () => {
  it("groups by item and description, with shipping and discounts last", () => {
    const docs = [
      sale({ id: "1", total: "130", taxTotal: "0" }),
      sale({ id: "2", total: "40", taxTotal: "0" }),
      sale({ id: "3", kind: "credit_note", total: "20", taxTotal: "0" }),
    ];
    const lines = [
      {
        documentId: "1",
        type: "item" as const,
        itemId: "i1",
        itemName: "Widget",
        description: "Widget blue",
        quantity: "2",
        net: "100",
      },
      {
        documentId: "1",
        type: "discount" as const,
        itemId: null,
        itemName: null,
        description: "Promo",
        quantity: "1",
        net: "-10",
      },
      {
        documentId: "1",
        type: "heading" as const,
        itemId: null,
        itemName: null,
        description: "Parts",
        quantity: "1",
        net: "0",
      },
      {
        documentId: "2",
        type: "hours" as const,
        itemId: null,
        itemName: null,
        description: "Setup\nOn site",
        quantity: "1.5",
        net: "40",
      },
      {
        documentId: "3",
        type: "item" as const,
        itemId: "i1",
        itemName: "Widget",
        description: "Widget",
        quantity: "0.5",
        net: "20",
      },
    ];
    const report = salesByItem(docs, lines, "CAD");
    expect(report.rows.map((r) => [r.name, r.kind, r.quantity, r.net, r.documents])).toEqual([
      ["Widget", "item", "1.5000", "80.0000", 2],
      ["Setup", "line", "1.5000", "40.0000", 1],
      ["Discounts", "discount", null, "-10.0000", 1],
      ["Shipping", "shipping", null, "40.0000", 1],
    ]);
    expect(report.total).toBe("150.0000");
    expect(report.total).toBe(salesByCustomer(docs, "CAD").totals.net);
  });

  it("puts the conversion's rounding cent on the largest line so totals agree", () => {
    const docs = [
      sale({ id: "1", currency: "USD", fxRate: "1.5", total: "0.0300", taxTotal: "0" }),
    ];
    const lines = [0, 1, 2].map((i) => ({
      documentId: "1",
      type: "item" as const,
      itemId: null,
      itemName: null,
      description: `Line ${i}`,
      quantity: "1",
      net: "0.0100",
    }));
    const report = salesByItem(docs, lines, "CAD");
    // Each 0.015 rounds to 0.02 (0.06 in all), but the document is 0.045 → 0.05.
    expect(report.total).toBe("0.0500");
    expect(report.rows.reduce((s, r) => s + Number(r.net) * 10000, 0)).toBe(500);
    expect(report.total).toBe(salesByCustomer(docs, "CAD").totals.net);
  });

  it("exports a CSV", () => {
    const csv = salesByItemCsv(
      salesByItem(
        [sale({ id: "1", total: "100", taxTotal: "0" })],
        [
          {
            documentId: "1",
            type: "service",
            itemId: null,
            itemName: null,
            description: "Audit",
            quantity: "1",
            net: "100",
          },
        ],
        "CAD",
      ),
      meta("Sales by item"),
    );
    expect(csv).toContain("Audit,1.0000,1,100.00");
    expect(csv).toContain("Total,,,100.00");
  });
});

describe("invoiceTaxSummary", () => {
  const gst = { id: "gst", name: "GST", rate: "5" };
  const pst = { id: "pst", name: "PST", rate: "7" };

  it("adds tax per rate from the documents' own totals, net of credit notes", () => {
    const a = computeTotals({
      currency: "CAD",
      taxMode: "exclusive",
      lines: [{ type: "service", quantity: "1", unitPrice: "100", taxes: [gst, pst] }],
    });
    const b = computeTotals({
      currency: "CAD",
      taxMode: "exclusive",
      lines: [{ type: "service", quantity: "1", unitPrice: "40", taxes: [gst] }],
    });
    const report = invoiceTaxSummary(
      [
        {
          id: "1",
          kind: "invoice",
          currency: "CAD",
          fxRate: "1",
          taxTotal: a.taxTotal,
          taxes: a.taxes,
        },
        {
          id: "2",
          kind: "credit_note",
          currency: "CAD",
          fxRate: "1",
          taxTotal: b.taxTotal,
          taxes: b.taxes,
        },
        { id: "3", kind: "invoice", currency: "CAD", fxRate: "1", taxTotal: "0", taxes: [] },
      ],
      "CAD",
    );
    expect(report.rows.map((r) => [r.name, r.taxable, r.tax, r.documents])).toEqual([
      ["PST", "100.0000", "7.0000", 1],
      ["GST", "60.0000", "3.0000", 2],
    ]);
    expect(report.totalTax).toBe("10.0000");
  });

  it("agrees with sales by customer's tax when converting", () => {
    const docs = [
      {
        id: "1",
        kind: "invoice" as const,
        currency: "USD",
        fxRate: "1.5",
        taxTotal: "0.0300",
        taxes: [
          { ...gst, taxable: "0.2000", amount: "0.0100" },
          { ...pst, taxable: "0.2000", amount: "0.0100" },
          { id: "x", name: "X", rate: "5", taxable: "0.2000", amount: "0.0100" },
        ],
      },
    ];
    const report = invoiceTaxSummary(docs, "CAD");
    const sales = salesByCustomer(
      [sale({ currency: "USD", fxRate: "1.5", total: "0.6300", taxTotal: "0.0300" })],
      "CAD",
    );
    expect(report.totalTax).toBe(sales.totals.tax);
    expect(report.currencies).toEqual([{ currency: "USD", tax: "0.0300" }]);
  });

  it("exports a CSV with the rate labels given", () => {
    const report = invoiceTaxSummary(
      [
        {
          id: "1",
          kind: "invoice",
          currency: "CAD",
          fxRate: "1",
          taxTotal: "5",
          taxes: [{ ...gst, taxable: "100", amount: "5" }],
        },
      ],
      "CAD",
    );
    const csv = invoiceTaxSummaryCsv(report, meta("Tax summary"), (r) => `${r.name} ${r.rate}%`);
    expect(csv).toContain("GST 5%,1,100.00,5.00");
    expect(csv).toContain("Total,,,5.00");
  });
});

describe("helpers", () => {
  it("convertParts keeps the parts equal to the whole", () => {
    expect(convertParts([100n, 100n, 100n], 300n, "1.5", "CAD")).toEqual([100n, 200n, 200n]);
  });

  it("shareOfLargest scales without floats for money and ignores negatives", () => {
    expect(shareOfLargest(["50", "100", "-20", "0"])).toEqual([0.5, 1, 0, 0]);
    expect(shareOfLargest(["0"])).toEqual([0]);
  });
});
