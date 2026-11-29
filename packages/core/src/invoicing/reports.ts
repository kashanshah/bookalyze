import { type CsvCell, csvAmount, type ReportMeta, toCsv } from "../accounting/export";
import { minorUnits } from "../currency";
import { convertUnits, formatDecimal, parseDecimal } from "../money";
import { documentKindInfo, INVOICE_DOCUMENT_KINDS, type InvoiceDocumentKind } from "./kinds";
import { daysOverdue } from "./status";
import type { LineType } from "./totals";

/**
 * Invoicing reports (docs/INVOICING.md §2 "Reports"): AR aging, sales by customer, sales by item
 * and the tax summary. They're worked out from the documents themselves (not the ledger), so a
 * free company without Accounting gets them too. Every figure is exact: BigInt units, converted to
 * the main currency at each document's own rate and rounded to the main currency's minor units.
 *
 * Shared rules:
 * - Drafts and void documents never count; quotes, proformas and delivery notes never count.
 * - Credit notes count against sales and tax (negative).
 * - Where a document is split into parts (lines, tax rates), each part is converted on its own
 *   and the rounding cent goes on the largest part, so the parts add up to the document's own
 *   converted figure and the reports agree with each other to the cent.
 */

/** Documents made from marketplace orders (PR 8). Left out of the reports by default. */
export const MARKETPLACE_DOCUMENT_SOURCE = "marketplace_order";

/** Kinds that are sales: everything that posts to the books (credit notes count negative). */
export const SALES_DOCUMENT_KINDS: readonly InvoiceDocumentKind[] = INVOICE_DOCUMENT_KINDS.filter(
  (k) => documentKindInfo(k).posting !== "none",
);

/** Kinds a customer owes money on (invoices, debit notes, commercial and deposit invoices). */
export const RECEIVABLE_DOCUMENT_KINDS: readonly InvoiceDocumentKind[] =
  INVOICE_DOCUMENT_KINDS.filter((k) => documentKindInfo(k).posting === "receivable");

/** -1 for kinds that take sales back (credit notes), 1 for the rest. */
export function salesSign(kind: InvoiceDocumentKind): 1n | -1n {
  return documentKindInfo(kind).posting === "reverse" ? -1n : 1n;
}

const NO_CUSTOMER = "No customer";

function toBase(units: bigint, fxRate: string | null | undefined, baseCurrency: string): bigint {
  return convertUnits(units, fxRate?.trim() || "1", minorUnits(baseCurrency));
}

function largestIndex(parts: readonly bigint[]): number {
  let best = 0;
  for (let i = 1; i < parts.length; i++) {
    const a = parts[i] ?? 0n;
    const b = parts[best] ?? 0n;
    if ((a < 0n ? -a : a) > (b < 0n ? -b : b)) best = i;
  }
  return best;
}

/**
 * Converts the parts of one document amount (in the document's currency) to the main currency so
 * that they add up exactly to the whole amount converted once. The rounding difference goes on
 * the largest part.
 */
export function convertParts(
  parts: readonly bigint[],
  whole: bigint,
  fxRate: string | null | undefined,
  baseCurrency: string,
): bigint[] {
  const converted = parts.map((p) => toBase(p, fxRate, baseCurrency));
  if (!converted.length) return converted;
  const target = toBase(whole, fxRate, baseCurrency);
  const diff = target - converted.reduce((s, c) => s + c, 0n);
  if (diff !== 0n) {
    const i = largestIndex(converted);
    converted[i] = (converted[i] ?? 0n) + diff;
  }
  return converted;
}

function byAmountDesc<T>(get: (row: T) => bigint) {
  return (a: T, b: T) => {
    const x = get(a);
    const y = get(b);
    return x === y ? 0 : x > y ? -1 : 1;
  };
}

// ---------------------------------------------------------------------------------------------
// AR aging

export const AGING_BUCKETS = [
  "current",
  "days_1_30",
  "days_31_60",
  "days_61_90",
  "days_over_90",
] as const;
export type AgingBucket = (typeof AGING_BUCKETS)[number];

export const AGING_BUCKET_LABELS: Record<AgingBucket, string> = {
  current: "Current",
  days_1_30: "1–30 days",
  days_31_60: "31–60 days",
  days_61_90: "61–90 days",
  days_over_90: "Over 90 days",
};

/** The bucket for a number of days past the due date (0 or less is current). */
export function agingBucket(daysPastDue: number): AgingBucket {
  if (daysPastDue <= 0) return "current";
  if (daysPastDue <= 30) return "days_1_30";
  if (daysPastDue <= 60) return "days_31_60";
  if (daysPastDue <= 90) return "days_61_90";
  return "days_over_90";
}

export type AgingDocumentInput = {
  id: string;
  kind: InvoiceDocumentKind;
  numberText: string | null;
  contactId: string | null;
  contactName: string | null;
  currency: string;
  fxRate: string | null;
  issueDate: string;
  dueDate: string | null;
  total: string;
  /**
   * What has come off it by the as-of day: payments and credits on a receivable, or the part of a
   * credit note already applied to invoices.
   */
  settled: string;
};

export type AgingAmounts = Record<AgingBucket, string> & { total: string };

export type ArAgingDocument = {
  id: string;
  kind: InvoiceDocumentKind;
  numberText: string | null;
  issueDate: string;
  dueDate: string | null;
  currency: string;
  /** Still owed, in the document's currency (negative for unused credit). */
  balance: string;
  /** The same in the main currency, at the document's rate. */
  baseBalance: string;
  daysOverdue: number;
  bucket: AgingBucket;
};

export type ArAgingCustomer = {
  contactId: string | null;
  name: string;
  /** In the main currency. */
  amounts: AgingAmounts;
  /** Oldest due date first. */
  documents: ArAgingDocument[];
};

export type ArAgingCurrency = { currency: string; amounts: AgingAmounts; documents: number };

export type ArAging = {
  asOf: string;
  currency: string;
  totals: AgingAmounts;
  /** Biggest balance first. */
  customers: ArAgingCustomer[];
  /** Per document currency, in that currency. Main currency first. */
  currencies: ArAgingCurrency[];
  documentCount: number;
};

type Buckets = Record<AgingBucket, bigint>;
const emptyBuckets = (): Buckets => ({
  current: 0n,
  days_1_30: 0n,
  days_31_60: 0n,
  days_61_90: 0n,
  days_over_90: 0n,
});
const sumBuckets = (b: Buckets) => AGING_BUCKETS.reduce((s, k) => s + b[k], 0n);
function amountsOf(b: Buckets): AgingAmounts {
  return {
    current: formatDecimal(b.current),
    days_1_30: formatDecimal(b.days_1_30),
    days_31_60: formatDecimal(b.days_31_60),
    days_61_90: formatDecimal(b.days_61_90),
    days_over_90: formatDecimal(b.days_over_90),
    total: formatDecimal(sumBuckets(b)),
  };
}

/**
 * What customers owe on `asOf`, by how late it is. A receivable ages from its due date (its issue
 * date when it has none). Unused credit (a credit note not yet taken off an invoice) lowers the
 * customer's balance and sits in Current. Documents with nothing left are left out.
 */
export function arAging(
  documents: readonly AgingDocumentInput[],
  options: { asOf: string; baseCurrency: string },
): ArAging {
  const { asOf, baseCurrency } = options;
  const customers = new Map<string, { row: ArAgingCustomer; buckets: Buckets }>();
  const currencies = new Map<string, { buckets: Buckets; documents: number }>();
  const totals = emptyBuckets();
  let documentCount = 0;

  for (const doc of documents) {
    const sign = salesSign(doc.kind);
    const left = (parseDecimal(doc.total) - parseDecimal(doc.settled)) * sign;
    if (left === 0n) continue;
    const late = sign < 0n ? 0 : daysOverdue(doc.dueDate ?? doc.issueDate, asOf);
    const bucket = agingBucket(late);
    const base = toBase(left, doc.fxRate, baseCurrency);
    documentCount += 1;

    const key = doc.contactId ?? "";
    let customer = customers.get(key);
    if (!customer) {
      customer = {
        row: {
          contactId: doc.contactId,
          name: doc.contactName?.trim() || NO_CUSTOMER,
          amounts: amountsOf(emptyBuckets()),
          documents: [],
        },
        buckets: emptyBuckets(),
      };
      customers.set(key, customer);
    }
    customer.buckets[bucket] += base;
    customer.row.documents.push({
      id: doc.id,
      kind: doc.kind,
      numberText: doc.numberText,
      issueDate: doc.issueDate,
      dueDate: doc.dueDate,
      currency: doc.currency,
      balance: formatDecimal(left),
      baseBalance: formatDecimal(base),
      daysOverdue: late,
      bucket,
    });

    let cur = currencies.get(doc.currency);
    if (!cur) {
      cur = { buckets: emptyBuckets(), documents: 0 };
      currencies.set(doc.currency, cur);
    }
    cur.buckets[bucket] += left;
    cur.documents += 1;
    totals[bucket] += base;
  }

  const rows = [...customers.values()].map(({ row, buckets }) => {
    row.amounts = amountsOf(buckets);
    row.documents.sort(
      (a, b) =>
        (a.dueDate ?? a.issueDate).localeCompare(b.dueDate ?? b.issueDate) ||
        (a.numberText ?? "").localeCompare(b.numberText ?? ""),
    );
    return { row, total: sumBuckets(buckets) };
  });
  rows.sort((a, b) =>
    a.total === b.total ? a.row.name.localeCompare(b.row.name) : a.total > b.total ? -1 : 1,
  );

  return {
    asOf,
    currency: baseCurrency,
    totals: amountsOf(totals),
    customers: rows.map((r) => r.row),
    currencies: [...currencies.entries()]
      .map(([currency, c]) => ({ currency, amounts: amountsOf(c.buckets), documents: c.documents }))
      .sort((a, b) =>
        a.currency === baseCurrency
          ? -1
          : b.currency === baseCurrency
            ? 1
            : a.currency.localeCompare(b.currency),
      ),
    documentCount,
  };
}

// ---------------------------------------------------------------------------------------------
// Sales by customer

export type SalesDocumentInput = {
  id: string;
  kind: InvoiceDocumentKind;
  contactId: string | null;
  contactName: string | null;
  currency: string;
  fxRate: string | null;
  total: string;
  taxTotal: string;
};

export type SalesFigures = {
  /** Without tax. */
  net: string;
  tax: string;
  total: string;
};

export type SalesByCustomerRow = SalesFigures & {
  contactId: string | null;
  name: string;
  /** Sales documents (invoices, receipts…), not counting credit notes. */
  documents: number;
  creditNotes: number;
};

export type SalesCurrencyRow = SalesFigures & { currency: string; documents: number };

export type SalesByCustomer = {
  currency: string;
  /** Biggest first. */
  rows: SalesByCustomerRow[];
  totals: SalesFigures & { documents: number; creditNotes: number };
  /** Per document currency, in that currency. Main currency first. */
  currencies: SalesCurrencyRow[];
};

type Figures = { net: bigint; tax: bigint; total: bigint };
const zeroFigures = (): Figures => ({ net: 0n, tax: 0n, total: 0n });
const figuresOf = (f: Figures): SalesFigures => ({
  net: formatDecimal(f.net),
  tax: formatDecimal(f.tax),
  total: formatDecimal(f.total),
});

/** A document's net, tax and total in the main currency, signed (net + tax = total exactly). */
function documentBase(doc: SalesDocumentInput, baseCurrency: string): Figures {
  const sign = salesSign(doc.kind);
  const total = toBase(parseDecimal(doc.total) * sign, doc.fxRate, baseCurrency);
  const tax = toBase(parseDecimal(doc.taxTotal) * sign, doc.fxRate, baseCurrency);
  return { net: total - tax, tax, total };
}

function currencyRows(
  documents: readonly SalesDocumentInput[],
  baseCurrency: string,
): SalesCurrencyRow[] {
  const map = new Map<string, Figures & { documents: number }>();
  for (const doc of documents) {
    const sign = salesSign(doc.kind);
    const total = parseDecimal(doc.total) * sign;
    const tax = parseDecimal(doc.taxTotal) * sign;
    const row = map.get(doc.currency) ?? { ...zeroFigures(), documents: 0 };
    row.total += total;
    row.tax += tax;
    row.net += total - tax;
    row.documents += 1;
    map.set(doc.currency, row);
  }
  return [...map.entries()]
    .map(([currency, f]) => ({ currency, ...figuresOf(f), documents: f.documents }))
    .sort((a, b) =>
      a.currency === baseCurrency
        ? -1
        : b.currency === baseCurrency
          ? 1
          : a.currency.localeCompare(b.currency),
    );
}

/** Sales per customer over a period, in the main currency, net of credit notes. */
export function salesByCustomer(
  documents: readonly SalesDocumentInput[],
  baseCurrency: string,
): SalesByCustomer {
  const map = new Map<
    string,
    { contactId: string | null; name: string; f: Figures; documents: number; creditNotes: number }
  >();
  const totals = zeroFigures();
  let docCount = 0;
  let creditCount = 0;
  for (const doc of documents) {
    const f = documentBase(doc, baseCurrency);
    const key = doc.contactId ?? "";
    const row = map.get(key) ?? {
      contactId: doc.contactId,
      name: doc.contactName?.trim() || NO_CUSTOMER,
      f: zeroFigures(),
      documents: 0,
      creditNotes: 0,
    };
    row.f.net += f.net;
    row.f.tax += f.tax;
    row.f.total += f.total;
    totals.net += f.net;
    totals.tax += f.tax;
    totals.total += f.total;
    if (salesSign(doc.kind) < 0n) {
      row.creditNotes += 1;
      creditCount += 1;
    } else {
      row.documents += 1;
      docCount += 1;
    }
    map.set(key, row);
  }
  const rows = [...map.values()].sort(byAmountDesc((r) => r.f.net)).map((r) => ({
    contactId: r.contactId,
    name: r.name,
    ...figuresOf(r.f),
    documents: r.documents,
    creditNotes: r.creditNotes,
  }));
  return {
    currency: baseCurrency,
    rows,
    totals: { ...figuresOf(totals), documents: docCount, creditNotes: creditCount },
    currencies: currencyRows(documents, baseCurrency),
  };
}

// ---------------------------------------------------------------------------------------------
// Sales by item

export type SalesLineInput = {
  documentId: string;
  type: LineType;
  itemId: string | null;
  itemName: string | null;
  description: string;
  quantity: string;
  /** Without tax, after every discount, in the document's currency (unsigned). */
  net: string;
};

export type SalesByItemRow = {
  /** `item:<id>`, `text:<description>`, `discounts` or `shipping`. */
  key: string;
  itemId: string | null;
  name: string;
  /** "item": a saved item; "line": free text; "discount" and "shipping" are their own rows. */
  kind: "item" | "line" | "discount" | "shipping";
  /** Units sold, net of credit notes (null for discounts and shipping). */
  quantity: string | null;
  /** Sales without tax, in the main currency. */
  net: string;
  documents: number;
};

export type SalesByItem = {
  currency: string;
  /** Biggest first; discounts and shipping last. */
  rows: SalesByItemRow[];
  /** Equal to sales by customer's net total for the same documents. */
  total: string;
};

const MONEY_LINES: readonly LineType[] = ["item", "service", "hours", "discount"];

/**
 * Sales per item over a period, without tax, in the main currency. Lines from saved items are
 * grouped by item; free-text lines by their description. Shipping (what's left of a document's
 * net after its lines) and discount lines get rows of their own.
 */
export function salesByItem(
  documents: readonly SalesDocumentInput[],
  lines: readonly SalesLineInput[],
  baseCurrency: string,
): SalesByItem {
  const linesByDoc = new Map<string, SalesLineInput[]>();
  for (const line of lines) {
    if (!MONEY_LINES.includes(line.type)) continue;
    const list = linesByDoc.get(line.documentId) ?? [];
    list.push(line);
    linesByDoc.set(line.documentId, list);
  }
  type Acc = Omit<SalesByItemRow, "quantity" | "net" | "documents"> & {
    quantity: bigint | null;
    net: bigint;
    docs: Set<string>;
  };
  const map = new Map<string, Acc>();
  let total = 0n;

  const add = (
    key: string,
    seed: Omit<Acc, "net" | "docs" | "quantity">,
    docId: string,
    net: bigint,
    quantity: bigint | null,
  ) => {
    const acc = map.get(key) ?? {
      ...seed,
      quantity: quantity === null ? null : 0n,
      net: 0n,
      docs: new Set(),
    };
    acc.net += net;
    if (acc.quantity !== null && quantity !== null) acc.quantity += quantity;
    acc.docs.add(docId);
    map.set(key, acc);
  };

  for (const doc of documents) {
    const sign = salesSign(doc.kind);
    const docLines = linesByDoc.get(doc.id) ?? [];
    const docNet = parseDecimal(doc.total) - parseDecimal(doc.taxTotal);
    const lineNets = docLines.map((l) => parseDecimal(l.net));
    const shipping = docNet - lineNets.reduce((s, n) => s + n, 0n);
    const parts = shipping !== 0n ? [...lineNets, shipping] : lineNets;
    const based = convertParts(
      parts.map((p) => p * sign),
      docNet * sign,
      doc.fxRate,
      baseCurrency,
    );
    total += based.reduce((s, b) => s + b, 0n);
    docLines.forEach((line, i) => {
      const net = based[i] ?? 0n;
      if (line.type === "discount") {
        add(
          "discounts",
          { key: "discounts", itemId: null, name: "Discounts", kind: "discount" },
          doc.id,
          net,
          null,
        );
        return;
      }
      const quantity = parseDecimal(line.quantity) * sign;
      if (line.itemId) {
        const key = `item:${line.itemId}`;
        add(
          key,
          {
            key,
            itemId: line.itemId,
            name: line.itemName?.trim() || line.description.trim() || "Unnamed item",
            kind: "item",
          },
          doc.id,
          net,
          quantity,
        );
        return;
      }
      const text = line.description.trim().split("\n")[0]?.trim() ?? "";
      const key = `text:${text.toLowerCase()}`;
      add(
        key,
        { key, itemId: null, name: text || "Lines without a description", kind: "line" },
        doc.id,
        net,
        quantity,
      );
    });
    if (shipping !== 0n) {
      add(
        "shipping",
        { key: "shipping", itemId: null, name: "Shipping", kind: "shipping" },
        doc.id,
        based[based.length - 1] ?? 0n,
        null,
      );
    }
  }

  const last = (k: SalesByItemRow["kind"]) => (k === "discount" ? 1 : k === "shipping" ? 2 : 0);
  const rows = [...map.values()]
    .sort((a, b) => last(a.kind) - last(b.kind) || byAmountDesc<Acc>((r) => r.net)(a, b))
    .map((r) => ({
      key: r.key,
      itemId: r.itemId,
      name: r.name,
      kind: r.kind,
      quantity: r.quantity === null ? null : formatDecimal(r.quantity),
      net: formatDecimal(r.net),
      documents: r.docs.size,
    }));
  return { currency: baseCurrency, rows, total: formatDecimal(total) };
}

// ---------------------------------------------------------------------------------------------
// Tax summary

export type TaxDocumentInput = {
  id: string;
  kind: InvoiceDocumentKind;
  currency: string;
  fxRate: string | null;
  /** The document's stored tax total, in its currency. */
  taxTotal: string;
  /** Tax per rate, from core's `computeTotals` over the document's lines. */
  taxes: readonly { id: string; name: string; rate: string; taxable: string; amount: string }[];
};

export type TaxSummaryRow = {
  taxRateId: string;
  name: string;
  rate: string;
  /** Sales this rate applied to, without tax, in the main currency. */
  taxable: string;
  /** Tax collected, in the main currency. */
  tax: string;
  documents: number;
};

export type TaxSummary = {
  currency: string;
  /** Highest tax first. */
  rows: TaxSummaryRow[];
  /** Tax collected in all (equal to sales by customer's tax for the same documents). */
  totalTax: string;
  /** Per document currency, in that currency. Main currency first. */
  currencies: { currency: string; tax: string }[];
};

/**
 * Tax collected per rate over a period, from the documents (credit notes count negative), in the
 * main currency at each document's rate.
 */
export function invoiceTaxSummary(
  documents: readonly TaxDocumentInput[],
  baseCurrency: string,
): TaxSummary {
  const map = new Map<
    string,
    { name: string; rate: string; taxable: bigint; tax: bigint; docs: Set<string> }
  >();
  const currencies = new Map<string, bigint>();
  let totalTax = 0n;
  for (const doc of documents) {
    const sign = salesSign(doc.kind);
    const amounts = doc.taxes.map((t) => parseDecimal(t.amount) * sign);
    const whole = parseDecimal(doc.taxTotal) * sign;
    const tax = convertParts(amounts, whole, doc.fxRate, baseCurrency);
    currencies.set(doc.currency, (currencies.get(doc.currency) ?? 0n) + whole);
    if (!doc.taxes.length) {
      totalTax += toBase(whole, doc.fxRate, baseCurrency);
      continue;
    }
    doc.taxes.forEach((t, i) => {
      const row = map.get(t.id) ?? {
        name: t.name,
        rate: t.rate,
        taxable: 0n,
        tax: 0n,
        docs: new Set<string>(),
      };
      row.taxable += toBase(parseDecimal(t.taxable) * sign, doc.fxRate, baseCurrency);
      const part = tax[i] ?? 0n;
      row.tax += part;
      totalTax += part;
      row.docs.add(doc.id);
      map.set(t.id, row);
    });
  }
  const rows = [...map.entries()]
    .map(([taxRateId, r]) => ({ taxRateId, ...r }))
    .sort(byAmountDesc((r) => r.tax))
    .map((r) => ({
      taxRateId: r.taxRateId,
      name: r.name,
      rate: r.rate,
      taxable: formatDecimal(r.taxable),
      tax: formatDecimal(r.tax),
      documents: r.docs.size,
    }));
  return {
    currency: baseCurrency,
    rows,
    totalTax: formatDecimal(totalTax),
    currencies: [...currencies.entries()]
      .filter(([, tax]) => tax !== 0n)
      .map(([currency, tax]) => ({ currency, tax: formatDecimal(tax) }))
      .sort((a, b) =>
        a.currency === baseCurrency
          ? -1
          : b.currency === baseCurrency
            ? 1
            : a.currency.localeCompare(b.currency),
      ),
  };
}

// ---------------------------------------------------------------------------------------------
// Shares (for the bars beside each row)

/** Each value's share of the largest, from 0 to 1, without using money as floating point. */
export function shareOfLargest(values: readonly string[]): number[] {
  const units = values.map((v) => {
    const u = parseDecimal(v);
    return u < 0n ? 0n : u;
  });
  const max = units.reduce((m, u) => (u > m ? u : m), 0n);
  if (max === 0n) return units.map(() => 0);
  return units.map((u) => Number((u * 10_000n) / max) / 10_000);
}

// ---------------------------------------------------------------------------------------------
// CSV

function header(meta: ReportMeta, columns: string[]): CsvCell[][] {
  return [
    ["Company", meta.company],
    ["Report", meta.report],
    ["Period", meta.period],
    ["Currency", meta.currency],
    [],
    columns,
  ];
}

const bucketColumns = AGING_BUCKETS.map((b) => AGING_BUCKET_LABELS[b]);

export function arAgingCsv(aging: ArAging, meta: ReportMeta): string {
  const c = meta.currency;
  const amounts = (a: AgingAmounts) => [
    ...AGING_BUCKETS.map((b) => csvAmount(a[b], c)),
    csvAmount(a.total, c),
  ];
  const rows: CsvCell[][] = header(meta, [
    "Customer",
    "Document",
    "Issued",
    "Due",
    "Days overdue",
    "Document currency",
    "Balance in document currency",
    ...bucketColumns,
    "Total",
  ]);
  for (const customer of aging.customers) {
    for (const d of customer.documents) {
      const cells = AGING_BUCKETS.map((b) => (b === d.bucket ? csvAmount(d.baseBalance, c) : ""));
      rows.push([
        customer.name,
        d.numberText,
        d.issueDate,
        d.dueDate,
        String(d.daysOverdue),
        d.currency,
        csvAmount(d.balance, d.currency),
        ...cells,
        csvAmount(d.baseBalance, c),
      ]);
    }
    rows.push([
      `Total ${customer.name}`,
      null,
      null,
      null,
      null,
      null,
      null,
      ...amounts(customer.amounts),
    ]);
  }
  rows.push(["Total", null, null, null, null, null, null, ...amounts(aging.totals)]);
  if (aging.currencies.length > 1) {
    rows.push([], ["By document currency"], ["Currency", "Documents", ...bucketColumns, "Total"]);
    for (const cur of aging.currencies) {
      rows.push([
        cur.currency,
        String(cur.documents),
        ...AGING_BUCKETS.map((b) => csvAmount(cur.amounts[b], cur.currency)),
        csvAmount(cur.amounts.total, cur.currency),
      ]);
    }
  }
  return toCsv(rows);
}

export function salesByCustomerCsv(report: SalesByCustomer, meta: ReportMeta): string {
  const c = meta.currency;
  const rows: CsvCell[][] = header(meta, [
    "Customer",
    "Documents",
    "Credit notes",
    "Sales before tax",
    "Tax",
    "Total",
  ]);
  for (const r of report.rows) {
    rows.push([
      r.name,
      String(r.documents),
      String(r.creditNotes),
      csvAmount(r.net, c),
      csvAmount(r.tax, c),
      csvAmount(r.total, c),
    ]);
  }
  const t = report.totals;
  rows.push([
    "Total",
    String(t.documents),
    String(t.creditNotes),
    csvAmount(t.net, c),
    csvAmount(t.tax, c),
    csvAmount(t.total, c),
  ]);
  if (report.currencies.length > 1) {
    rows.push(
      [],
      ["By document currency"],
      ["Currency", "Documents", "Sales before tax", "Tax", "Total"],
    );
    for (const cur of report.currencies) {
      rows.push([
        cur.currency,
        String(cur.documents),
        csvAmount(cur.net, cur.currency),
        csvAmount(cur.tax, cur.currency),
        csvAmount(cur.total, cur.currency),
      ]);
    }
  }
  return toCsv(rows);
}

export function salesByItemCsv(report: SalesByItem, meta: ReportMeta): string {
  const c = meta.currency;
  const rows: CsvCell[][] = header(meta, ["Item", "Quantity", "Documents", "Sales before tax"]);
  for (const r of report.rows) {
    rows.push([r.name, r.quantity, String(r.documents), csvAmount(r.net, c)]);
  }
  rows.push(["Total", null, null, csvAmount(report.total, c)]);
  return toCsv(rows);
}

export function invoiceTaxSummaryCsv(
  report: TaxSummary,
  meta: ReportMeta,
  rateLabel: (row: TaxSummaryRow) => string,
): string {
  const c = meta.currency;
  const rows: CsvCell[][] = header(meta, ["Rate", "Documents", "Taxable sales", "Tax collected"]);
  for (const r of report.rows) {
    rows.push([rateLabel(r), String(r.documents), csvAmount(r.taxable, c), csvAmount(r.tax, c)]);
  }
  rows.push(["Total", null, null, csvAmount(report.totalTax, c)]);
  if (report.currencies.length > 1) {
    rows.push([], ["By document currency"], ["Currency", "Tax collected"]);
    for (const cur of report.currencies)
      rows.push([cur.currency, csvAmount(cur.tax, cur.currency)]);
  }
  return toCsv(rows);
}
