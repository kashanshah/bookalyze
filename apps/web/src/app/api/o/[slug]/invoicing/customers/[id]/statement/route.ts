import { getInvoicingContext } from "@/server/invoicing";
import { customerStatementPdf } from "@/server/invoicing-send";
import { logError } from "@/server/log";
import { PdfRenderError } from "@/server/pdf-render";

// Printing with Chromium: Node only, and give a cold start time to launch the browser.
export const runtime = "nodejs";
export const maxDuration = 60;

/** A customer's statement as a PDF: ?from=YYYY-MM-DD&to=YYYY-MM-DD&currency=CAD. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string; id: string }> },
) {
  const { slug, id } = await params;
  const ctx = await getInvoicingContext(slug);
  const q = new URL(request.url).searchParams;
  try {
    const pdf = await customerStatementPdf(ctx, {
      contactId: id,
      from: q.get("from") ?? "",
      to: q.get("to") ?? "",
      currency: q.get("currency") || null,
    });
    if (!pdf.ok) return new Response(pdf.message, { status: 400 });
    const download = q.get("download") === "1";
    return new Response(new Uint8Array(pdf.bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(pdf.fileName)}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (!(error instanceof PdfRenderError)) throw error;
    logError("invoicing.statement_pdf_failed", error, { contactId: id });
    return new Response("The PDF couldn't be made. Try again in a moment.", { status: 503 });
  }
}
