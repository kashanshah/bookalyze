import type { Metadata } from "next";
import { getInvoicingContext } from "@/server/invoicing";
import { ArAgingView } from "../_components/report-views";
import { type InvoicingReportQuery, invoicingExportHref, loadArAging } from "../data";

export const metadata: Metadata = { title: "AR aging" };

export default async function ArAgingPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<InvoicingReportQuery>;
}) {
  const { slug } = await params;
  const ctx = await getInvoicingContext(slug);
  const data = await loadArAging(ctx, await searchParams);
  const marketplace = data.includeMarketplace ? "1" : undefined;
  return (
    <ArAgingView
      slug={slug}
      company={ctx.org.name}
      locale={ctx.profile.locale}
      currency={ctx.profile.baseCurrency}
      date={data.date}
      presets={data.presets}
      aging={data.aging}
      includeMarketplace={data.includeMarketplace}
      hasMarketplace={data.hasMarketplace}
      csvHref={
        data.aging.documentCount
          ? invoicingExportHref(slug, "ar-aging", { date: data.date, marketplace })
          : undefined
      }
    />
  );
}
