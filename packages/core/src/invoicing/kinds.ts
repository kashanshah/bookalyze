/**
 * Every kind of document Invoicing issues. One table holds them all (`documents.kind`); what a
 * kind does in the books, how it is numbered and what it may turn into lives here.
 */

export const INVOICE_DOCUMENT_KINDS = [
  "invoice",
  "quote",
  "proforma",
  "credit_note",
  "debit_note",
  "sales_receipt",
  "delivery_note",
  "commercial_invoice",
  "deposit_invoice",
] as const;

export type InvoiceDocumentKind = (typeof INVOICE_DOCUMENT_KINDS)[number];

export type InvoiceDocumentKindInfo = {
  kind: InvoiceDocumentKind;
  /** "Invoice". The printed title may differ (a "Tax invoice" when registered). */
  label: string;
  /** "Invoices", for lists and navigation. */
  plural: string;
  /** Short help shown when choosing a kind. */
  hint: string;
  /** Default number prefix, e.g. "INV-". */
  prefix: string;
  /**
   * What it does in the books when issued:
   *  - "receivable": Dr Accounts receivable, Cr income and tax (invoices, debit notes)
   *  - "reverse": Cr Accounts receivable, Dr income and tax (credit notes)
   *  - "paid": a sale paid on the spot, Dr bank, Cr income and tax (sales receipts)
   *  - "none": a document only (quotes, proformas, delivery notes)
   */
  posting: "receivable" | "reverse" | "paid" | "none";
  /** Whether payments can be recorded against it. */
  payable: boolean;
  /** Whether it carries a due date. */
  hasDueDate: boolean;
  /** Whether it carries an "valid until" date (quotes). */
  hasExpiry: boolean;
  /** Whether prices are shown (a delivery note lists goods only). */
  showsPrices: boolean;
  /** Kinds it can be turned into in one click. */
  convertsTo: readonly InvoiceDocumentKind[];
  /** Arabic title for bilingual templates. */
  arabic: string;
};

export const INVOICE_DOCUMENT_KIND_INFO: Record<InvoiceDocumentKind, InvoiceDocumentKindInfo> = {
  invoice: {
    kind: "invoice",
    label: "Invoice",
    plural: "Invoices",
    hint: "Ask a customer to pay for goods or work.",
    prefix: "INV-",
    posting: "receivable",
    payable: true,
    hasDueDate: true,
    hasExpiry: false,
    showsPrices: true,
    convertsTo: ["credit_note", "delivery_note"],
    arabic: "فاتورة",
  },
  quote: {
    kind: "quote",
    label: "Quote",
    plural: "Quotes",
    hint: "A price offer the customer can accept online. Becomes an invoice in one click.",
    prefix: "QUO-",
    posting: "none",
    payable: false,
    hasDueDate: false,
    hasExpiry: true,
    showsPrices: true,
    convertsTo: ["invoice", "proforma", "deposit_invoice"],
    arabic: "عرض سعر",
  },
  proforma: {
    kind: "proforma",
    label: "Proforma invoice",
    plural: "Proforma invoices",
    hint: "A preliminary invoice before the sale, for customs or prepayment. Not in the books.",
    prefix: "PRO-",
    posting: "none",
    payable: false,
    hasDueDate: true,
    hasExpiry: true,
    showsPrices: true,
    convertsTo: ["invoice"],
    arabic: "فاتورة مبدئية",
  },
  credit_note: {
    kind: "credit_note",
    label: "Credit note",
    plural: "Credit notes",
    hint: "Take back all or part of an invoice: a refund, a return or a correction.",
    prefix: "CN-",
    posting: "reverse",
    payable: false,
    hasDueDate: false,
    hasExpiry: false,
    showsPrices: true,
    convertsTo: [],
    arabic: "إشعار دائن",
  },
  debit_note: {
    kind: "debit_note",
    label: "Debit note",
    plural: "Debit notes",
    hint: "Charge a customer more on an earlier invoice.",
    prefix: "DN-",
    posting: "receivable",
    payable: true,
    hasDueDate: true,
    hasExpiry: false,
    showsPrices: true,
    convertsTo: [],
    arabic: "إشعار مدين",
  },
  sales_receipt: {
    kind: "sales_receipt",
    label: "Sales receipt",
    plural: "Sales receipts",
    hint: "A sale paid on the spot: no amount left to collect.",
    prefix: "SR-",
    posting: "paid",
    payable: false,
    hasDueDate: false,
    hasExpiry: false,
    showsPrices: true,
    convertsTo: [],
    arabic: "إيصال بيع",
  },
  delivery_note: {
    kind: "delivery_note",
    label: "Delivery note",
    plural: "Delivery notes",
    hint: "Goods sent, without prices. For the parcel or the warehouse.",
    prefix: "DEL-",
    posting: "none",
    payable: false,
    hasDueDate: false,
    hasExpiry: false,
    showsPrices: false,
    convertsTo: [],
    arabic: "إشعار تسليم",
  },
  commercial_invoice: {
    kind: "commercial_invoice",
    label: "Commercial invoice",
    plural: "Commercial invoices",
    hint: "For exports: HS codes, country of origin, weights and Incoterms for customs.",
    prefix: "CI-",
    posting: "receivable",
    payable: true,
    hasDueDate: true,
    hasExpiry: false,
    showsPrices: true,
    convertsTo: ["credit_note"],
    arabic: "فاتورة تجارية",
  },
  deposit_invoice: {
    kind: "deposit_invoice",
    label: "Deposit invoice",
    plural: "Deposit invoices",
    hint: "Ask for a deposit or retainer before the work starts.",
    prefix: "DEP-",
    posting: "receivable",
    payable: true,
    hasDueDate: true,
    hasExpiry: false,
    showsPrices: true,
    convertsTo: ["credit_note"],
    arabic: "فاتورة دفعة مقدمة",
  },
};

export function isDocumentKind(value: string): value is InvoiceDocumentKind {
  return (INVOICE_DOCUMENT_KINDS as readonly string[]).includes(value);
}

export function documentKindInfo(kind: InvoiceDocumentKind): InvoiceDocumentKindInfo {
  return INVOICE_DOCUMENT_KIND_INFO[kind];
}

/** Whether a kind can be converted into another. */
export function canConvert(from: InvoiceDocumentKind, to: InvoiceDocumentKind): boolean {
  return INVOICE_DOCUMENT_KIND_INFO[from].convertsTo.includes(to);
}

/** Kinds that post to the books when issued. */
export function postsToBooks(kind: InvoiceDocumentKind): boolean {
  return INVOICE_DOCUMENT_KIND_INFO[kind].posting !== "none";
}
