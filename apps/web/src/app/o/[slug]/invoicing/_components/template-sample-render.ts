import {
  buildRenderModel,
  type CustomFieldDef,
  type InvoiceDocumentKind,
  isPricedLine,
  printedCustomFields,
  type RenderBrand,
  type RenderSeller,
  type RenderSettings,
  type RenderTemplate,
  renderDocumentHtml,
  sampleRenderInput,
} from "@bookalyze/core";

/** What a template preview needs from the company: its details, brand and print settings. */
export type TemplatePreviewContext = {
  seller: RenderSeller;
  brand: RenderBrand;
  settings: RenderSettings;
  /** Where uploaded template images load from. */
  assetPrefixes: string[];
};

export type SampleOptions = { kind: InvoiceDocumentKind; currency: string; long: boolean };

export const SAMPLE_KINDS: InvoiceDocumentKind[] = [
  "invoice",
  "quote",
  "credit_note",
  "commercial_invoice",
];
export const SAMPLE_CURRENCIES = ["AED", "KWD", "CAD", "USD", "EUR", "JPY"] as const;

/** A made-up document in the company's name, rendered with a template. Synthetic data. */
export function renderSample(
  template: RenderTemplate,
  context: TemplatePreviewContext,
  sample: SampleOptions,
): string {
  const input = sampleRenderInput({
    kind: sample.kind,
    currency: sample.currency,
    long: sample.long,
    customFields: true,
    schedule: sample.kind === "invoice",
  });
  // The company's own line fields get made-up values, so a design can show them as columns.
  const lineDefs = (context.settings.customFieldDefs ?? []).filter((d) => d.on === "line");
  if (lineDefs.length) {
    let n = 0;
    input.lines = input.lines.map((line) => {
      if (!isPricedLine(line.type) || line.type === "discount") return line;
      n += 1;
      const values = Object.fromEntries(lineDefs.map((d) => [d.key, sampleFieldValue(d, n)]));
      // The sample is issued, so it prints fields as frozen on issue (`data.customFields`).
      const customFields = printedCustomFields(lineDefs, "line", values);
      return { ...line, data: { ...(line.data ?? {}), customFields } };
    });
  }
  const model = buildRenderModel({
    ...input,
    seller: context.seller,
    brand: context.brand,
    settings: { ...input.settings, ...context.settings },
  });
  return renderDocumentHtml(model, template, {
    fontBaseUrl: "/invoice-fonts/",
    assetPrefixes: context.assetPrefixes,
  });
}

/** A made-up value for a custom field on sample line `n` (synthetic data). */
function sampleFieldValue(def: CustomFieldDef, n: number): string {
  if (def.type === "number") return String(n * 5);
  if (def.type === "textarea") return `${def.label} ${n}, first line\nSecond line`;
  if (def.type === "date") return `2026-11-${String(10 + n).padStart(2, "0")}`;
  if (def.type === "select") return def.options[(n - 1) % Math.max(def.options.length, 1)] ?? "";
  return `${def.label.slice(0, 3).toUpperCase()}-${100 + n}`;
}
