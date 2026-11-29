import { clientIp, withinLimit } from "@/server/hosted-limits";
import { hostedDocumentForPdf } from "@/server/invoicing-hosted";
import { documentPdfBytes } from "@/server/invoicing-pdf";
import { logError } from "@/server/log";
import { PdfRenderError } from "@/server/pdf-render";

// Printing with Chromium: Node only, and give a cold start time to launch the browser.
export const runtime = "nodejs";
export const maxDuration = 60;

/** The customer's PDF of a document, from its hosted page. */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (
    !withinLimit(`pdf:${token}`, 30, 60_000) ||
    !withinLimit(`pdf-ip:${clientIp(request.headers)}`, 60, 60_000)
  ) {
    return new Response("Too many downloads. Try again in a minute.", { status: 429 });
  }
  const found = await hostedDocumentForPdf(token);
  if (!found) return new Response("Not found", { status: 404 });
  try {
    const pdf = await documentPdfBytes(found.ctx, found.row);
    if (!pdf) return new Response("Not found", { status: 404 });
    const download = new URL(request.url).searchParams.get("download") === "1";
    return new Response(new Uint8Array(pdf.bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(pdf.fileName)}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex, nofollow",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch (error) {
    if (!(error instanceof PdfRenderError)) throw error;
    logError("invoicing.hosted_pdf_failed", error, {});
    return new Response("The PDF couldn't be made. Try again in a moment.", { status: 503 });
  }
}
