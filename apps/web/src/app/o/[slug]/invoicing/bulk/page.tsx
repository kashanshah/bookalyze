import { INVOICING_PRO_FEATURES } from "@bookalyze/core";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { getInvoicingContext, hasInvoicingPro } from "@/server/invoicing";
import { bulkPlanContext } from "@/server/invoicing-bulk";
import { ProUpgrade } from "../_components/pro-upgrade";
import { BulkWizard } from "./bulk-wizard";

export const metadata: Metadata = { title: "Bulk invoicing" };

/**
 * Many invoices from one spreadsheet: upload a CSV, match its columns, check every row, then make
 * drafts (or issue and send them) in one go. Invoicing Pro.
 */
export default async function BulkInvoicingPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getInvoicingContext(slug);
  const base = `/o/${slug}/invoicing`;
  const pro = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.bulk);
  const context = pro ? await bulkPlanContext(ctx) : null;

  return (
    <div className="grid gap-6">
      <div>
        <Button asChild variant="ghost" size="sm" className="-ms-2.5">
          <Link href={base}>
            <ArrowLeft className="rtl:rotate-180" />
            Invoicing
          </Link>
        </Button>
      </div>
      <PageHeader
        title="Bulk invoicing"
        description="Make many invoices from one spreadsheet. Every row is checked before anything is made, and rows with the same invoice reference become one invoice."
      />
      {context ? (
        <BulkWizard slug={slug} customFields={context.customFields} locale={ctx.profile.locale} />
      ) : (
        <ProUpgrade
          slug={slug}
          feature={INVOICING_PRO_FEATURES.bulk}
          title="Bulk invoicing"
          body="Upload a spreadsheet and get an invoice for every customer in it: checked row by row, saved as drafts or issued and emailed with your saved message."
          preview={<BulkPreview />}
        />
      )}
    </div>
  );
}

/** A spreadsheet turning into three invoices: what the feature does, drawn small. */
function BulkPreview() {
  const rows = [
    ["A1", "Atlas Interiors", "4,500.00"],
    ["A1", "Atlas Interiors", "1,080.00"],
    ["B1", "Harbour Coffee", "2,200.00"],
    ["C1", "Juniper Studio", "950.00"],
  ];
  const invoices = [
    ["INV-0141", "Atlas Interiors", "5,580.00"],
    ["INV-0142", "Harbour Coffee", "2,200.00"],
    ["INV-0143", "Juniper Studio", "950.00"],
  ];
  return (
    <div className="grid gap-3">
      <div className="overflow-hidden rounded-md border bg-background">
        <div className="border-b bg-muted/60 px-2 py-1 font-medium text-[11px] text-muted-foreground">
          december.csv
        </div>
        {rows.map((r, i) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed picture.
            key={i}
            className="grid grid-cols-[2rem_minmax(0,1fr)_auto] gap-2 border-b px-2 py-1 text-[11px] last:border-b-0"
          >
            <span className="text-muted-foreground">{r[0]}</span>
            <span className="truncate">{r[1]}</span>
            <span className="tabular-nums">{r[2]}</span>
          </div>
        ))}
      </div>
      <div className="grid gap-1.5">
        {invoices.map((r) => (
          <div
            key={r[0]}
            className="flex items-center justify-between gap-2 rounded-md border bg-card px-2 py-1.5 text-[11px]"
          >
            <span className="min-w-0 truncate">
              <span className="font-medium">{r[0]}</span>{" "}
              <span className="text-muted-foreground">{r[1]}</span>
            </span>
            <span className="tabular-nums">AED {r[2]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
