import {
  buildRenderModel,
  type InvoiceDocumentKind,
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
