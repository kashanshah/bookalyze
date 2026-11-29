/**
 * Renders every built-in template with the sample document to HTML files, for eyeballing.
 *   pnpm --filter @bookalyze/core exec tsx scripts/render-samples.ts <out dir> [font base url]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  BUILTIN_DESIGNS,
  BUILTIN_TEMPLATE_NAMES,
  buildRenderModel,
  type InvoiceDocumentKind,
  renderDocumentHtml,
  STARTER_HTML_TEMPLATE,
  sampleRenderInput,
} from "../src/index";

const out = process.argv[2] ?? "render-samples";
const fontBaseUrl = process.argv[3] ?? "/invoice-fonts/";
mkdirSync(out, { recursive: true });

const write = (name: string, html: string) => writeFileSync(join(out, `${name}.html`), html);

for (const name of BUILTIN_TEMPLATE_NAMES) {
  const input = sampleRenderInput(
    name === "amazon_order" ? {} : name === "minimal" ? { currency: "KWD" } : {},
  );
  if (name === "amazon_order") {
    input.document.data = {
      order: {
        orderNumber: "171-1234567-1234567",
        marketplace: "Amazon.ae",
        purchasedOn: "2026-11-25",
      },
    };
    input.settings.paymentInstructions =
      "Amazon has already collected this payment. This invoice is for your records.";
    input.settings.payNow = null;
  }
  write(
    name,
    renderDocumentHtml(
      buildRenderModel(input),
      { engine: "design", design: BUILTIN_DESIGNS[name] },
      { fontBaseUrl },
    ),
  );
}

const kinds: InvoiceDocumentKind[] = [
  "quote",
  "credit_note",
  "delivery_note",
  "commercial_invoice",
  "sales_receipt",
];
for (const kind of kinds) {
  write(
    `kind-${kind}`,
    renderDocumentHtml(
      buildRenderModel(sampleRenderInput({ kind })),
      { engine: "design", design: BUILTIN_DESIGNS.classic },
      { fontBaseUrl },
    ),
  );
}
write(
  "draft-jpy",
  renderDocumentHtml(
    buildRenderModel(
      sampleRenderInput({ currency: "JPY", status: "draft", registered: false, countryCode: "US" }),
    ),
    { engine: "design", design: BUILTIN_DESIGNS.modern },
    { fontBaseUrl },
  ),
);
write(
  "html-starter",
  renderDocumentHtml(
    buildRenderModel(sampleRenderInput()),
    { engine: "html", ...STARTER_HTML_TEMPLATE },
    { fontBaseUrl },
  ),
);
console.info(`Wrote samples to ${out}`);
