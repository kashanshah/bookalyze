import { BULK_TEMPLATE_CSV } from "@bookalyze/core";
import { getInvoicingContext } from "@/server/invoicing";

/** The example spreadsheet for bulk invoicing (synthetic rows), for members of the company. */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await getInvoicingContext(slug);
  return new Response(`${BULK_TEMPLATE_CSV}\n`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="bulk-invoices-example.csv"',
      "cache-control": "private, max-age=3600",
    },
  });
}
