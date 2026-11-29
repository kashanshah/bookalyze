import {
  arAgingCsv,
  csvFileName,
  formatTaxRate,
  invoiceTaxSummaryCsv,
  type ReportMeta,
  salesByCustomerCsv,
  salesByItemCsv,
} from "@bookalyze/core";
import {
  type InvoicingReportQuery,
  loadArAging,
  loadInvoiceTaxSummary,
  loadSalesByCustomer,
  loadSalesByItem,
} from "@/app/o/[slug]/invoicing/reports/data";
import { getInvoicingContext } from "@/server/invoicing";

/**
 * An Invoicing report as a CSV download, for the same URL parameters as its page. Members only:
 * the invoicing context checks the session and membership, and the data is read inside withOrg().
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string; report: string }> },
) {
  const { slug, report } = await params;
  const ctx = await getInvoicingContext(slug);
  const search = new URL(request.url).searchParams;
  const query: InvoicingReportQuery = {};
  for (const key of ["from", "to", "date", "marketplace"] as const) {
    const value = search.get(key);
    if (value) query[key] = value;
  }
  const company = ctx.org.name;
  const meta = (name: string, period: string): ReportMeta => ({
    company,
    report: name,
    period,
    currency: ctx.profile.baseCurrency,
  });
  const file = (csv: string, ...name: string[]) =>
    new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${csvFileName(company, ...name)}"`,
        "Cache-Control": "private, no-store",
      },
    });

  switch (report) {
    case "ar-aging": {
      const { date, aging } = await loadArAging(ctx, query);
      return file(arAgingCsv(aging, meta("AR aging", `As of ${date}`)), "ar aging", date);
    }
    case "sales-by-customer": {
      const { from, to, report: data } = await loadSalesByCustomer(ctx, query);
      return file(
        salesByCustomerCsv(data, meta("Sales by customer", `${from} to ${to}`)),
        "sales by customer",
        from,
        "to",
        to,
      );
    }
    case "sales-by-item": {
      const { from, to, report: data } = await loadSalesByItem(ctx, query);
      return file(
        salesByItemCsv(data, meta("Sales by item", `${from} to ${to}`)),
        "sales by item",
        from,
        "to",
        to,
      );
    }
    case "tax-summary": {
      const { from, to, report: data } = await loadInvoiceTaxSummary(ctx, query);
      return file(
        invoiceTaxSummaryCsv(
          data,
          meta("Tax summary", `${from} to ${to}`),
          (r) => `${r.name} ${formatTaxRate(r.rate)}%`,
        ),
        "tax summary",
        from,
        "to",
        to,
      );
    }
    default:
      return new Response("Not found", { status: 404 });
  }
}
