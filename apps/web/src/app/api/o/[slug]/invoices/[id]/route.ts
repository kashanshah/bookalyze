import { adoptLegacyOrderInvoice, getInvoiceById, getMarketplaceDocumentById } from "@bookalyze/db";
import { inOrg } from "@/server/accounting";
import { getCommerceContext } from "@/server/commerce";
import { logError, logWarn } from "@/server/log";
import { storeOrderInvoicePdf } from "@/server/order-invoices";
import { PdfRenderError } from "@/server/pdf-render";
import { downloadUrl, readLocalFile, storageDriver } from "@/server/storage";

// An invoice not printed yet is printed with Chromium: Node only, time for a cold start.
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
 * Downloads an order's customer invoice for a member of its company. Order invoices are
 * Invoicing documents (`source = "marketplace_order"`) that keep the old invoice's id, so links
 * made before the move still work. The stored PDF is served as is; one not printed yet is
 * printed with its template now and kept.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string; id: string }> },
) {
  const { slug, id } = await params;
  if (!UUID.test(id)) return new Response("Not found", { status: 404 });
  const ctx = await getCommerceContext(slug);
  const invoice = await inOrg(ctx, async (tx) => {
    const found = await getMarketplaceDocumentById(tx, id);
    if (found) return found;
    // One an older app version saved while this one deployed: move it across first.
    const legacy = await getInvoiceById(tx, id);
    if (!legacy) return null;
    await adoptLegacyOrderInvoice(tx, legacy.orderId);
    return getMarketplaceDocumentById(tx, id);
  });
  if (!invoice) return new Response("Not found", { status: 404 });
  const download = new URL(request.url).searchParams.get("download") === "1";

  if (invoice.storageKey && invoice.fileName) {
    if (storageDriver() === "s3") {
      const url = await downloadUrl({
        key: invoice.storageKey,
        fileName: invoice.fileName,
        contentType: "application/pdf",
        download,
      });
      if (url) return Response.redirect(url, 302);
    } else {
      try {
        const bytes = await readLocalFile(invoice.storageKey);
        return pdfResponse(bytes, invoice.fileName, download, "private, max-age=300");
      } catch (error) {
        // The row says the file exists, so a missing file is worth knowing about. Print it again.
        logWarn("storage.local_file_missing", { invoiceId: id }, error);
      }
    }
  }

  try {
    const printed = await storeOrderInvoicePdf(ctx, invoice);
    if (!printed) return new Response("Not found", { status: 404 });
    return pdfResponse(printed.bytes, printed.fileName, download, "private, no-store");
  } catch (error) {
    if (!(error instanceof PdfRenderError)) throw error;
    logError("invoice.pdf_failed", error, { invoiceId: id });
    return new Response("The PDF couldn't be made. Try again in a moment.", { status: 503 });
  }
}
