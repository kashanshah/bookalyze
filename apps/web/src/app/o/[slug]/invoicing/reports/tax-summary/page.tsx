import { can } from "@bookalyze/core";
import type { Metadata } from "next";
import { getInvoicingContext } from "@/server/invoicing";
import { TaxSummaryView } from "../_components/report-views";
import { type InvoicingReportQuery, invoicingExportHref, loadInvoiceTaxSummary } from "../data";

export const metadata: Metadata = { title: "Tax summary" };

export default async function TaxSummaryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<InvoicingReportQuery>;
}) {
  const { slug } = await params;
  const ctx = await getInvoicingContext(slug);
  const data = await loadInvoiceTaxSummary(ctx, await searchParams);
  const marketplace = data.includeMarketplace ? "1" : undefined;
  return (
    <TaxSummaryView
      slug={slug}
      company={ctx.org.name}
      locale={ctx.profile.locale}
      currency={ctx.profile.baseCurrency}
      from={data.from}
      to={data.to}
      presets={data.presets}
      report={data.report}
      hasAccounting={can(ctx.plan, ctx.enabledModules, "accounting.core")}
      includeMarketplace={data.includeMarketplace}
      hasMarketplace={data.hasMarketplace}
      csvHref={
        data.report.rows.length
          ? invoicingExportHref(slug, "tax-summary", { from: data.from, to: data.to, marketplace })
          : undefined
      }
    />
  );
}
