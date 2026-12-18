import { customerParties, getInvoicingSettings, listDocuments, listPresets } from "@bookalyze/db";
import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { nowIn } from "@/lib/dates";
import { inOrg } from "@/server/accounting";
import { getInvoicingContext } from "@/server/invoicing";
import { listRecurring } from "@/server/invoicing-send";
import { connectReady } from "@/server/stripe-connect";
import { RecurringList } from "../_components/recurring-list";

export const metadata: Metadata = { title: "Recurring invoices" };

/** Schedules that make (and usually send) the same invoice every week, month, quarter or year. */
export default async function RecurringPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ from?: string; as?: string }>;
}) {
  const { slug } = await params;
  const { from, as } = await searchParams;
  const ctx = await getInvoicingContext(slug);
  const { locale, timezone } = ctx.profile;
  const today = nowIn(timezone).date;
  const [rows, options] = await Promise.all([
    listRecurring(ctx),
    inOrg(ctx, async (tx) => {
      const [customers, invoices, presets, settings] = await Promise.all([
        customerParties(tx),
        listDocuments(tx, { kinds: ["invoice"], limit: 100 }),
        listPresets(tx, "invoice"),
        getInvoicingSettings(tx),
      ]);
      return {
        customers,
        invoices: invoices.rows,
        presets,
        // Subscriptions are paid by card: only once Stripe takes payments.
        cardPayments:
          connectReady() &&
          Boolean(settings?.stripeAccountId) &&
          settings?.stripeAccountStatus === "active",
      };
    }),
  ]);

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Recurring invoices"
        description="Bill the same customer on a schedule. Bookalyze makes each invoice, numbers it, puts it in your books and (if you like) emails it, in the morning of the day it's due to go out. Make it a subscription and each one is paid by card automatically."
      />
      <RecurringList
        slug={slug}
        locale={locale}
        today={today}
        startFrom={from ?? null}
        startAsSubscription={as === "subscription"}
        cardPayments={options.cardPayments}
        companyName={ctx.org.name}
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
          collection: r.collection === "subscription" ? "subscription" : "invoice",
          cancelPolicy: r.cancelPolicy === "end_of_term" ? "end_of_term" : "anytime",
          subscriptionStatus: r.subscriptionStatus,
          cardLabel: r.cardLabel,
          cancelledAt: r.cancelledAt ? r.cancelledAt.toISOString().slice(0, 10) : null,
          cancelledBy: r.cancelledBy,
        }))}
        customers={options.customers.map((c) => ({ id: c.id, name: c.name, email: c.email }))}
        invoices={options.invoices.map((d) => ({
          id: d.id,
          label: d.numberText ?? "Draft invoice",
          contactId: d.contactId,
          contactName: d.contactName,
          total: String(d.total),
          currency: d.currency,
          issueDate: d.issueDate,
          // An issued invoice with nothing paid can be the first invoice of a subscription.
          canStart: ["issued", "sent", "viewed"].includes(d.status) && Number(d.amountPaid) === 0,
        }))}
        presets={options.presets.map((p) => ({ id: p.id, name: p.name }))}
      />
    </div>
  );
}
