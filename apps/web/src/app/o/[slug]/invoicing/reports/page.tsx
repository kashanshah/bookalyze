import { ArrowRight, Clock3, Package, ReceiptText, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { getInvoicingContext } from "@/server/invoicing";

export const metadata: Metadata = { title: "Invoicing reports" };

const REPORTS = [
  {
    href: "ar-aging",
    title: "AR aging",
    body: "Who owes you, and how late: current, 1–30, 31–60, 61–90 and over 90 days.",
    icon: Clock3,
  },
  {
    href: "sales-by-customer",
    title: "Sales by customer",
    body: "What each customer bought in a period, before and after tax, net of credit notes.",
    icon: Users,
  },
  {
    href: "sales-by-item",
    title: "Sales by item",
    body: "What sold: quantities and sales for each item and service.",
    icon: Package,
  },
  {
    href: "tax-summary",
    title: "Tax summary",
    body: "Tax you charged customers, per rate, for any period.",
    icon: ReceiptText,
  },
] as const;

/** Invoicing → Reports: four reports worked out from your documents, on every plan. */
export default async function InvoicingReportsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const ctx = await getInvoicingContext(slug);
  return (
    <div className="grid gap-8">
      <PageHeader
        eyebrow="Invoicing"
        title="Reports"
        description={`What ${ctx.org.name} is owed and what it sold, straight from your invoices. Download any of them as CSV or print them.`}
      />
      <div className="grid gap-4 md:grid-cols-2">
        {REPORTS.map((r, i) => (
          <Link
            key={r.href}
            href={`/o/${slug}/invoicing/reports/${r.href}`}
            className="group fade-in-0 slide-in-from-bottom-2 animate-in fill-mode-both"
            style={{ animationDelay: `${i * 60}ms` }}
          >
            <div className="flex h-full flex-col gap-3 rounded-2xl border bg-card p-5 shadow-xs transition-all duration-200 group-hover:-translate-y-0.5 group-hover:border-primary/30 group-hover:shadow-lg group-hover:shadow-primary/5">
              <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <r.icon className="size-5" />
              </span>
              <div className="flex-1">
                <p className="font-medium">{r.title}</p>
                <p className="mt-1 text-muted-foreground text-sm leading-relaxed">{r.body}</p>
              </div>
              <span className="inline-flex items-center gap-1 font-medium text-primary text-sm">
                Open report
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5 rtl:rotate-180" />
              </span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
