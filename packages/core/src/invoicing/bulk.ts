import { minorUnits } from "../currency";
import { readCsvTable } from "../import/csv";
import { divRound, formatDecimal, isDecimal, parseDecimal, roundUnits } from "../money";
import { type CustomFieldDef, checkCustomFieldValues, customFieldsFor } from "./custom-fields";
import { isPaymentTerms, PAYMENT_TERMS, type PaymentTerms } from "./terms";

/**
 * Bulk invoicing from a spreadsheet (Invoicing Pro, `invoicing.bulk`). A CSV is read, its columns
 * are matched to fields (guessed from the headers, then confirmed by the person), and every row
 * is checked before anything is made. Rows that share an "Invoice" value become one document with
 * several lines; a blank one makes a document of its own. Pure: the screen shows the result, and
 * the server makes the drafts in small batches from the same shape.
 */

export const BULK_FIELDS = [
  "group",
  "customerName",
  "customerEmail",
  "customerAddress",
  "currency",
  "issueDate",
  "dueDate",
  "terms",
  "reference",
  "poNumber",
  "notes",
  "item",
  "description",
  "quantity",
  "unitPrice",
  "taxes",
  "discountPercent",
] as const;
export type BulkField = (typeof BULK_FIELDS)[number];

export const BULK_FIELD_INFO: Record<BulkField, { label: string; hint: string }> = {
  group: {
    label: "Invoice",
    hint: "Rows with the same value become one invoice. Leave blank for one invoice per row.",
  },
  customerName: { label: "Customer name", hint: "New customers are added." },
  customerEmail: { label: "Customer email", hint: "Finds the customer, and where it's sent." },
  customerAddress: { label: "Customer address", hint: "Used only for new customers." },
  currency: { label: "Currency", hint: "Three letters, like AED or CAD. Blank: your main one." },
  issueDate: { label: "Date", hint: "YYYY-MM-DD. Blank: today." },
  dueDate: { label: "Due date", hint: "YYYY-MM-DD. Blank: from the terms." },
  terms: { label: "Terms", hint: "net_30, due_on_receipt… Blank: your default." },
  reference: { label: "Reference", hint: "" },
  poNumber: { label: "PO number", hint: "" },
  notes: { label: "Notes", hint: "" },
  item: { label: "Saved item", hint: "The name of an item you've saved." },
  description: { label: "Description", hint: "What the line is for." },
  quantity: { label: "Quantity", hint: "Blank: 1." },
  unitPrice: { label: "Price", hint: "Blank: the saved item's price." },
  taxes: { label: "Tax", hint: "Tax rate names; several with a semicolon." },
  discountPercent: { label: "Discount %", hint: "" },
};

/** Words a header may use for each field, lower case without punctuation. */
const SYNONYMS: Record<BulkField, string[]> = {
  group: ["invoice", "invoice ref", "invoice id", "group", "document", "invoice number", "ref id"],
  customerName: ["customer", "customer name", "client", "client name", "name", "bill to"],
  customerEmail: ["email", "customer email", "client email", "e mail"],
  customerAddress: ["address", "customer address", "billing address"],
  currency: ["currency", "ccy"],
  issueDate: ["date", "issue date", "invoice date"],
  dueDate: ["due", "due date", "due on"],
  terms: ["terms", "payment terms"],
  reference: ["reference", "your reference", "project"],
  poNumber: ["po", "po number", "purchase order"],
  notes: ["notes", "note", "memo"],
  item: ["item", "saved item", "product", "service", "sku"],
  description: ["description", "line", "details", "line description"],
  quantity: ["quantity", "qty", "hours", "units"],
  unitPrice: ["price", "unit price", "rate", "amount", "unit cost"],
  taxes: ["tax", "taxes", "tax rate", "vat", "gst", "hst"],
  discountPercent: ["discount", "discount %", "discount percent"],
};

export const BULK_LIMITS = { rows: 1000, documents: 200, linesPerDocument: 200 } as const;

/** For each field, the column it comes from (an index into the headers), or null. */
export type BulkMapping = Partial<Record<BulkField, number | null>> & {
  /** Document custom fields by key → column. */
  customFields?: Record<string, number | null>;
};

export type BulkLine = {
  item: string | null;
  description: string;
  quantity: string;
  unitPrice: string | null;
  taxes: string[];
  discountPercent: string | null;
};

export type BulkDocument = {
  /** The "Invoice" value, or "row 5" for an ungrouped row. */
  key: string;
  /** The file lines it came from (1-based, counting the header). */
  rows: number[];
  customer: { name: string | null; email: string | null; address: string | null };
  currency: string;
  issueDate: string;
  dueDate: string | null;
  terms: PaymentTerms | null;
  reference: string | null;
  poNumber: string | null;
  notes: string | null;
  lines: BulkLine[];
  customFields: Record<string, string>;
  /** Lines with a price, before tax and document discounts; null when every price comes from a saved item. */
  subtotal: string | null;
  /** Some line takes its price from a saved item, so the subtotal is partial. */
  priceFromItems: boolean;
};

export type BulkProblem = {
  row: number;
  field: BulkField | "file" | `field:${string}`;
  message: string;
};

export type BulkPlan = {
  documents: BulkDocument[];
  /** Every problem, by file line. A document with a problem isn't made. */
  problems: BulkProblem[];
  /** Keys of documents that have no problems and can be made. */
  ready: string[];
  rowCount: number;
};

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[_\-./]+/g, " ")
    .replace(/[^a-z0-9% ]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Matches headers to fields by name; each column is used once. */
export function guessBulkMapping(
  headers: readonly string[],
  customFields: readonly CustomFieldDef[] = [],
): BulkMapping {
  const mapping: BulkMapping = {};
  const used = new Set<number>();
  const names = headers.map(norm);
  // Exact names for every field first, so "Due date" isn't taken by "Date" (which would match it
  // loosely), and "Customer email" isn't taken by "Customer".
  for (const field of BULK_FIELDS) {
    const index = names.findIndex((n, i) => !used.has(i) && SYNONYMS[field].includes(n));
    mapping[field] = index === -1 ? null : index;
    if (index !== -1) used.add(index);
  }
  for (const field of BULK_FIELDS) {
    if (mapping[field] !== null || field === "group" || field === "customerName") continue;
    const index = names.findIndex(
      (n, i) => !used.has(i) && SYNONYMS[field].some((w) => n.endsWith(` ${w}`)),
    );
    mapping[field] = index === -1 ? null : index;
    if (index !== -1) used.add(index);
  }
  const custom: Record<string, number | null> = {};
  for (const def of customFieldsFor(customFields, "document")) {
    const index = names.findIndex(
      (n, i) => !used.has(i) && (n === norm(def.label) || n === norm(def.key)),
    );
    custom[def.key] = index === -1 ? null : index;
    if (index !== -1) used.add(index);
  }
  mapping.customFields = custom;
  return mapping;
}

const DATE = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/;

function isoDate(value: string): string | null {
  const m = DATE.exec(value.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) {
    return null;
  }
  return `${m[1]}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** "1,250.00", "$1250", "1 250" → "1250.00"; null when it isn't a number. */
function amount(value: string): string | null {
  const cleaned = value
    .trim()
    .replace(/[\s,]/g, "")
    .replace(/^[^\d.-]+/, "");
  if (!cleaned || !isDecimal(cleaned)) return null;
  try {
    parseDecimal(cleaned);
  } catch {
    return null;
  }
  return cleaned;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Turns the CSV rows into documents and problems. Nothing is looked up here: saved items and tax
 * rates are checked against the names given (`itemNames`, `taxNames`, lower case) when provided.
 */
export function planBulkDocuments(input: {
  csv: string;
  mapping: BulkMapping;
  baseCurrency: string;
  today: string;
  defaultTerms?: string | null;
  itemNames?: readonly string[];
  taxNames?: readonly string[];
  customFields?: readonly CustomFieldDef[];
}): BulkPlan {
  const table = readCsvTable(input.csv);
  const problems: BulkProblem[] = [];
  if (table.headers.length === 0) {
    return {
      documents: [],
      problems: [{ row: 1, field: "file", message: "The file is empty." }],
      ready: [],
      rowCount: 0,
    };
  }
  if (table.rows.length > BULK_LIMITS.rows) {
    problems.push({
      row: 1,
      field: "file",
      message: `A file can have up to ${BULK_LIMITS.rows} rows; this one has ${table.rows.length}. Split it.`,
    });
    return { documents: [], problems, ready: [], rowCount: table.rows.length };
  }
  const m = input.mapping;
  const items = input.itemNames ? new Set(input.itemNames.map((n) => n.toLowerCase())) : null;
  const taxes = input.taxNames ? new Set(input.taxNames.map((n) => n.toLowerCase())) : null;
  const cell = (row: string[], field: BulkField): string => {
    const i = m[field];
    return i === null || i === undefined ? "" : (row[i] ?? "").trim();
  };
  const docs = new Map<string, BulkDocument>();
  const bad = new Set<string>();

  table.rows.forEach((row, index) => {
    const line = table.lineNumbers[index] ?? index + 2;
    if (row.every((v) => !v.trim())) return;
    const problem = (field: BulkProblem["field"], message: string) => {
      problems.push({ row: line, field, message });
    };
    const group = cell(row, "group");
    const key = group || `row ${line}`;
    let doc = docs.get(key);
    if (!doc) {
      if (docs.size >= BULK_LIMITS.documents) {
        problem("file", `Up to ${BULK_LIMITS.documents} documents at a time. Split the file.`);
        bad.add(key);
        return;
      }
      const currency = (cell(row, "currency") || input.baseCurrency).toUpperCase();
      if (!/^[A-Z]{3}$/.test(currency)) problem("currency", `"${currency}" isn't a currency code.`);
      const issueRaw = cell(row, "issueDate");
      const issueDate = issueRaw ? isoDate(issueRaw) : input.today;
      if (!issueDate) problem("issueDate", `"${issueRaw}" isn't a date. Use YYYY-MM-DD.`);
      const dueRaw = cell(row, "dueDate");
      const dueDate = dueRaw ? isoDate(dueRaw) : null;
      if (dueRaw && !dueDate) problem("dueDate", `"${dueRaw}" isn't a date. Use YYYY-MM-DD.`);
      if (dueDate && issueDate && dueDate < issueDate) {
        problem("dueDate", "The due date is before the date.");
      }
      const termsRaw = cell(row, "terms")
        .toLowerCase()
        .replace(/[\s-]+/g, "_");
      const terms = termsRaw
        ? isPaymentTerms(termsRaw)
          ? termsRaw
          : null
        : input.defaultTerms && isPaymentTerms(input.defaultTerms)
          ? input.defaultTerms
          : null;
      if (terms === "custom" && !dueDate) {
        problem("terms", "Custom terms need a due date.");
      }
      if (termsRaw && !terms) {
        problem(
          "terms",
          `Terms must be one of: ${PAYMENT_TERMS.filter((t) => t !== "custom").join(", ")}.`,
        );
      }
      const name = cell(row, "customerName") || null;
      const email = cell(row, "customerEmail") || null;
      if (!name && !email) problem("customerName", "Give the customer's name or email.");
      if (email && !EMAIL.test(email))
        problem("customerEmail", `"${email}" isn't an email address.`);
      const rawCustom: Record<string, string> = {};
      for (const [k, i] of Object.entries(m.customFields ?? {})) {
        if (i !== null && i !== undefined) rawCustom[k] = (row[i] ?? "").trim();
      }
      const checked = checkCustomFieldValues(input.customFields ?? [], "document", rawCustom);
      for (const [k, message] of Object.entries(checked.errors)) problem(`field:${k}`, message);
      doc = {
        key,
        rows: [],
        customer: { name, email, address: cell(row, "customerAddress") || null },
        currency,
        issueDate: issueDate ?? input.today,
        dueDate,
        terms: dueDate ? "custom" : terms,
        reference: cell(row, "reference") || null,
        poNumber: cell(row, "poNumber") || null,
        notes: cell(row, "notes") || null,
        lines: [],
        customFields: checked.values,
        subtotal: null,
        priceFromItems: false,
      };
      docs.set(key, doc);
      if (problems.some((p) => p.row === line)) bad.add(key);
    }
    const before = problems.length;
    doc.rows.push(line);
    const item = cell(row, "item") || null;
    const description = cell(row, "description");
    if (!item && !description) problem("description", "Give a description or a saved item.");
    if (item && items && !items.has(item.toLowerCase())) {
      problem("item", `There's no saved item called "${item}".`);
    }
    const qtyRaw = cell(row, "quantity");
    const quantity = qtyRaw ? amount(qtyRaw) : "1";
    if (!quantity) problem("quantity", `"${qtyRaw}" isn't a number.`);
    const priceRaw = cell(row, "unitPrice");
    const unitPrice = priceRaw ? amount(priceRaw) : null;
    if (priceRaw && !unitPrice) problem("unitPrice", `"${priceRaw}" isn't an amount.`);
    if (!priceRaw && !item) problem("unitPrice", "Give a price, or a saved item that has one.");
    const taxList = cell(row, "taxes")
      .split(/[;|]/)
      .map((t) => t.trim())
      .filter(Boolean);
    for (const t of taxList) {
      if (taxes && !taxes.has(t.toLowerCase()))
        problem("taxes", `There's no tax rate called "${t}".`);
    }
    const discRaw = cell(row, "discountPercent").replace(/%$/, "");
    const discountPercent = discRaw ? amount(discRaw) : null;
    if (discRaw && (!discountPercent || parseDecimal(discountPercent) > parseDecimal("100"))) {
      problem("discountPercent", `"${discRaw}" isn't a percent between 0 and 100.`);
    }
    if (doc.lines.length >= BULK_LIMITS.linesPerDocument) {
      problem("group", `An invoice can have up to ${BULK_LIMITS.linesPerDocument} lines.`);
    }
    // Rows in one invoice must agree on its customer and currency.
    if (doc.rows.length > 1) {
      const name = cell(row, "customerName");
      const email = cell(row, "customerEmail");
      if ((name && name !== doc.customer.name) || (email && email !== doc.customer.email)) {
        problem("customerName", `Rows of invoice "${doc.key}" name different customers.`);
      }
      const currency = cell(row, "currency").toUpperCase();
      if (currency && currency !== doc.currency) {
        problem("currency", `Rows of invoice "${doc.key}" use different currencies.`);
      }
    }
    if (problems.length > before) bad.add(key);
    doc.lines.push({
      item,
      description,
      quantity: quantity ?? "1",
      unitPrice,
      taxes: taxList,
      discountPercent,
    });
  });

  for (const doc of docs.values()) {
    let decimals = 2;
    try {
      decimals = minorUnits(doc.currency);
    } catch {
      decimals = 2;
    }
    let sum = 0n;
    let priced = 0;
    for (const l of doc.lines) {
      if (!l.unitPrice) {
        doc.priceFromItems = true;
        continue;
      }
      try {
        let units = roundUnits(
          divRound(parseDecimal(l.quantity) * parseDecimal(l.unitPrice), 10000n),
          decimals,
        );
        if (l.discountPercent) {
          units -= roundUnits(
            divRound(units * parseDecimal(l.discountPercent), parseDecimal("100")),
            decimals,
          );
        }
        sum += units;
        priced++;
      } catch {
        // Already reported.
      }
    }
    doc.subtotal = priced ? formatDecimal(sum) : null;
  }

  const documents = [...docs.values()];
  if (documents.length === 0 && problems.length === 0) {
    problems.push({ row: 1, field: "file", message: "There are no rows to invoice." });
  }
  return {
    documents,
    problems,
    ready: documents.filter((d) => !bad.has(d.key)).map((d) => d.key),
    rowCount: table.rows.length,
  };
}

/** Problems by document, for the preview table. */
export function bulkProblemsFor(plan: BulkPlan, doc: BulkDocument): BulkProblem[] {
  const rows = new Set(doc.rows);
  return plan.problems.filter((p) => rows.has(p.row));
}

/** The example CSV offered for download: two invoices, one with two lines. Synthetic data. */
export const BULK_TEMPLATE_CSV = [
  "Invoice,Customer name,Customer email,Currency,Date,Terms,Reference,Description,Quantity,Price,Tax",
  "A1,Atlas Interiors,accounts@atlas.example,AED,2026-12-01,net_30,December retainer,Design retainer,1,4500,VAT",
  "A1,Atlas Interiors,accounts@atlas.example,AED,2026-12-01,net_30,December retainer,Extra revisions (hours),6,180,VAT",
  "B1,Harbour Coffee,hello@harbour.example,AED,2026-12-01,net_15,,Menu photography,1,2200,VAT",
].join("\n");
