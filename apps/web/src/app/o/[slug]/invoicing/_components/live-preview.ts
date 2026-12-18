import {
  buildRenderModel,
  builtinDesign,
  computeTotals,
  type DocumentTotals,
  isBuiltinTemplateName,
  isPricedLine,
  type RenderTemplate,
  renderDocumentHtml,
  resolveSchedule,
  type TaxRef,
} from "@bookalyze/core";
import { type EditorData, type EditorValues, effectiveLine } from "./editor-types";

const NUMBER = /^-?\d{1,16}(\.\d{1,4})?$/;
const num = (value: string) => (NUMBER.test(value.trim()) ? value.trim() : "0");
const discountOf = (d: EditorValues["discount"]) =>
  d && NUMBER.test(d.value.trim()) ? { kind: d.kind, value: d.value.trim() } : null;

/**
 * The editor's figures, worked out in the browser with the same code the server uses. The server
 * works them out again on save; these are what the person sees while typing.
 */
export function editorTotals(values: EditorValues, rates: EditorData["taxRates"]): DocumentTotals {
  const byId = new Map<string, TaxRef>(rates.map((r) => [r.id, r]));
  const taxes = (ids: readonly string[]) =>
    ids.map((id) => byId.get(id)).filter((t): t is TaxRef => Boolean(t));
  try {
    return computeTotals({
      currency: values.currency,
      taxMode: values.taxMode,
      discount: discountOf(values.discount),
      shipping: values.shipping.trim()
        ? { amount: num(values.shipping), taxes: taxes(values.shippingTaxRateIds) }
        : null,
      lines: values.lines.map(effectiveLine).map((l) => ({
        type: l.type,
        quantity: isPricedLine(l.type) ? num(l.quantity) : "0",
        unitPrice: isPricedLine(l.type) ? num(l.unitPrice) : "0",
        discount: discountOf(l.discount),
        taxes: taxes(l.taxRateIds),
      })),
    });
  } catch {
    return computeTotals({ currency: values.currency, taxMode: values.taxMode, lines: [] });
  }
}

/** The template the document will print with: its own, the kind's default, else Classic. */
export function editorTemplate(values: EditorValues, data: EditorData): RenderTemplate {
  const choice = values.template || data.defaultTemplate;
  if (choice && !isBuiltinTemplateName(choice)) {
    const custom = data.preview.templates.find((t) => t.id === choice);
    if (custom) return custom.template;
  }
  return {
    engine: "design",
    design: builtinDesign(choice && isBuiltinTemplateName(choice) ? choice : "classic"),
  };
}

/** The document's own early-payment discount as stored; nothing for the company's default. */
function previewEarlyDiscount(values: EditorValues): { earlyDiscount?: unknown } {
  const e = values.earlyDiscount;
  if (e.mode === "off") return { earlyDiscount: { off: true } };
  if (e.mode === "custom") return { earlyDiscount: { percent: e.percent, days: Number(e.days) } };
  return {};
}

/** The schedule as it will print, when it adds up; nothing while it's still being typed. */
function previewSchedule(values: EditorValues, data: EditorData): { schedule?: unknown } {
  if (!values.schedule.length) return {};
  const resolved = resolveSchedule({
    total: editorTotals(values, data.taxRates).total,
    currency: values.currency,
    milestones: values.schedule,
    issueDate: values.issueDate,
  });
  return resolved.ok ? { schedule: resolved.milestones } : {};
}

/** The document as it will print, as one HTML page for the preview frame. */
export function editorPreviewHtml(
  values: EditorValues,
  data: EditorData,
  fontBaseUrl: string,
): string {
  const byId = new Map<string, TaxRef>(data.taxRates.map((r) => [r.id, r]));
  const taxes = (ids: readonly string[]) =>
    ids.map((id) => byId.get(id)).filter((t): t is TaxRef => Boolean(t));
  const customer = data.customers.find((c) => c.id === values.contactId) ?? null;
  try {
    const model = buildRenderModel({
      document: {
        kind: values.kind,
        numberText: null,
        status: "draft",
        currency: values.currency,
        issueDate: values.issueDate,
        dueDate: values.dueDate || null,
        expiryDate: values.expiryDate || null,
        terms: values.terms || null,
        taxMode: values.taxMode,
        title: values.title || null,
        reference: values.reference || null,
        poNumber: values.poNumber || null,
        notes: values.notes || null,
        footer: values.footer || null,
        discount: discountOf(values.discount),
        shipping: values.shipping.trim() ? num(values.shipping) : null,
        shippingTaxes: taxes(values.shippingTaxRateIds),
        amountPaid: "0",
        data: {
          ...(values.shipTo?.name ? { shipTo: values.shipTo } : {}),
          ...(values.exportDetails ? { export: values.exportDetails } : {}),
          customFieldValues: values.customFields,
          ...previewSchedule(values, data),
          ...previewEarlyDiscount(values),
          ...(values.payNow ? {} : { payNow: false }),
          // A subscription prints its price per period ("/ year"), as it will once issued.
          ...(values.kind === "invoice" &&
          values.repeat.on &&
          values.repeat.collection === "subscription"
            ? {
                subscription: {
                  frequency: values.repeat.frequency,
                  every: Math.max(1, Number.parseInt(values.repeat.every, 10) || 1),
                },
              }
            : {}),
        },
      },
      lines: values.lines.map(effectiveLine).map((l) => ({
        type: l.type,
        description: l.description,
        quantity: num(l.quantity),
        unit: l.unit || null,
        unitPrice: num(l.unitPrice),
        discount: discountOf(l.discount),
        taxes: taxes(l.taxRateIds),
        data: {
          sku: l.sku,
          hsCode: l.hsCode,
          origin: l.origin,
          weight: l.weight,
          na: l.na,
          customFieldValues: l.customFields,
        },
      })),
      contact: customer
        ? {
            name: customer.name,
            contactName: customer.contactName,
            email: customer.email,
            phone: customer.phone,
            taxNumber: customer.taxNumber,
            address: customer.address,
          }
        : null,
      seller: data.preview.seller,
      brand: data.preview.brand,
      settings: data.preview.settings,
    });
    return renderDocumentHtml(model, editorTemplate(values, data), {
      fontBaseUrl,
      assetPrefixes: data.assetPrefixes,
    });
  } catch {
    return "<!doctype html><p style='font:14px system-ui;padding:24px;color:#666'>The preview will appear once the details make sense.</p>";
  }
}
