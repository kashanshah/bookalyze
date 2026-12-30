import "server-only";
import {
  addDaysToDate,
  BUILTIN_TEMPLATE_INFO,
  BUILTIN_TEMPLATE_NAMES,
  DEFAULT_QUOTE_VALID_DAYS,
  documentKindInfo,
  dueDateFor,
  FREE_PRESET_LIMIT,
  formatDocumentNumber,
  INVOICING_PRO_FEATURES,
  type InvoiceDocumentKind,
  isFirstInvoiceOnly,
  isPaymentTerms,
  type LineType,
  lineNaColumns,
  parseCustomFieldDefs,
  parseEarlyDiscount,
  payNowTurnedOff,
  readCustomFieldValues,
  readDocumentEarlyDiscount,
  readDocumentRepeat,
  readSchedule,
} from "@bookalyze/core";
import {
  countPresets,
  customerParties,
  type DocumentDetail,
  getInvoicingSettings,
  getSeries,
  invoicingAccountOptions,
  listInvoiceItems,
  listPresets,
  listTaxRates,
} from "@bookalyze/db";
import { nowIn } from "@/lib/dates";
import { referenceOptions } from "@/lib/reference-options";
import { inOrg } from "@/server/accounting";
import { hasInvoicingPro, type InvoicingContext } from "@/server/invoicing";
import { loadPreviewContext } from "@/server/invoicing-render";
import { connectReady } from "@/server/stripe-connect";
import { type EditorData, type EditorValues, editorRepeat, REPEAT_OFF } from "./editor-types";

/** The editor's values for a stored draft. */
export function valuesOfDocument(doc: DocumentDetail): EditorValues {
  const data = (doc.data ?? {}) as Record<string, unknown>;
  const shipTo = data.shipTo as { name?: string; address?: string | null } | null | undefined;
  const exp = (data.export ?? null) as Record<string, string> | null;
  return {
    kind: doc.kind as InvoiceDocumentKind,
    contactId: doc.contactId ?? "",
    currency: doc.currency,
    fxRate: doc.fxRate ? String(doc.fxRate) : "",
    issueDate: doc.issueDate,
    terms: doc.terms ?? "",
    dueDate: doc.dueDate ?? "",
    expiryDate: doc.expiryDate ?? "",
    taxMode: doc.taxMode === "inclusive" ? "inclusive" : "exclusive",
    title: doc.title ?? "",
    reference: doc.reference ?? "",
    poNumber: doc.poNumber ?? "",
    notes: doc.notes ?? "",
    footer: doc.footer ?? "",
    discount: doc.discount ? { kind: doc.discount.kind, value: String(doc.discount.value) } : null,
    shipping: doc.shipping ? String(doc.shipping) : "",
    shippingTaxRateIds: doc.shippingTaxRateIds ?? [],
    shipTo: shipTo?.name ? { name: shipTo.name, address: shipTo.address ?? "" } : null,
    exportDetails: exp
      ? {
          incoterms: exp.incoterms ?? "",
          originCountry: exp.originCountry ?? "",
          exportReason: exp.exportReason ?? "",
          grossWeight: exp.grossWeight ?? "",
          packages: exp.packages ?? "",
        }
      : null,
    template: doc.templateId ?? doc.builtinTemplate ?? "",
    customFields: readCustomFieldValues(data.customFieldValues),
    schedule: readSchedule(data.schedule).map(({ label, kind, value, dueDate }) => ({
      label,
      kind,
      value: trimZeros(value),
      dueDate,
    })),
    earlyDiscount: editorEarlyDiscount(data),
    payNow: !payNowTurnedOff(data),
    repeat: doc.kind === "invoice" ? editorRepeat(readDocumentRepeat(data)) : REPEAT_OFF,
    paidIntoAccountId: "",
    paidMethod: "card",
    lines: doc.lines.map((l) => {
      const d = (l.data ?? {}) as Record<string, string>;
      return {
        key: l.id,
        type: l.type as LineType,
        itemId: l.itemId ?? "",
        description: l.description,
        quantity: trimZeros(String(l.quantity)),
        unit: l.unit ?? "",
        unitPrice: trimZeros(String(l.unitPrice)),
        discount: l.discount ? { kind: l.discount.kind, value: String(l.discount.value) } : null,
        taxRateIds: l.taxRateIds,
        accountId: l.accountId ?? "",
        sku: d.sku ?? "",
        hsCode: d.hsCode ?? "",
        origin: d.origin ?? "",
        weight: d.weight ?? "",
        customFields: readCustomFieldValues(
          (l.data as Record<string, unknown> | null)?.customFieldValues,
        ),
        na: lineNaColumns(l.data),
        firstOnly: isFirstInvoiceOnly(l.data),
      };
    }),
  };
}

/** "2.5000" → "2.5", "100.0000" → "100". Only for showing a stored number in an input. */
function trimZeros(value: string): string {
  return value.includes(".") ? value.replace(/\.?0+$/, "") : value;
}

/** Everything the editor needs: choices, defaults, the series and the live preview's context. */
export async function loadEditorData(
  ctx: InvoicingContext,
  kind: InvoiceDocumentKind,
  doc: DocumentDetail | null,
): Promise<EditorData> {
  const today = nowIn(ctx.profile.timezone).date;
  const [lists, preview] = await Promise.all([
    inOrg(ctx, async (tx) => {
      const [settings, contacts, items, rates, presets, presetCount, accounts, series] =
        await Promise.all([
          getInvoicingSettings(tx),
          customerParties(tx),
          listInvoiceItems(tx),
          listTaxRates(tx),
          listPresets(tx),
          countPresets(tx),
          invoicingAccountOptions(tx),
          getSeries(tx, kind),
        ]);
      return { settings, contacts, items, rates, presets, presetCount, accounts, series };
    }),
    loadPreviewContext(ctx),
  ]);
  const { settings } = lists;
  const info = documentKindInfo(kind);
  const terms =
    settings?.defaultTerms && isPaymentTerms(settings.defaultTerms)
      ? settings.defaultTerms
      : "net_30";
  const preferred = settings?.defaultTemplates?.[kind] ?? "";

  const initial: EditorValues = doc
    ? valuesOfDocument(doc)
    : {
        kind,
        contactId: "",
        currency: ctx.profile.baseCurrency,
        fxRate: "",
        issueDate: today,
        terms: info.hasDueDate ? terms : "",
        dueDate: info.hasDueDate && terms !== "custom" ? dueDateFor(today, terms) : "",
        expiryDate: info.hasExpiry ? addDaysToDate(today, DEFAULT_QUOTE_VALID_DAYS) : "",
        taxMode: settings?.taxMode === "inclusive" ? "inclusive" : "exclusive",
        title: "",
        reference: "",
        poNumber: "",
        notes: settings?.defaultNotes ?? "",
        footer: settings?.defaultFooter ?? "",
        discount: null,
        shipping: "",
        shippingTaxRateIds: [],
        shipTo: null,
        exportDetails: null,
        template: "",
        customFields: {},
        schedule: [],
        earlyDiscount: { mode: "default", percent: "", days: "" },
        payNow: true,
        repeat: REPEAT_OFF,
        lines: [],
        paidIntoAccountId: "",
        paidMethod: "card",
      };

  const customTemplates = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customTemplates);
  return {
    baseCurrency: ctx.profile.baseCurrency,
    locale: ctx.profile.locale,
    today,
    documentId: doc?.id ?? null,
    initial,
    defaultTerms: terms,
    numberPreview:
      doc?.numberText ?? formatDocumentNumber(lists.series.nextNumber, lists.series, today),
    customers: lists.contacts
      .filter((c) => c.type !== "vendor" || c.id === doc?.contactId)
      .map(({ type: _type, ...c }) => c),
    vendors: lists.contacts
      .filter((c) => c.type === "vendor" && c.id !== doc?.contactId)
      .map((c) => ({ id: c.id, name: c.name })),
    items: lists.items.map((i) => ({
      id: i.id,
      name: i.name,
      description: i.description,
      kind: i.kind === "product" ? "product" : "service",
      sku: i.sku,
      unit: i.unit,
      unitPrice: trimZeros(String(i.unitPrice)),
      currency: i.currency,
      taxRateIds: i.taxRateIds,
      incomeAccountId: i.incomeAccountId,
    })),
    taxRates: lists.rates.map((r) => ({ id: r.id, name: r.name, rate: String(r.rate) })),
    presets: lists.presets.map((p) => ({ id: p.id, name: p.name, kind: p.kind, data: p.data })),
    presetLimit: hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.unlimitedPresets)
      ? null
      : FREE_PRESET_LIMIT,
    presetCount: lists.presetCount,
    incomeAccounts: lists.accounts.income,
    moneyAccounts: lists.accounts.money,
    currencies: referenceOptions().currencies,
    templates: [
      ...BUILTIN_TEMPLATE_NAMES.map((name) => ({
        value: name,
        label: BUILTIN_TEMPLATE_INFO[name].label,
        description: BUILTIN_TEMPLATE_INFO[name].description,
        custom: false,
      })),
      ...preview.templates.map((t) => ({
        value: t.id,
        label: t.name,
        description: "Your template",
        custom: true,
      })),
    ],
    defaultTemplate: preferred,
    customTemplatesAllowed: customTemplates,
    customFieldDefs: hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customFields)
      ? parseCustomFieldDefs(settings?.customFields)
      : [],
    schedulesAllowed: hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.schedules),
    earlyDiscountAllowed: hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.earlyDiscounts),
    earlyDiscountDefault: hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.earlyDiscounts)
      ? parseEarlyDiscount(settings?.earlyDiscount)
      : null,
    payNowReady:
      connectReady() &&
      Boolean(settings?.stripeAccountId) &&
      settings?.stripeAccountStatus === "active",
    assetPrefixes: preview.assetPrefixes,
    preview: {
      seller: preview.seller,
      brand: preview.brand,
      settings: preview.settings,
      templates: preview.templates,
    },
    missingAddress: preview.missingAddress,
  };
}

/** A document's early-payment discount as the editor shows it. */
export function editorEarlyDiscount(data: unknown): EditorValues["earlyDiscount"] {
  const own = readDocumentEarlyDiscount(data);
  if (own === "off") return { mode: "off", percent: "", days: "" };
  if (own) return { mode: "custom", percent: own.percent, days: String(own.days) };
  return { mode: "default", percent: "", days: "" };
}
