import { describe, expect, it } from "vitest";
import { readCsvTable } from "../import/csv";
import {
  BULK_LIMITS,
  BULK_TEMPLATE_CSV,
  bulkProblemsFor,
  guessBulkMapping,
  planBulkDocuments,
} from "../invoicing/bulk";
import type { CustomFieldDef } from "../invoicing/custom-fields";

const TODAY = "2026-11-29";

const plan = (csv: string, extra: Partial<Parameters<typeof planBulkDocuments>[0]> = {}) => {
  const headers = readCsvTable(csv).headers;
  return planBulkDocuments({
    csv,
    mapping: guessBulkMapping(headers, extra.customFields ?? []),
    baseCurrency: "AED",
    today: TODAY,
    defaultTerms: "net_30",
    itemNames: ["Design retainer"],
    taxNames: ["VAT"],
    ...extra,
  });
};

const fields: CustomFieldDef[] = [
  {
    key: "project_code",
    label: "Project code",
    type: "text",
    on: "document",
    options: [],
    showOnPdf: true,
  },
  { key: "visits", label: "Visits", type: "number", on: "document", options: [], showOnPdf: true },
  { key: "account", label: "Account", type: "text", on: "customer", options: [], showOnPdf: true },
];

describe("guessBulkMapping", () => {
  it("matches common headers, each column once, exact names first", () => {
    const m = guessBulkMapping([
      "Invoice",
      "Customer",
      "Customer email",
      "Qty",
      "Unit price",
      "Description",
      "VAT",
      "Due date",
    ]);
    expect(m.group).toBe(0);
    expect(m.customerName).toBe(1);
    expect(m.customerEmail).toBe(2);
    expect(m.quantity).toBe(3);
    expect(m.unitPrice).toBe(4);
    expect(m.description).toBe(5);
    expect(m.taxes).toBe(6);
    expect(m.dueDate).toBe(7);
    expect(m.issueDate).toBeNull();
    expect(m.currency).toBeNull();
  });

  it("matches document custom fields by label or key, and ignores customer ones", () => {
    const m = guessBulkMapping(["Name", "Project code", "visits", "Account"], fields);
    expect(m.customFields).toEqual({ project_code: 1, visits: 2 });
  });

  it("reads the example file without guessing wrong", () => {
    const { headers } = readCsvTable(BULK_TEMPLATE_CSV);
    const m = guessBulkMapping(headers);
    expect(headers[m.group ?? -1]).toBe("Invoice");
    expect(headers[m.customerName ?? -1]).toBe("Customer name");
    expect(headers[m.unitPrice ?? -1]).toBe("Price");
    expect(headers[m.taxes ?? -1]).toBe("Tax");
  });
});

describe("planBulkDocuments", () => {
  it("groups rows by invoice and works out each subtotal exactly", () => {
    const p = plan(BULK_TEMPLATE_CSV);
    expect(p.problems).toEqual([]);
    expect(p.rowCount).toBe(3);
    expect(p.ready).toEqual(["A1", "B1"]);
    const a1 = p.documents[0];
    expect(a1?.rows).toEqual([2, 3]);
    expect(a1?.lines).toHaveLength(2);
    expect(a1?.subtotal).toBe("5580.0000"); // 4500 + 6 × 180
    expect(a1?.terms).toBe("net_30");
    expect(a1?.lines[0]?.taxes).toEqual(["VAT"]);
    expect(p.documents[1]?.subtotal).toBe("2200.0000");
  });

  it("makes one invoice per row when there's no invoice column", () => {
    const p = plan("Customer,Description,Price\nAtlas,One,10\nAtlas,Two,20\n");
    expect(p.documents.map((d) => d.key)).toEqual(["row 2", "row 3"]);
    expect(p.ready).toHaveLength(2);
  });

  it("fills blanks from the defaults: today, the main currency, quantity 1, default terms", () => {
    const p = plan("Customer,Description,Price\nAtlas,Work,99.5\n");
    const d = p.documents[0];
    expect(d?.issueDate).toBe(TODAY);
    expect(d?.currency).toBe("AED");
    expect(d?.terms).toBe("net_30");
    expect(d?.lines[0]?.quantity).toBe("1");
    expect(d?.subtotal).toBe("99.5000");
  });

  it("reads amounts with thousands separators and currency signs", () => {
    const p = plan('Customer,Description,Qty,Price\nAtlas,Work,"1,000","$1,250.50"\n', {
      baseCurrency: "USD",
    });
    expect(p.problems).toEqual([]);
    expect(p.documents[0]?.subtotal).toBe("1250500.0000");
  });

  it("rounds to the currency: KWD keeps 3 decimals, JPY none", () => {
    const kwd = plan("Customer,Currency,Description,Qty,Price\nAtlas,KWD,Work,3,0.3335\n");
    expect(kwd.documents[0]?.subtotal).toBe("1.0010"); // 1.0005 → 1.001
    const jpy = plan("Customer,Currency,Description,Qty,Price\nAtlas,JPY,Work,1,1234.6\n");
    expect(jpy.documents[0]?.subtotal).toBe("1235.0000");
  });

  it("takes line discounts off before adding up", () => {
    const p = plan("Customer,Description,Qty,Price,Discount %\nAtlas,Work,2,100,12.5%\n");
    expect(p.documents[0]?.subtotal).toBe("175.0000");
  });

  it("uses a due date as custom terms", () => {
    const p = plan(
      "Customer,Description,Price,Date,Due date\nAtlas,Work,1,2026-12-01,2027-01-15\n",
    );
    expect(p.documents[0]?.dueDate).toBe("2027-01-15");
    expect(p.documents[0]?.terms).toBe("custom");
  });

  it("reports bad dates, amounts and emails by line, and leaves those invoices out", () => {
    const csv = [
      "Invoice,Customer,Email,Date,Description,Qty,Price",
      "A,Atlas,accounts@atlas.example,2026-02-30,Work,1,10",
      "B,Harbour,not-an-email,2026-12-01,Work,1,10",
      "C,Juniper,,2026-12-01,Work,two,ten",
      "D,Okra,,2026-12-01,Work,1,10",
    ].join("\n");
    const p = plan(csv);
    expect(p.ready).toEqual(["D"]);
    expect(p.problems).toEqual(
      expect.arrayContaining([
        { row: 2, field: "issueDate", message: expect.stringContaining("isn't a date") },
        { row: 3, field: "customerEmail", message: expect.stringContaining("isn't an email") },
        { row: 4, field: "quantity", message: expect.stringContaining("isn't a number") },
        { row: 4, field: "unitPrice", message: expect.stringContaining("isn't an amount") },
      ]),
    );
    const c = p.documents.find((d) => d.key === "C");
    expect(c && bulkProblemsFor(p, c).map((x) => x.field)).toEqual(["quantity", "unitPrice"]);
  });

  it("refuses unknown tax rates and saved items, case-insensitively accepting known ones", () => {
    const csv = [
      "Customer,Item,Description,Price,Tax",
      "Atlas,design retainer,,,vat",
      "Atlas,Logo pack,,,",
      "Atlas,,Work,10,Sales tax",
    ].join("\n");
    const p = plan(csv);
    expect(p.ready).toEqual(["row 2"]);
    expect(p.documents[0]?.priceFromItems).toBe(true);
    expect(p.documents[0]?.subtotal).toBeNull();
    expect(p.problems.map((x) => [x.row, x.field])).toEqual([
      [3, "item"],
      [4, "taxes"],
    ]);
  });

  it("needs a customer, a description or item, and a price or item", () => {
    const p = plan("Customer,Email,Description,Price\n,,Work,10\nAtlas,,,\n");
    expect(p.ready).toEqual([]);
    expect(p.problems.map((x) => [x.row, x.field])).toEqual([
      [2, "customerName"],
      [3, "description"],
      [3, "unitPrice"],
    ]);
  });

  it("refuses rows of one invoice that disagree on customer or currency", () => {
    const csv = [
      "Invoice,Customer,Currency,Description,Price",
      "A,Atlas,AED,One,1",
      "A,Harbour,USD,Two,2",
    ].join("\n");
    const p = plan(csv);
    expect(p.ready).toEqual([]);
    expect(p.problems.map((x) => x.field)).toEqual(["customerName", "currency"]);
  });

  it("checks unknown terms, due dates before the date, and discounts over 100%", () => {
    const csv = [
      "Invoice,Customer,Date,Due date,Terms,Description,Price,Discount",
      "A,Atlas,2026-12-01,,net_40,Work,1,",
      "D,Atlas,2026-12-01,,custom,Work,1,",
      "B,Atlas,2026-12-01,2026-11-01,,Work,1,",
      "C,Atlas,2026-12-01,,,Work,1,120",
    ].join("\n");
    const p = plan(csv);
    expect(p.ready).toEqual([]);
    expect(p.problems.map((x) => [x.row, x.field])).toEqual([
      [2, "terms"],
      [3, "terms"],
      [4, "dueDate"],
      [5, "discountPercent"],
    ]);
  });

  it("checks document custom field values against their type", () => {
    const csv =
      "Customer,Description,Price,Project code,Visits\nAtlas,Work,1,P-7,3\nHarbour,Work,1,P-8,many\n";
    const p = plan(csv, { customFields: fields });
    expect(p.documents[0]?.customFields).toEqual({ project_code: "P-7", visits: "3" });
    expect(p.ready).toEqual(["row 2"]);
    expect(p.problems).toEqual([
      { row: 3, field: "field:visits", message: "Visits must be a number." },
    ]);
  });

  it("skips blank rows and reports an empty file", () => {
    expect(plan("Customer,Description,Price\nAtlas,Work,1\n,,\n").documents).toHaveLength(1);
    expect(plan("").problems[0]).toMatchObject({ field: "file", message: "The file is empty." });
    expect(plan("Customer,Description,Price\n").problems[0]?.message).toBe(
      "There are no rows to invoice.",
    );
  });

  it("stops at the row and document limits", () => {
    const rows = (n: number, grouped: boolean) =>
      [
        "Invoice,Customer,Description,Price",
        ...Array.from({ length: n }, (_, i) => `${grouped ? "A" : `I${i}`},Atlas,Work,1`),
      ].join("\n");
    const tooMany = plan(rows(BULK_LIMITS.rows + 1, false));
    expect(tooMany.documents).toEqual([]);
    expect(tooMany.problems[0]?.field).toBe("file");

    const docs = plan(rows(BULK_LIMITS.documents + 2, false));
    expect(docs.documents).toHaveLength(BULK_LIMITS.documents);
    expect(docs.problems.filter((x) => x.field === "file")).toHaveLength(2);

    const lines = plan(rows(BULK_LIMITS.linesPerDocument + 1, true));
    expect(lines.ready).toEqual([]);
    expect(lines.problems.at(-1)?.field).toBe("group");
  });
});
