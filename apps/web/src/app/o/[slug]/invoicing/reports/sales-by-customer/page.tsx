import type { Metadata } from "next";
import { getInvoicingContext } from "@/server/invoicing";
import { SalesByCustomerView } from "../_components/report-views";
import { type InvoicingReportQuery, invoicingExportHref, loadSalesByCustomer } from "../data";

export const metadata: Metadata = { title: "Sales by customer" };

export default async function SalesByCustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<InvoicingReportQuery>;
}) {
  const { slug } = await params;
  const ctx = await getInvoicingContext(slug);
  const data = await loadSalesByCustomer(ctx, await searchParams);
  const marketplace = data.includeMarketplace ? "1" : undefined;
  return (
    <SalesByCustomerView
      slug={slug}
      company={ctx.org.name}
      locale={ctx.profile.locale}
      currency={ctx.profile.baseCurrency}
      from={data.from}
      to={data.to}
      presets={data.presets}
      report={data.report}
      includeMarketplace={data.includeMarketplace}
      hasMarketplace={data.hasMarketplace}
      csvHref={
        data.report.rows.length
          ? invoicingExportHref(slug, "sales-by-customer", {
              from: data.from,
              to: data.to,
              marketplace,
            })
          : undefined
      }
    />
  );
}
