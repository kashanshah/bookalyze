import "server-only";
import { type DocumentRow, getDocumentRow, setDocumentStatus } from "@bookalyze/db";
import { inOrg } from "./accounting";
import type { InvoicingContext } from "./invoicing";
import { printDocument, renderDocument } from "./invoicing-render";
import { logWarn } from "./log";
import { invoiceKey, putStoredFile, readStoredFile, storageDriver } from "./storage";

/**
 * A document's PDF as bytes, for an email attachment or the hosted page's download: the stored
 * copy when there is one, else printed now and (once issued) kept for next time. Throws
 * PdfRenderError when Chromium can't print it.
 */
export async function documentPdfBytes(
  ctx: InvoicingContext,
  row: Pick<DocumentRow, "id" | "status" | "storageKey" | "fileName" | "updatedAt">,
): Promise<{ bytes: Uint8Array; fileName: string } | null> {
  if (row.storageKey && row.fileName) {
    try {
      return { bytes: await readStoredFile(row.storageKey), fileName: row.fileName };
    } catch (error) {
      logWarn("storage.stored_pdf_missing", { documentId: row.id }, error);
    }
  }
  const rendered = await renderDocument(ctx, row.id, "pdf");
  if (!rendered) return null;
  const bytes = await printDocument(rendered);
  if (row.status !== "draft" && storageDriver() !== "none") {
    await keepPdfCopy(ctx, row.id, rendered.fileName, bytes, row.updatedAt);
  }
  return { bytes, fileName: rendered.fileName };
}

/**
 * Stores the printed PDF on an issued document. Losing the race to a payment or another download
 * only costs a reprint, so a failure is logged and never fails the download.
 */
export async function keepPdfCopy(
  ctx: InvoicingContext,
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
