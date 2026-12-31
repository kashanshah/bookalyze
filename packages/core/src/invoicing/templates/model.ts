import { DEFAULT_ACCENT, isDarkColor, normalizeHexColor } from "../../commerce/brand";
import { salesTaxName } from "../../commerce/invoices";
import {
  type CustomFieldDef,
  type PrintedCustomField,
  printedCustomFields,
  readCustomFieldValues,
  readPrintedCustomFields,
} from "../custom-fields";
import {
  type EarlyDiscountTerms,
  earlyDiscountOffer,
  effectiveEarlyDiscount,
  readDocumentEarlyDiscount,
} from "../early-discount";
import { documentKindInfo, type InvoiceDocumentKind } from "../kinds";
import { lineNaColumns } from "../line-na";
import { payNowTurnedOff } from "../pay-now";
import { applyPaymentsToSchedule, type MilestoneState, readSchedule } from "../schedules";
import type { DocumentStatus } from "../status";
import { isFirstInvoiceOnly, readSubscriptionPeriod, subscriptionPer } from "../subscription";
import { isPaymentTerms, PAYMENT_TERMS_LABELS } from "../terms";
import {
  computeTotals,
  type Discount,
  type DocumentTotals,
  isPricedLine,
  type LineType,
  type TaxMode,
  type TaxRef,
} from "../totals";
import type { MetaField } from "./design";
import {
  formatAmount,
  formatDocumentDate,
  formatMoneyText,
  formatPercent,
  formatQuantity,
  isZeroAmount,
} from "./format";
import { arabicLabels, labelOverride, type ResolvedLabels, resolveLabels } from "./labels";

/**
 * The render model: everything a template prints, already worked out and formatted as display
 * strings. Templates (built-in designs and uploaded HTML) never compute: they only place these
 * strings. `buildRenderModel` is pure and runs the same in the browser (the editor's live
 * preview) and on the server (the PDF).
 */

// ---------------------------------------------------------------------------------------------
// Inputs

/** A document as stored (`documents`), in the shape the renderer needs. */
export type RenderDocumentInput = {
  kind: InvoiceDocumentKind;
  /** The printed number; null for a draft. */
  numberText: string | null;
  status: DocumentStatus;
  currency: string;
  issueDate: string;
  dueDate: string | null;
  expiryDate: string | null;
  terms: string | null;
  taxMode: TaxMode;
  /** A title printed instead of the kind's. */
  title: string | null;
  reference: string | null;
  poNumber: string | null;
  notes: string | null;
  footer: string | null;
  discount: Discount | null;
  shipping: string | null;
  shippingTaxes?: readonly TaxRef[];
  amountPaid: string;
  /** The number of the document it relates to (the invoice a credit note corrects). */
  relatedNumber?: string | null;
  /** `documents.data`: the printed snapshot (see `DocumentData`). */
  data?: Record<string, unknown> | null;
};

export type RenderLineInput = {
  type: LineType;
  description: string;
  quantity: string;
  unit: string | null;
  unitPrice: string;
  discount: Discount | null;
  taxes: readonly TaxRef[];
  /** `document_lines.data`: sku, hsCode, origin, weight and custom fields. */
  data?: Record<string, unknown> | null;
};

/** A customer or ship-to address as printed. */
export type RenderParty = {
  name: string;
  /** A business customer's contact person, printed "Attn: …" under its name. */
  contactName?: string | null;
  company?: string | null;
  email?: string | null;
  phone?: string | null;
  taxNumber?: string | null;
  address?: string | null;
  /** A customer's custom field values by key (Invoicing Pro), for drafts and previews. */
  customFieldValues?: Record<string, string> | null;
};

/** The company sending the document. */
export type RenderSeller = {
  legalName: string;
  tradeName?: string | null;
  address?: string | null;
  email?: string | null;
  phone?: string | null;
  website?: string | null;
  /** Only when registered to charge tax. */
  taxNumber?: string | null;
  tradeLicense?: string | null;
  /** ISO country, for the tax's name ("VAT", "GST/HST"). */
  countryCode: string;
  /** Registered to charge tax in its country (`invoiceRegistration`). */
  registered: boolean;
};

/** The company's brand, with its images as URLs the renderer may load (data: or our assets). */
export type RenderBrand = {
  accentColor: string | null;
  footer: string | null;
  nameArabic: string | null;
  logoUrl: string | null;
  /** Points. */
  logoHeight: number;
  /**
   * A letterhead's reserved margins (points). The letterhead itself is drawn under the PDF by the
   * server; `previewImageUrl` shows an image letterhead behind the on-screen preview.
   */
  letterhead: {
    top: number;
    bottom: number;
    left: number;
    right: number;
    pages: "first" | "all";
    previewImageUrl?: string | null;
  } | null;
};

export type RenderSettings = {
  /** How to pay without a card: bank details, IBAN, e-Transfer. */
  paymentInstructions: string | null;
  /** Pay now: the hosted payment link, or `enabled` without a URL for previews. */
  payNow?: { enabled: boolean; url: string | null } | null;
  /** Pro: renamed or translated labels, keyed by the English text. */
  labels?: Record<string, string> | null;
  /** Free invoicing prints "Made with Bookalyze" whatever the design says. */
  forceBadge?: boolean;
  /**
   * Pro: the company's custom fields. A draft prints its values through these (an empty list
   * prints none); an issued document prints the list frozen when it was issued.
   */
  customFieldDefs?: readonly CustomFieldDef[] | null;
  /** The company's today, for overdue milestones. Without it no milestone shows as overdue. */
  today?: string | null;
  /**
   * Pro: the company's early-payment discount, for drafts that don't set their own. Issued
   * documents print the terms frozen on them (`data.earlyDiscount`).
   */
  earlyDiscount?: EarlyDiscountTerms | null;
};

/**
 * What `documents.data` holds: a snapshot taken when the document is issued, so later edits to
 * the company or customer never change it. Drafts may leave parts out; the live records fill in.
 */
export type DocumentData = {
  seller?: Partial<RenderSeller>;
  customer?: RenderParty | null;
  shipTo?: RenderParty | null;
  titleArabic?: string;
  /** Commercial invoices. */
  export?: {
    incoterms?: string;
    originCountry?: string;
    exportReason?: string;
    grossWeight?: string;
    packages?: string;
  };
  /** Marketplace order invoices. */
  order?: { orderNumber?: string; marketplace?: string; purchasedOn?: string };
  /** Printed document custom fields, frozen when issued. */
  customFields?: PrintedCustomField[];
  /** Document custom field values by key (drafts work the printed list out from these). */
  customFieldValues?: Record<string, string>;
  /** Printed customer custom fields, frozen when issued. */
  customerFields?: PrintedCustomField[];
  /** Pro: deposits and milestones (see `schedules.ts`). */
  schedule?: ReturnType<typeof readSchedule>;
};

export type RenderInput = {
  document: RenderDocumentInput;
  lines: readonly RenderLineInput[];
  /** Worked out from the lines when left out. */
  totals?: DocumentTotals;
  contact: RenderParty | null;
  seller: RenderSeller;
  brand: RenderBrand;
  settings: RenderSettings;
};

// ---------------------------------------------------------------------------------------------
// The model

export type LabelPair = { en: string; ar: string };

export type RenderModelLine = {
  type: LineType;
  /** "heading", "text" and "subtotal" rows only shape the printout. */
  priced: boolean;
  isHeading: boolean;
  isText: boolean;
  isSubtotal: boolean;
  isDiscount: boolean;
  /** 1, 2, 3… for priced lines; "" for the others. */
  position: string;
  description: string;
  sku: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  discount: string;
  /** Tax rates on the line: "5%", "5% + 9.975%". */
  tax: string;
  /** The line's amount (before the document discount), or the running subtotal on a subtotal row. */
  amount: string;
  hsCode: string;
  origin: string;
  weight: string;
  customFields: PrintedCustomField[];
  /** Line custom fields by key, for `{{fields.key}}` in uploaded templates. */
  fields: Record<string, string>;
};

export type RenderModelMeta = { field: MetaField | "custom"; label: LabelPair; value: string };

export type RenderModelTax = { label: string; rate: string; taxable: string; amount: string };

export type RenderModel = {
  kind: InvoiceDocumentKind;
  status: DocumentStatus;
  /** "Tax invoice", "Quote", or the document's own title. */
  title: string;
  titleArabic: string;
  /** The printed number, or "Draft". */
  number: string;
  isDraft: boolean;
  currency: string;
  showPrices: boolean;
  taxInclusive: boolean;
  /** A word stamped across the page: "Draft", "Void", "Paid". */
  stamp: { label: LabelPair; tone: "muted" | "danger" | "success" } | null;
  labels: ResolvedLabels;
  labelsArabic: ResolvedLabels;
  seller: {
    name: string;
    nameArabic: string;
    tradeName: string;
    addressLines: string[];
    email: string;
    phone: string;
    website: string;
    taxNumber: string;
    taxNumberLabel: string;
    tradeLicense: string;
    /** "Not registered for VAT." when it matters. */
    registrationNote: string;
  };
  customer: {
    name: string;
    /** The contact person ("" when none). */
    contactName: string;
    company: string;
    addressLines: string[];
    email: string;
    phone: string;
    taxNumber: string;
    customFields: PrintedCustomField[];
  } | null;
  shipTo: { name: string; addressLines: string[] } | null;
  meta: RenderModelMeta[];
  dates: { issue: string; due: string; expiry: string };
  lines: RenderModelLine[];
  /** Which optional line columns have anything in them. */
  lineColumnsUsed: {
    unit: boolean;
    discount: boolean;
    tax: boolean;
    hsCode: boolean;
    origin: boolean;
    weight: boolean;
  };
  totals: {
    subtotal: string;
    discount: string;
    discountLabel: string;
    shipping: string;
    taxes: RenderModelTax[];
    taxTotal: string;
    /** The total, with " / year" (or the period) on a subscription's invoice. */
    total: string;
    /** A subscription's period ("year", "2 months"); "" otherwise. */
    per: string;
    /**
     * A subscription's first invoice that carries a one-off charge (a setup fee): what each later
     * invoice comes to, with its period ("CA$45.20 / month"). The total then has no period.
     */
    afterwards: string;
    totalLabel: LabelPair;
    paid: string;
    balance: string;
    /** Something sits between the subtotal and the total (discount, shipping, tax). */
    hasAdjustments: boolean;
    hasDiscount: boolean;
    hasShipping: boolean;
    hasTax: boolean;
    hasPayments: boolean;
    payable: boolean;
  };
  exportDetails: { label: LabelPair; value: string }[];
  /** Printed document custom fields (also among `meta`). */
  customFields: PrintedCustomField[];
  /** "Pay by 12 Dec 2026 and save AED 20.00": shown while the document is open or a draft. */
  earlyDiscount: {
    percent: string;
    deadline: string;
    amount: string;
    discountedTotal: string;
  } | null;
  /** Deposits and milestones, with what's been paid applied in order. */
  schedule: {
    label: string;
    dueDate: string;
    amount: string;
    paid: string;
    balance: string;
    state: MilestoneState;
  }[];
  notes: string;
  documentFooter: string;
  brandFooter: string;
  payment: { instructions: string; payNowUrl: string; payNowEnabled: boolean };
  brand: {
    accent: string;
    /** Text colour that reads on the accent. */
    onAccent: string;
    logoUrl: string;
    logoHeight: number;
    letterhead: RenderBrand["letterhead"];
  };
  /** Before the design's own badge setting: free invoicing always prints it. */
  forceBadge: boolean;
};

const str = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const linesOf = (value: string | null | undefined): string[] =>
  (value ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

function isObj(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Reads `documents.data` defensively: it's JSON from the database. */
export function readDocumentData(raw: unknown): DocumentData {
  if (!isObj(raw)) return {};
  const party = (value: unknown): RenderParty | null => {
    if (!isObj(value) || !str(value.name)) return null;
    return {
      name: str(value.name),
      contactName: str(value.contactName) || null,
      company: str(value.company) || null,
      email: str(value.email) || null,
      phone: str(value.phone) || null,
      taxNumber: str(value.taxNumber) || null,
      address: str(value.address) || null,
    };
  };
  const out: DocumentData = {};
  if (isObj(raw.seller)) {
    const s = raw.seller;
    const seller: Partial<RenderSeller> = {};
    for (const key of [
      "legalName",
      "tradeName",
      "address",
      "email",
      "phone",
      "website",
      "taxNumber",
      "tradeLicense",
      "countryCode",
    ] as const) {
      if (typeof s[key] === "string") seller[key] = str(s[key]);
    }
    if (typeof s.registered === "boolean") seller.registered = s.registered;
    out.seller = seller;
  }
  if ("customer" in raw) out.customer = party(raw.customer);
  if ("shipTo" in raw) out.shipTo = party(raw.shipTo);
  if (str(raw.titleArabic)) out.titleArabic = str(raw.titleArabic);
  if (isObj(raw.export)) {
    const e = raw.export;
    out.export = {
      incoterms: str(e.incoterms) || undefined,
      originCountry: str(e.originCountry) || undefined,
      exportReason: str(e.exportReason) || undefined,
      grossWeight: str(e.grossWeight) || undefined,
      packages: str(e.packages) || undefined,
    };
  }
  if (isObj(raw.order)) {
    out.order = {
      orderNumber: str(raw.order.orderNumber) || undefined,
      marketplace: str(raw.order.marketplace) || undefined,
      purchasedOn: str(raw.order.purchasedOn) || undefined,
    };
  }
  if (Array.isArray(raw.customFields)) out.customFields = readPrintedCustomFields(raw.customFields);
  if (isObj(raw.customFieldValues)) {
    out.customFieldValues = readCustomFieldValues(raw.customFieldValues);
  }
  if (Array.isArray(raw.customerFields)) {
    out.customerFields = readPrintedCustomFields(raw.customerFields);
  }
  if (Array.isArray(raw.schedule)) out.schedule = readSchedule(raw.schedule);
  return out;
}

function taxNumberLabelFor(taxName: string): string {
  if (taxName === "VAT") return "TRN";
  if (taxName === "GST/HST") return "GST/HST number";
  return "Tax number";
}

/** "VAT 5%", unless the rate's name already says its rate. */
function taxLabel(tax: TaxRef): string {
  const name = tax.name.trim() || "Tax";
  // A marketplace's tax comes as an amount without a rate.
  if (!tax.rate) return name;
  return /%/.test(name) ? name : `${name} ${formatPercent(tax.rate)}`;
}

/** The kind's printed title in English and Arabic. */
function titlesOf(
  document: RenderDocumentInput,
  data: DocumentData,
  registered: boolean,
  labels: RenderSettings["labels"],
): { title: string; titleArabic: string } {
  const info = documentKindInfo(document.kind);
  const taxInvoice = document.kind === "invoice" && registered;
  const own = str(document.title);
  const english = taxInvoice ? "Tax invoice" : info.label;
  return {
    title: own || labelOverride(labels, english, document.kind) || english,
    titleArabic: data.titleArabic || (taxInvoice ? "فاتورة ضريبية" : info.arabic),
  };
}

function discountText(discount: Discount | null | undefined, currency: string): string {
  if (!discount || isZeroAmount(discount.value)) return "";
  return discount.kind === "percent"
    ? formatPercent(discount.value)
    : formatAmount(discount.value, currency);
}

function lineData(raw: unknown, defs: readonly CustomFieldDef[] | null) {
  const data = isObj(raw) ? raw : {};
  const values = readCustomFieldValues(data.customFieldValues);
  const custom = defs
    ? printedCustomFields(defs, "line", values)
    : readPrintedCustomFields(data.customFields);
  return {
    fields: Object.fromEntries(custom.map((f) => [f.key, f.value]).filter(([k]) => k)),
    sku: str(data.sku),
    hsCode: str(data.hsCode),
    origin: str(data.origin),
    weight: str(data.weight),
    customFields: custom,
  };
}

export function buildRenderModel(input: RenderInput): RenderModel {
  const { document, brand, settings } = input;
  const data = readDocumentData(document.data);
  const info = documentKindInfo(document.kind);
  const currency = document.currency;
  const labels = resolveLabels(settings.labels, document.kind);
  // A draft prints its custom fields through today's definitions; an issued document prints what
  // was frozen when it was issued.
  const defs =
    document.status === "draft" && settings.customFieldDefs ? settings.customFieldDefs : null;
  const labelsArabic = arabicLabels();
  // Pay now can be turned off on one document (core `payNowTurnedOff`).
  const payNowShown = documentKindInfo(document.kind).payable && !payNowTurnedOff(document.data);
  const pair = (key: keyof ResolvedLabels): LabelPair => ({
    en: labels[key],
    ar: labelsArabic[key],
  });

  // The issued snapshot wins over the live records.
  const seller: RenderSeller = { ...input.seller, ...stripEmpty(data.seller ?? {}) };
  const customerParty = data.customer !== undefined ? data.customer : input.contact;
  const taxName = salesTaxName(seller.countryCode);
  const registered = Boolean(seller.registered);
  const { title, titleArabic } = titlesOf(document, data, registered, settings.labels);

  const totals =
    input.totals ??
    computeTotals({
      currency,
      taxMode: document.taxMode,
      lines: input.lines.map((l) => ({
        type: l.type,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        discount: l.discount,
        taxes: l.taxes,
      })),
      discount: document.discount,
      shipping: document.shipping
        ? { amount: document.shipping, taxes: document.shippingTaxes ?? [] }
        : null,
      paid: document.amountPaid,
    });

  const amount = (value: string) => formatAmount(value, currency);
  const money = (value: string, signed = false) => formatMoneyText(value, currency, { signed });

  // Lines.
  let position = 0;
  const lines: RenderModelLine[] = input.lines.map((line, index) => {
    const priced = isPricedLine(line.type);
    if (priced) position += 1;
    const t = totals.lines[index];
    const extra = lineData(line.data, defs);
    const isSubtotal = line.type === "subtotal";
    // A column that doesn't apply prints N/A (core line-na.ts); a price that doesn't apply makes
    // the amount N/A too.
    const na = priced ? lineNaColumns(line.data) : [];
    const naText = labels.notApplicable;
    const or = (column: "quantity" | "unitPrice" | "discount" | "tax", value: string) =>
      na.includes(column) ? naText : value;
    return {
      type: line.type,
      priced,
      isHeading: line.type === "heading",
      isText: line.type === "text",
      isSubtotal,
      isDiscount: line.type === "discount",
      position: priced ? String(position) : "",
      description: line.description.trim(),
      sku: extra.sku,
      quantity:
        priced && line.type !== "discount" ? or("quantity", formatQuantity(line.quantity)) : "",
      unit: priced ? (line.unit ?? "").trim() : "",
      unitPrice: priced && line.type !== "discount" ? or("unitPrice", amount(line.unitPrice)) : "",
      discount: priced ? or("discount", discountText(line.discount, currency)) : "",
      tax: priced ? or("tax", line.taxes.map((tax) => formatPercent(tax.rate)).join(" + ")) : "",
      amount: priced
        ? na.includes("unitPrice")
          ? naText
          : amount(t?.amount ?? "0")
        : isSubtotal
          ? amount(t?.runningSubtotal ?? "0")
          : "",
      hsCode: extra.hsCode,
      origin: extra.origin,
      weight: extra.weight,
      customFields: extra.customFields,
      fields: extra.fields,
    };
  });

  const showPrices = info.showsPrices;
  const paidUnits = !isZeroAmount(totals.paid);
  const period = document.kind === "invoice" ? readSubscriptionPeriod(document.data) : null;
  const per = period ? subscriptionPer(period.frequency, period.every) : "";
  // A first invoice with "first invoice only" lines: today's total isn't the price per period.
  const repeating =
    per && input.lines.some((l) => isFirstInvoiceOnly(l.data))
      ? computeTotals({
          currency,
          taxMode: document.taxMode,
          lines: input.lines
            .filter((l) => !isFirstInvoiceOnly(l.data))
            .map((l) => ({
              type: l.type,
              quantity: l.quantity,
              unitPrice: l.unitPrice,
              discount: l.discount,
              taxes: l.taxes,
            })),
          discount: document.discount,
          shipping: document.shipping
            ? { amount: document.shipping, taxes: document.shippingTaxes ?? [] }
            : null,
        })
      : null;
  const totalLabel =
    document.kind === "credit_note"
      ? pair("totalCredit")
      : document.kind === "sales_receipt"
        ? pair("totalPaid")
        : pair("total");

  const meta: RenderModelMeta[] = [];
  const addMeta = (field: MetaField, key: keyof ResolvedLabels, value: string) => {
    if (value) meta.push({ field, label: pair(key), value });
  };
  addMeta("number", "number", document.numberText ?? labels.draft);
  addMeta("issue_date", "issueDate", formatDocumentDate(document.issueDate));
  if (info.hasDueDate) addMeta("due_date", "dueDate", formatDocumentDate(document.dueDate));
  if (info.hasExpiry) addMeta("expiry_date", "expiryDate", formatDocumentDate(document.expiryDate));
  if (info.hasDueDate && document.terms && document.terms !== "custom") {
    addMeta(
      "terms",
      "terms",
      isPaymentTerms(document.terms) ? PAYMENT_TERMS_LABELS[document.terms] : document.terms,
    );
  }
  addMeta("po_number", "poNumber", str(document.poNumber));
  addMeta("reference", "reference", str(document.reference));
  addMeta("order_number", "orderNumber", data.order?.orderNumber ?? "");
  addMeta("marketplace", "marketplace", data.order?.marketplace ?? "");
  addMeta("purchased_on", "purchasedOn", formatDocumentDate(data.order?.purchasedOn));
  if (info.payable && showPrices) addMeta("balance_due", "balanceDue", money(totals.balance));
  if (document.relatedNumber) {
    meta.push({ field: "custom", label: pair("relatedDocument"), value: document.relatedNumber });
  }
  const documentFields = defs
    ? printedCustomFields(defs, "document", data.customFieldValues ?? {})
    : (data.customFields ?? []);
  for (const field of documentFields) {
    meta.push({ field: "custom", label: { en: field.label, ar: field.label }, value: field.value });
  }

  const exportDetails: { label: LabelPair; value: string }[] = [];
  if (document.kind === "commercial_invoice" && data.export) {
    const e = data.export;
    if (e.incoterms) exportDetails.push({ label: pair("incoterms"), value: e.incoterms });
    if (e.originCountry) {
      exportDetails.push({ label: pair("countryOfOrigin"), value: e.originCountry });
    }
    if (e.grossWeight) exportDetails.push({ label: pair("weight"), value: e.grossWeight });
    if (e.packages) {
      exportDetails.push({ label: { en: "Packages", ar: "عدد الطرود" }, value: e.packages });
    }
    if (e.exportReason) {
      exportDetails.push({
        label: { en: "Reason for export", ar: "سبب التصدير" },
        value: e.exportReason,
      });
    }
  }

  const taxes: RenderModelTax[] = totals.taxes.map((tax) => ({
    label: taxLabel(tax),
    rate: tax.rate ? formatPercent(tax.rate) : "",
    taxable: money(tax.taxable),
    amount: money(tax.amount),
  }));
  const hasDiscount = !isZeroAmount(totals.discount);
  const hasShipping = !isZeroAmount(totals.shipping);
  const hasTax = !isZeroAmount(totals.taxTotal);

  const accent = normalizeHexColor(brand.accentColor) ?? DEFAULT_ACCENT;
  const stamp: RenderModel["stamp"] =
    document.status === "draft"
      ? { label: pair("draft"), tone: "muted" }
      : document.status === "void"
        ? { label: pair("void"), tone: "danger" }
        : document.status === "paid" && info.payable
          ? { label: pair("paidStamp"), tone: "success" }
          : null;

  const customer = customerParty
    ? {
        name: customerParty.name.trim(),
        contactName: str(customerParty.contactName),
        company: str(customerParty.company),
        addressLines: linesOf(customerParty.address),
        email: str(customerParty.email),
        phone: str(customerParty.phone),
        taxNumber: str(customerParty.taxNumber),
        customFields:
          defs && data.customer === undefined
            ? printedCustomFields(defs, "customer", input.contact?.customFieldValues ?? {})
            : (data.customerFields ?? []),
      }
    : null;
  const schedule = info.payable
    ? applyPaymentsToSchedule(data.schedule ?? [], document.amountPaid, settings.today ?? "").map(
        (m) => ({
          label: m.label,
          dueDate: formatDocumentDate(m.dueDate),
          amount: money(m.amount),
          paid: money(m.paid),
          balance: money(m.balance),
          state: m.state,
        }),
      )
    : [];
  const offer =
    info.payable && !["paid", "void"].includes(document.status)
      ? earlyDiscountOffer({
          terms: effectiveEarlyDiscount(
            readDocumentEarlyDiscount(document.data),
            document.status === "draft" ? (settings.earlyDiscount ?? null) : null,
          ),
          total: totals.total,
          currency,
          issueDate: document.issueDate,
        })
      : null;
  const earlyDiscount = offer
    ? {
        percent: formatPercent(offer.percent),
        deadline: formatDocumentDate(offer.deadline),
        amount: money(offer.amount),
        discountedTotal: money(offer.discountedTotal),
      }
    : null;
  const shipTo = data.shipTo
    ? { name: data.shipTo.name, addressLines: linesOf(data.shipTo.address) }
    : null;

  return {
    kind: document.kind,
    status: document.status,
    title,
    titleArabic,
    number: document.numberText ?? labels.draft,
    isDraft: document.status === "draft",
    currency,
    showPrices,
    taxInclusive: document.taxMode === "inclusive",
    stamp,
    labels,
    labelsArabic,
    seller: {
      name: seller.legalName.trim(),
      nameArabic: str(brand.nameArabic),
      tradeName:
        seller.tradeName && seller.tradeName.trim() !== seller.legalName.trim()
          ? seller.tradeName.trim()
          : "",
      addressLines: linesOf(seller.address),
      email: str(seller.email),
      phone: str(seller.phone),
      website: str(seller.website),
      taxNumber: registered ? str(seller.taxNumber) : "",
      taxNumberLabel: taxNumberLabelFor(taxName),
      tradeLicense: str(seller.tradeLicense),
      registrationNote:
        !registered && taxName !== "sales tax" && info.posting !== "none"
          ? `Not registered for ${taxName}.`
          : "",
    },
    customer,
    shipTo,
    meta,
    dates: {
      issue: formatDocumentDate(document.issueDate),
      due: info.hasDueDate ? formatDocumentDate(document.dueDate) : "",
      expiry: info.hasExpiry ? formatDocumentDate(document.expiryDate) : "",
    },
    lines,
    lineColumnsUsed: {
      unit: lines.some((l) => l.unit),
      discount: lines.some((l) => l.discount),
      tax: lines.some((l) => l.tax),
      hsCode: lines.some((l) => l.hsCode),
      origin: lines.some((l) => l.origin),
      weight: lines.some((l) => l.weight),
    },
    totals: {
      subtotal: money(totals.subtotal),
      discount: money(totals.discount, true),
      discountLabel:
        document.discount?.kind === "percent"
          ? `${labels.discount} (${formatPercent(document.discount.value)})`
          : labels.discount,
      shipping: money(totals.shipping),
      taxes,
      taxTotal: money(totals.taxTotal),
      // A subscription's price is per period: "CA$50.00 / year". A first invoice with a setup
      // fee shows its own total, then what each later invoice comes to.
      total: `${money(totals.total)}${per && !repeating ? ` / ${per}` : ""}`,
      per,
      afterwards: repeating ? `${money(repeating.total)} / ${per}` : "",
      totalLabel,
      paid: money(totals.paid, true),
      balance: money(totals.balance),
      hasAdjustments: hasDiscount || hasShipping || (hasTax && document.taxMode === "exclusive"),
      hasDiscount,
      hasShipping,
      hasTax,
      hasPayments: paidUnits && info.payable,
      payable: info.payable,
    },
    exportDetails,
    customFields: documentFields,
    earlyDiscount,
    schedule,
    notes: str(document.notes),
    documentFooter: str(document.footer),
    brandFooter: str(brand.footer),
    payment: {
      instructions: info.payable ? str(settings.paymentInstructions) : "",
      payNowUrl: payNowShown ? str(settings.payNow?.url) : "",
      payNowEnabled: payNowShown && Boolean(settings.payNow?.enabled),
    },
    brand: {
      accent,
      onAccent: isDarkColor(accent) ? "#FFFFFF" : "#111827",
      logoUrl: str(brand.logoUrl),
      logoHeight: brand.logoHeight,
      letterhead: brand.letterhead,
    },
    forceBadge: Boolean(settings.forceBadge),
  };
}

function stripEmpty<T extends object>(value: T): Partial<T> {
  const out: Partial<T> = {};
  for (const [key, v] of Object.entries(value)) {
    if (v !== "" && v !== undefined && v !== null) (out as Record<string, unknown>)[key] = v;
  }
  return out;
}
