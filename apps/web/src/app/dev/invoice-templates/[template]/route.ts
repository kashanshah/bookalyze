import {
  buildRenderModel,
  builtinDesign,
  INVOICE_DOCUMENT_KINDS,
  type InvoiceDocumentKind,
  isBuiltinTemplateName,
  renderDocumentHtml,
  sampleRenderInput,
} from "@bookalyze/core";
import { PDF_FONT_BASE, renderPdf } from "@/server/pdf-render";

export const runtime = "nodejs";

/** Development-only render of a built-in template with sample data (HTML, or PDF with ?format=pdf). */
export async function GET(request: Request, { params }: { params: Promise<{ template: string }> }) {
  if (process.env.NODE_ENV === "production" && process.env.EMAIL_DEV_LOG !== "true") {
    return new Response("Not found", { status: 404 });
  }
  const { template } = await params;
  if (!isBuiltinTemplateName(template)) return new Response("Not found", { status: 404 });
  const search = new URL(request.url).searchParams;
  const kindParam = search.get("kind") ?? "invoice";
  const kind = (INVOICE_DOCUMENT_KINDS as readonly string[]).includes(kindParam)
    ? (kindParam as InvoiceDocumentKind)
    : "invoice";
  const currencyParam = search.get("currency") ?? "";
  const currency = /^[A-Z]{3}$/.test(currencyParam) ? currencyParam : "AED";
  const model = buildRenderModel(
    sampleRenderInput({
      kind,
      currency,
      status: search.get("status") === "draft" ? "draft" : "issued",
    }),
  );
  const pdf = search.get("format") === "pdf";
  const html = renderDocumentHtml(
    model,
    { engine: "design", design: builtinDesign(template) },
    { fontBaseUrl: pdf ? PDF_FONT_BASE : "/invoice-fonts/" },
  );
  if (!pdf) return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  const bytes = await renderPdf(html, { title: `${model.title} ${model.number}` });
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": "inline; filename=sample.pdf",
    },
  });
}
