import { customerParties, listDocuments, listPresets } from "@bookalyze/db";
import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { nowIn } from "@/lib/dates";
import { inOrg } from "@/server/accounting";
import { getInvoicingContext } from "@/server/invoicing";
import { listRecurring } from "@/server/invoicing-send";
import { RecurringList } from "../_components/recurring-list";

export const metadata: Metadata = { title: "Recurring invoices" };

/** Schedules that make (and usually send) the same invoice every week, month, quarter or year. */
export default async function RecurringPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ from?: string }>;
}) {
  const { slug } = await params;
  const { from } = await searchParams;
  const ctx = await getInvoicingContext(slug);
  const { locale, timezone } = ctx.profile;
  const today = nowIn(timezone).date;
  const [rows, options] = await Promise.all([
    listRecurring(ctx),
    inOrg(ctx, async (tx) => {
      const [customers, invoices, presets] = await Promise.all([
        customerParties(tx),
        listDocuments(tx, { kinds: ["invoice"], limit: 100 }),
        listPresets(tx, "invoice"),
      ]);
      return { customers, invoices: invoices.rows, presets };
    }),
  ]);

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Recurring invoices"
        description="Bill the same customer on a schedule. Bookalyze makes each invoice, numbers it, puts it in your books and (if you like) emails it, in the morning of the day it's due to go out."
      />
      <RecurringList
        slug={slug}
        locale={locale}
        today={today}
        startFrom={from ?? null}
        rows={rows.map((r) => ({
          id: r.id,
          name: r.name,
          contactId: r.contactId,
          contactName: r.contactName,
          frequency: r.frequency,
          every: r.every,
          startsOn: r.startsOn,
          nextOn: r.nextOn,
          endsOn: r.endsOn,
          remaining: r.remaining,
          autoSend: r.autoSend,
          status: r.status,
          preview: r.preview,
          runs: r.runs,
          currency: r.currency,
          lineCount: r.lineCount,
          lastInvoice: r.lastInvoice,
        }))}
        customers={options.customers.map((c) => ({ id: c.id, name: c.name, email: c.email }))}
        invoices={options.invoices.map((d) => ({
          id: d.id,
          label: d.numberText ?? "Draft invoice",
          contactId: d.contactId,
          contactName: d.contactName,
          total: String(d.total),
          currency: d.currency,
        }))}
        presets={options.presets.map((p) => ({ id: p.id, name: p.name }))}
      />
    </div>
  );
}
