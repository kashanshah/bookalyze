import { PDF_ZIP_LIMIT, storedZip, uniqueFileNames } from "@bookalyze/core";
import { getDocumentRow, listDocuments } from "@bookalyze/db";
import {
  documentListQuery,
  isListScope,
} from "@/app/o/[slug]/invoicing/_components/document-list-scopes";
import { nowIn } from "@/lib/dates";
import { inOrg } from "@/server/accounting";
import { getInvoicingContext } from "@/server/invoicing";
import { documentPdfBytes } from "@/server/invoicing-pdf";
import { logWarn } from "@/server/log";

// Printing with Chromium: Node only. Stored copies are read; the rest are printed one by one.
export const runtime = "nodejs";
export const maxDuration = 300;

/** Stop printing new PDFs after this long, so the zip arrives well inside the time limit. */
const PRINT_BUDGET_MS = 240_000;

/**
 * The PDFs of a document list (its tab, search and kind) in one zip: the newest
 * `PDF_ZIP_LIMIT`. A PDF that couldn't be made in time is listed in "not-included.txt".
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string; scope: string }> },
) {
  const { slug, scope } = await params;
  if (!isListScope(scope)) return new Response("Not found", { status: 404 });
  const ctx = await getInvoicingContext(slug);
  const today = nowIn(ctx.profile.timezone).date;
  const { filter, config, tab } = documentListQuery(
    scope,
    new URL(request.url).searchParams,
    today,
  );
  const listed = await inOrg(ctx, (tx) =>
    listDocuments(tx, { ...filter, limit: PDF_ZIP_LIMIT, offset: 0 }),
  );
  if (!listed.rows.length) return new Response("Nothing to export.", { status: 404 });

  const started = Date.now();
  const files: { name: string; bytes: Uint8Array }[] = [];
  const missed: string[] = [];
  for (const doc of listed.rows) {
    const label = doc.numberText ?? `Draft ${doc.id.slice(0, 8)}`;
    if (Date.now() - started > PRINT_BUDGET_MS) {
      missed.push(`${label}: out of time, download it on its own page`);
      continue;
    }
    try {
      const row = await inOrg(ctx, (tx) => getDocumentRow(tx, doc.id));
      const pdf = row ? await documentPdfBytes(ctx, row) : null;
      if (pdf) files.push({ name: pdf.fileName, bytes: pdf.bytes });
      else missed.push(`${label}: not found`);
    } catch (error) {
      logWarn("invoicing.zip_pdf_failed", { documentId: doc.id }, error);
      missed.push(`${label}: the PDF couldn't be made`);
    }
  }
  const names = uniqueFileNames(files.map((f) => f.name));
  const entries = files.map((f, i) => ({ name: names[i] ?? f.name, bytes: f.bytes }));
  if (missed.length || listed.total > listed.rows.length) {
    const lines = [
      ...missed,
      ...(listed.total > listed.rows.length
        ? [
            `This zip holds the newest ${listed.rows.length} of ${listed.total}. Narrow the list (a tab or a search) to export the rest.`,
          ]
        : []),
    ];
    entries.push({
      name: "not-included.txt",
      bytes: new TextEncoder().encode(`${lines.join("\r\n")}\r\n`),
    });
  }
  const zip = storedZip(entries);
  const name = `${config.title.toLowerCase().replaceAll(" ", "-")}${tab.key !== "all" ? `-${tab.key}` : ""}-${today}.zip`;
  return new Response(new Uint8Array(zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
