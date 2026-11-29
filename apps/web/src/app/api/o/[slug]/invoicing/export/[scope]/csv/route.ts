import { CSV_EXPORT_LIMIT, documentListCsv } from "@bookalyze/core";
import { listDocuments } from "@bookalyze/db";
import {
  documentListQuery,
  isListScope,
} from "@/app/o/[slug]/invoicing/_components/document-list-scopes";
import { nowIn } from "@/lib/dates";
import { inOrg } from "@/server/accounting";
import { getInvoicingContext } from "@/server/invoicing";

/** A document list as CSV, with the list's tab, search and kind (`status`, `q`, `kind`). */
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
  const { rows } = await inOrg(ctx, (tx) =>
    listDocuments(tx, { ...filter, limit: CSV_EXPORT_LIMIT, offset: 0 }),
  );
  const csv = documentListCsv(
    rows.map((r) => ({ ...r, total: String(r.total), amountPaid: String(r.amountPaid) })),
  );
  const name = `${config.title.toLowerCase().replaceAll(" ", "-")}${tab.key !== "all" ? `-${tab.key}` : ""}-${today}.csv`;
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
