import { getDocumentRow, setDocumentStatus } from "@bookalyze/db";
import { inOrg } from "@/server/accounting";
import { ApiError, authenticate, bearerToken, keyAllowsOrg } from "@/server/api/core";
import { runAsApiKey } from "@/server/api/principal";
import { getInvoicingContext } from "@/server/invoicing";
import { printDocument, renderDocument } from "@/server/invoicing-render";
import { logError, logWarn } from "@/server/log";
import { PdfRenderError } from "@/server/pdf-render";
import {
  downloadUrl,
  invoiceKey,
  putStoredFile,
  readLocalFile,
  storageDriver,
} from "@/server/storage";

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
 * A document's PDF, for a member of its company. A stored copy is served as is; otherwise the
 * document is printed now and, once issued, kept, so the next download (and the customer's copy)
 * doesn't print it again. Recording a payment or voiding clears the copy so the stamp is current.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string; id: string }> },
) {
  const { slug, id } = await params;
  if (!UUID.test(id)) return new Response("Not found", { status: 404 });
  // The API's get_invoice_document links here: an API key works as well as a signed-in browser.
  if (bearerToken(request)) {
    try {
      const principal = await authenticate(request);
      return await runAsApiKey(principal, async () => {
        const ctx = await getInvoicingContext(slug);
        if (!keyAllowsOrg(principal, ctx.org.id)) return new Response("Not found", { status: 404 });
        return servePdf(request, ctx, id);
      });
    } catch (error) {
      if (error instanceof ApiError) {
        return Response.json(
          { error: { code: error.code, message: error.message } },
          { status: error.status },
        );
      }
      throw error;
    }
  }
  return servePdf(request, await getInvoicingContext(slug), id);
}

type Ctx = Awaited<ReturnType<typeof getInvoicingContext>>;

async function servePdf(request: Request, ctx: Ctx, id: string): Promise<Response> {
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
    if (row.status !== "draft" && storageDriver() !== "none") {
      await keepCopy(ctx, row.id, rendered.fileName, bytes, row.updatedAt);
    }
    return pdfResponse(bytes, rendered.fileName, download, "private, no-store");
  } catch (error) {
    if (!(error instanceof PdfRenderError)) throw error;
    logError("invoicing.pdf_failed", error, { documentId: id });
    return new Response("The PDF couldn't be made. Try again in a moment.", { status: 503 });
  }
}

/**
 * Stores the printed PDF on an issued document. Losing the race to a payment or another download
 * only costs a reprint, so a failure is logged and never fails the download.
 */
async function keepCopy(
  ctx: Ctx,
  id: string,
  fileName: string,
  bytes: Uint8Array,
  printedVersion: Date,
) {
  try {
    const key = invoiceKey(ctx.org.id, id, fileName);
    await putStoredFile({ key, bytes, contentType: "application/pdf" });
    await inOrg(ctx, async (tx) => {
      const current = await getDocumentRow(tx, id);
      // Changed since it was printed (paid, voided): this copy is already out of date.
      if (
        !current ||
        current.storageKey ||
        current.updatedAt.getTime() !== printedVersion.getTime()
      )
        return;
      await setDocumentStatus(tx, id, { storageKey: key, fileName });
    });
  } catch (error) {
    logWarn("invoicing.pdf_store_failed", { documentId: id }, error);
  }
}
