import { INVOICE_DOCUMENT_KINDS } from "@bookalyze/core";
import { getInvoicingSettings, getSeries, invoicingAccountOptions } from "@bookalyze/db";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { nowIn } from "@/lib/dates";
import { inOrg } from "@/server/accounting";
import { getInvoicingContext } from "@/server/invoicing";
import { isOrgAdmin } from "@/server/org";
import { SeriesRow, SettingsForm } from "../_components/settings-forms";

export const metadata: Metadata = { title: "Invoicing settings" };

export default async function InvoicingSettingsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const ctx = await getInvoicingContext(slug);
  const canManage = isOrgAdmin(ctx);
  const today = nowIn(ctx.profile.timezone).date;
  const { settings, accounts, series } = await inOrg(ctx, async (tx) => ({
    settings: await getInvoicingSettings(tx),
    accounts: await invoicingAccountOptions(tx),
    series: await Promise.all(
      INVOICE_DOCUMENT_KINDS.map(async (kind) => ({ kind, ...(await getSeries(tx, kind)) })),
    ),
  }));

  return (
    <div className="grid gap-10">
      <PageHeader
        title="Invoicing settings"
        description={
          canManage
            ? "What new documents start with, how they're numbered, and the details printed on them."
            : "Only the company's owners and admins can change these."
        }
      />
      <SettingsForm
        slug={slug}
        canManage={canManage}
        incomeAccounts={accounts.income}
        initial={{
          defaultTerms: settings?.defaultTerms ?? "net_30",
          taxMode: settings?.taxMode === "inclusive" ? "inclusive" : "exclusive",
          defaultNotes: settings?.defaultNotes ?? "",
          defaultFooter: settings?.defaultFooter ?? "",
          paymentInstructions: settings?.paymentInstructions ?? "",
          incomeAccountId: settings?.incomeAccountId ?? "",
          sellerEmail: settings?.sellerEmail ?? "",
          sellerPhone: settings?.sellerPhone ?? "",
          sellerWebsite: settings?.sellerWebsite ?? "",
        }}
      />

      <section className="grid gap-4">
        <div>
          <h2 className="font-semibold text-base">Numbering</h2>
          <p className="mt-1 max-w-2xl text-muted-foreground text-sm">
            Each kind counts on its own. Use {"{YYYY}"}, {"{YY}"} or {"{MM}"} in a prefix or suffix
            for the year or month. Numbers only go forward, so none is ever used twice. Invoices
            share their numbers with marketplace order invoices.
          </p>
        </div>
        <ul className="divide-y rounded-2xl border bg-card">
          {series.map((s) => (
            <SeriesRow
              key={s.kind}
              slug={slug}
              kind={s.kind}
              prefix={s.prefix}
              suffix={s.suffix}
              nextNumber={s.nextNumber}
              today={today}
              canManage={canManage}
            />
          ))}
        </ul>
      </section>

      <p className="text-muted-foreground text-sm">
        Your logo, colour and Arabic name are on the{" "}
        <Link href={`/o/${slug}/company/brand`} className="text-primary hover:underline">
          Brand page
        </Link>
        ; templates are on{" "}
        <Link href={`/o/${slug}/invoicing/templates`} className="text-primary hover:underline">
          Templates
        </Link>
        .
      </p>
    </div>
  );
}
