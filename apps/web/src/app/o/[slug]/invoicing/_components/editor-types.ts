import {
  applyLineNa,
  BUILTIN_TEMPLATE_NAMES,
  type CustomFieldDef,
  type DocumentRepeat,
  type InvoiceDocumentKind,
  type LineNaColumn,
  type LineType,
  type RenderBrand,
  type RenderSeller,
  type RenderSettings,
  type RenderTemplate,
} from "@bookalyze/core";
import type { DocumentInput } from "@/lib/validation/invoicing";

/** One row of the editor: every field as text, the way inputs hold it. */
export type EditorLine = {
  /** Stable React key (the stored line's id, or a random one). */
  key: string;
  type: LineType;
  itemId: string;
  description: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  discount: { kind: "percent" | "amount"; value: string } | null;
  taxRateIds: string[];
  accountId: string;
  sku: string;
  hsCode: string;
  origin: string;
  weight: string;
  /** Line custom field values by key (Invoicing Pro). */
  customFields: Record<string, string>;
  /** Columns that don't apply: they print "N/A" (core `line-na.ts`). */
  na: LineNaColumn[];
  /** On a repeating invoice: only on its first invoice, left off the later ones. */
  firstOnly: boolean;
};

/** The line's figures as its N/A columns set them: quantity 1, price 0, no discount, no tax. */
export function effectiveLine(line: EditorLine): EditorLine {
  return applyLineNa(line, line.na);
}

/** One payment of a deposit or milestone schedule, as typed. */
export type EditorMilestone = {
  label: string;
  kind: "percent" | "amount";
  value: string;
  dueDate: string;
};

export type EditorValues = {
  kind: InvoiceDocumentKind;
  contactId: string;
  currency: string;
  fxRate: string;
  issueDate: string;
  terms: string;
  dueDate: string;
  expiryDate: string;
  taxMode: "exclusive" | "inclusive";
  title: string;
  reference: string;
  poNumber: string;
  notes: string;
  footer: string;
  discount: { kind: "percent" | "amount"; value: string } | null;
  shipping: string;
  shippingTaxRateIds: string[];
  shipTo: { name: string; address: string } | null;
  exportDetails: {
    incoterms: string;
    originCountry: string;
    exportReason: string;
    grossWeight: string;
    packages: string;
  } | null;
  /** A built-in template's name, a custom template's id, or "" for the kind's default. */
  template: string;
  /** Document custom field values by key (Invoicing Pro). */
  customFields: Record<string, string>;
  /** Deposits and milestones (Invoicing Pro); empty for none. */
  schedule: EditorMilestone[];
  /** Early-payment discount (Invoicing Pro): the company's default, none, or its own terms. */
  earlyDiscount: { mode: "default" | "off" | "custom"; percent: string; days: string };
  /** Payable documents: show the Pay now link (online card payment) when Stripe is connected. */
  payNow: boolean;
  /** Invoices: repeat it on a schedule (or as a subscription) once it's issued. */
  repeat: EditorRepeat;
  lines: EditorLine[];
  /** Sales receipts: the bank or cash account it was paid into, and how. */
  paidIntoAccountId: string;
  paidMethod: "bank_transfer" | "card" | "cash" | "cheque" | "other";
};

export type EditorRepeat = {
  on: boolean;
  collection: "invoice" | "subscription";
  frequency: "week" | "month" | "quarter" | "year";
  every: string;
  end: "never" | "after" | "on";
  count: string;
  endsOn: string;
  cancelPolicy: "anytime" | "end_of_term";
};

/** No repeat: a new draft's, and a copy's. */
export const REPEAT_OFF: EditorRepeat = {
  on: false,
  collection: "invoice",
  frequency: "month",
  every: "1",
  end: "never",
  count: "12",
  endsOn: "",
  cancelPolicy: "anytime",
};

/** A draft's stored choice, for the editor. */
export function editorRepeat(stored: DocumentRepeat | null): EditorRepeat {
  if (!stored) return REPEAT_OFF;
  return {
    on: true,
    collection: stored.collection,
    frequency: stored.frequency,
    every: String(stored.every),
    end: stored.end,
    count: stored.count ? String(stored.count) : "12",
    endsOn: stored.endsOn ?? "",
    cancelPolicy: stored.cancelPolicy,
  };
}

export type EditorItem = {
  id: string;
  name: string;
  description: string | null;
  kind: "product" | "service";
  sku: string | null;
  unit: string | null;
  unitPrice: string;
  currency: string | null;
  taxRateIds: string[];
  incomeAccountId: string | null;
};

export type EditorData = {
  baseCurrency: string;
  locale: string;
  today: string;
  documentId: string | null;
  initial: EditorValues;
  defaultTerms: string;
  /** The number it will get when issued ("INV-0042"), or its number. */
  numberPreview: string;
  customers: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    address: string | null;
    taxNumber: string | null;
    contactName: string | null;
  }[];
  vendors: { id: string; name: string }[];
  items: EditorItem[];
  taxRates: { id: string; name: string; rate: string }[];
  presets: { id: string; name: string; kind: string; data: Record<string, unknown> }[];
  /** Null with Invoicing Pro (no limit). */
  presetLimit: number | null;
  presetCount: number;
  incomeAccounts: { id: string; name: string; code: string | null; currency: string | null }[];
  /** Where a sales receipt's money went. */
  moneyAccounts: { id: string; name: string; code: string | null; currency: string | null }[];
  currencies: { code: string; name: string }[];
  templates: { value: string; label: string; description: string; custom: boolean }[];
  defaultTemplate: string;
  customTemplatesAllowed: boolean;
  /** Custom field definitions; empty without Invoicing Pro. */
  customFieldDefs: CustomFieldDef[];
  /** Whether a payment schedule can be added (Invoicing Pro). */
  schedulesAllowed: boolean;
  /** Whether an early-payment discount can be set (Invoicing Pro). */
  earlyDiscountAllowed: boolean;
  /** The company's default, for the hint ("2% off if paid within 10 days"); null when none. */
  earlyDiscountDefault: { percent: string; days: number } | null;
  /** Whether online card payments (Stripe) are connected, so Pay now can show. */
  payNowReady: boolean;
  /** Where uploaded template images load from, for the preview. */
  assetPrefixes: string[];
  preview: {
    seller: RenderSeller;
    brand: RenderBrand;
    settings: RenderSettings;
    templates: { id: string; name: string; template: RenderTemplate }[];
  };
  missingAddress: boolean;
};

/** Turns the editor's values into what the server's schema reads. */
export function toDocumentInput(v: EditorValues): DocumentInput {
  const builtin = (BUILTIN_TEMPLATE_NAMES as readonly string[]).includes(v.template);
  return {
    kind: v.kind,
    contactId: v.contactId || null,
    currency: v.currency,
    issueDate: v.issueDate,
    terms: (v.terms || null) as DocumentInput["terms"],
    dueDate: v.dueDate || null,
    expiryDate: v.expiryDate || null,
    taxMode: v.taxMode,
    title: v.title,
    reference: v.reference,
    poNumber: v.poNumber,
    notes: v.notes,
    footer: v.footer,
    discount: v.discount?.value ? v.discount : null,
    shipping: v.shipping || null,
    shippingTaxRateIds: v.shipping ? v.shippingTaxRateIds : [],
    shipTo: v.shipTo?.name ? v.shipTo : null,
    exportDetails: v.exportDetails,
    builtinTemplate: builtin ? (v.template as DocumentInput["builtinTemplate"]) : null,
    templateId: v.template && !builtin ? v.template : null,
    customFields: v.customFields,
    schedule: v.schedule.length ? v.schedule : [],
    earlyDiscount: v.earlyDiscount,
    payNow: v.payNow,
    repeat:
      v.kind === "invoice" && v.repeat.on
        ? {
            collection: v.repeat.collection,
            frequency: v.repeat.frequency,
            every: Number.parseInt(v.repeat.every, 10) || 1,
            end: v.repeat.end,
            count: v.repeat.end === "after" ? Number.parseInt(v.repeat.count, 10) || null : null,
            endsOn: v.repeat.end === "on" ? v.repeat.endsOn || null : null,
            cancelPolicy: v.repeat.cancelPolicy,
          }
        : null,
    lines: v.lines.map(effectiveLine).map((l) => ({
      type: l.type,
      itemId: l.itemId || null,
      description: l.description,
      quantity: l.quantity || "0",
      unit: l.unit,
      unitPrice: l.unitPrice || "0",
      discount: l.discount?.value ? l.discount : null,
      taxRateIds: l.taxRateIds,
      accountId: l.accountId || null,
      customFields: l.customFields,
      data: {
        sku: l.sku,
        hsCode: l.hsCode,
        origin: l.origin,
        weight: l.weight,
        na: l.na,
        // Only means something while the invoice repeats.
        ...(v.kind === "invoice" && v.repeat.on && l.firstOnly ? { firstOnly: true } : {}),
      },
    })),
  };
}
