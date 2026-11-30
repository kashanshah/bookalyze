/**
 * Prints every built-in template with the sample document to PDF using the local Chrome, to check
 * the PDF renderer and the templates (Arabic included) without a database.
 *   pnpm --filter @bookalyze/web exec tsx --conditions=react-server scripts/render-sample-pdfs.ts <out dir>
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  BUILTIN_DESIGNS,
  BUILTIN_TEMPLATE_NAMES,
  buildRenderModel,
  renderDocumentHtml,
  sampleRenderInput,
} from "@bookalyze/core";
import { PDFDocument, rgb } from "pdf-lib";
import { PDF_FONT_BASE, withPdfRenderer } from "../src/server/pdf-render";

/** A made-up letterhead: a band across the top and a strip at the foot. */
async function sampleLetterhead(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  page.drawRectangle({
    x: 0,
    y: 841.89 - 90,
    width: 595.28,
    height: 90,
    color: rgb(0.06, 0.46, 0.43),
  });
  page.drawRectangle({ x: 0, y: 0, width: 595.28, height: 40, color: rgb(0.93, 0.95, 0.95) });
  return doc.save();
}

const out = process.argv[2] ?? "sample-pdfs";
mkdirSync(out, { recursive: true });

await withPdfRenderer(async (render) => {
  for (const name of BUILTIN_TEMPLATE_NAMES) {
    const input = sampleRenderInput();
    if (name === "amazon_order") {
      input.document.data = {
        order: {
          orderNumber: "171-1234567-1234567",
          marketplace: "Amazon.ae",
          purchasedOn: "2026-11-25",
        },
      };
      input.settings.payNow = null;
    }
    const model = buildRenderModel(input);
    const html = renderDocumentHtml(
      model,
      { engine: "design", design: BUILTIN_DESIGNS[name] },
      { fontBaseUrl: PDF_FONT_BASE },
    );
    const started = Date.now();
    const pdf = await render(html, { title: `${model.title} ${model.number}` });
    writeFileSync(join(out, `${name}.pdf`), pdf);
    console.info(`${name}.pdf ${pdf.length} bytes in ${Date.now() - started} ms`);
  }
  // A company letterhead under the Classic design.
  const input = sampleRenderInput();
  input.brand.letterhead = { top: 120, bottom: 60, left: 48, right: 48, pages: "first" };
  const model = buildRenderModel(input);
  const html = renderDocumentHtml(
    model,
    { engine: "design", design: BUILTIN_DESIGNS.classic },
    { fontBaseUrl: PDF_FONT_BASE },
  );
  const pdf = await render(html, {
    title: model.number,
    letterhead: { bytes: await sampleLetterhead(), contentType: "application/pdf", pages: "first" },
  });
  writeFileSync(join(out, "letterhead.pdf"), pdf);
  console.info(`letterhead.pdf ${pdf.length} bytes`);
});
