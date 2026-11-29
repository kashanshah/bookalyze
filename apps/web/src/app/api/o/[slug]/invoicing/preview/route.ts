import { previewDocumentSchema } from "@/lib/validation/invoicing-preview";
import { getInvoicingContext } from "@/server/invoicing";
import { printDocument, renderDraftPreview } from "@/server/invoicing-render";
import { logError } from "@/server/log";
import { PdfRenderError } from "@/server/pdf-render";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * The preview runs in a sandboxed iframe: no scripts, no network beyond our own fonts and inline
 * images, and it can't navigate or submit anything.
 */
const PREVIEW_CSP =
  "default-src 'none'; img-src data: 'self'; font-src 'self'; style-src 'unsafe-inline'; sandbox";

/**
 * Renders an unsaved document from the editor (nothing is saved): HTML for the live preview, or a
 * draft PDF when `format` is "pdf".
 */
export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getInvoicingContext(slug);
  const parsed = previewDocumentSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      { error: "Check the document.", issues: parsed.error.issues.slice(0, 20) },
      { status: 400 },
    );
  }
  const draft = parsed.data;
  const rendered = await renderDraftPreview(ctx, draft, draft.format === "pdf" ? "pdf" : "screen");

  if (draft.format === "html") {
    return new Response(rendered.html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": PREVIEW_CSP,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
  try {
    const bytes = await printDocument(rendered);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(rendered.fileName)}`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (!(error instanceof PdfRenderError)) throw error;
    logError("invoicing.preview_pdf_failed", error);
    return new Response("The PDF couldn't be made. Try again in a moment.", { status: 503 });
  }
}
