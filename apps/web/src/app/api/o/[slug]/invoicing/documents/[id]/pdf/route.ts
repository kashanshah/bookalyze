import { getDocumentRow } from "@bookalyze/db";
import { inOrg } from "@/server/accounting";
import { getInvoicingContext } from "@/server/invoicing";
import { printDocument, renderDocument } from "@/server/invoicing-render";
import { logError, logWarn } from "@/server/log";
import { PdfRenderError } from "@/server/pdf-render";
import { downloadUrl, readLocalFile, storageDriver } from "@/server/storage";

// Printing with Chromium: Node only, and give a cold start time to launch the browser.
export const runtime = "nodejs";
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function pdfResponse(bytes: Uint8Array, fileName: string, download: boolean, cache: string) {
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      "Cache-Control": cache,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/**
 * A document's PDF, for a member of its company. A stored copy (made when the document was
 * issued) is served as is; otherwise the document is printed now.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string; id: string }> },
) {
  const { slug, id } = await params;
  if (!UUID.test(id)) return new Response("Not found", { status: 404 });
  const ctx = await getInvoicingContext(slug);
  const download = new URL(request.url).searchParams.get("download") === "1";

  const row = await inOrg(ctx, (tx) => getDocumentRow(tx, id));
  if (!row) return new Response("Not found", { status: 404 });

  if (row.storageKey && row.fileName) {
    if (storageDriver() === "s3") {
      const url = await downloadUrl({
        key: row.storageKey,
        fileName: row.fileName,
        contentType: "application/pdf",
        download,
      });
      if (url) return Response.redirect(url, 302);
    } else {
      try {
        const bytes = await readLocalFile(row.storageKey);
        return pdfResponse(bytes, row.fileName, download, "private, max-age=300");
      } catch (error) {
        // Fall through and print it again.
        logWarn("storage.local_file_missing", { documentId: id }, error);
      }
    }
  }

  const rendered = await renderDocument(ctx, id, "pdf");
  if (!rendered) return new Response("Not found", { status: 404 });
  try {
    const bytes = await printDocument(rendered);
    return pdfResponse(bytes, rendered.fileName, download, "private, no-store");
  } catch (error) {
    if (!(error instanceof PdfRenderError)) throw error;
    logError("invoicing.pdf_failed", error, { documentId: id });
    return new Response("The PDF couldn't be made. Try again in a moment.", { status: 503 });
  }
}
