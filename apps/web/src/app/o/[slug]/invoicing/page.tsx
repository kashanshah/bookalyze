import { daysOverdue, formatDecimal, parseDecimal } from "@bookalyze/core";
import {
  getInvoicingSettings,
  invoicingOverview,
  listDocuments,
  recentInvoicingActivity,
} from "@bookalyze/db";
import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Amount } from "@/components/accounting/amount";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { formatDate, nowIn } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { inOrg } from "@/server/accounting";
import { getInvoicingContext } from "@/server/invoicing";
import { eventLabel } from "./_components/events";
import { NewDocumentMenu } from "./_components/new-document-menu";

export const metadata: Metadata = { title: "Invoicing" };

/**
 * Where the money stands: what customers owe, what's late, what came in this month and what's
 * still a draft. The late invoices are listed first, since they're the ones to chase.
 */
export default async function InvoicingOverviewPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const ctx = await getInvoicingContext(slug);
  const { locale, timezone, baseCurrency } = ctx.profile;
  const today = nowIn(timezone).date;
  const monthStart = `${today.slice(0, 8)}01`;
  const { overview, overdue, activity, settings, any } = await inOrg(ctx, async (tx) => {
    const [overview, overdue, activity, settings, any] = await Promise.all([
      invoicingOverview(tx, { today, monthStart }),
      listDocuments(tx, { overdueOn: today, limit: 6 }),
      recentInvoicingActivity(tx, 10),
      getInvoicingSettings(tx),
      listDocuments(tx, { limit: 1, archived: "any" }),
    ]);
    return { overview, overdue, activity, settings, any: any.total > 0 };
  });
  const base = `/o/${slug}/invoicing`;

  if (!any) return <FirstRun slug={slug} hasSettings={Boolean(settings)} />;

  const figures = [
    {
      label: "Customers owe you",
      value: overview.outstanding.amount,
      note: `${overview.outstanding.count} unpaid`,
      href: `${base}/invoices?status=unpaid`,
      tone: "",
    },
    {
      label: "Overdue",
      value: overview.overdue.amount,
      note:
        overview.overdue.count > 0 ? `${overview.overdue.count} past the due date` : "Nothing late",
      href: `${base}/invoices?status=overdue`,
      tone: overview.overdue.count > 0 ? "text-destructive" : "",
    },
    {
      label: "Paid this month",
      value: overview.paidThisMonth.amount,
      note: `${overview.paidThisMonth.count} ${overview.paidThisMonth.count === 1 ? "payment" : "payments"}`,
      href: `${base}/invoices?status=paid`,
      tone: "",
    },
    {
      label: "Quotes waiting",
      value: overview.openQuotes.amount,
      note: `${overview.openQuotes.count} open`,
      href: `${base}/quotes?status=open`,
      tone: "",
    },
  ];

  return (
    <div className="grid gap-8">
      <PageHeader
        title="Invoicing"
        description="Bill customers, follow up what's owed and record payments. Every invoice goes straight into your books."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="ghost">
              <Link href={`${base}/bulk`}>Bulk invoicing</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`${base}/new?kind=quote`}>New quote</Link>
            </Button>
            <NewDocumentMenu slug={slug} />
          </div>
        }
      />

      <section
        aria-label="Where the money stands"
        className="grid grid-cols-2 gap-x-6 gap-y-6 border-y py-6 lg:grid-cols-4 lg:gap-x-0 lg:divide-x"
      >
        {figures.map((f) => (
          <Link
            key={f.label}
            href={f.href}
            className="group grid content-start gap-1 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring lg:px-6 lg:first:ps-0"
          >
            <span className="text-muted-foreground text-sm">{f.label}</span>
            <Amount
              value={f.value}
              currency={baseCurrency}
              locale={locale}
              className={cn("font-semibold text-2xl tracking-tight sm:text-[28px]", f.tone)}
            />
            <span className="text-muted-foreground text-xs group-hover:text-foreground">
              {f.note}
            </span>
          </Link>
        ))}
      </section>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className="grid content-start gap-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-semibold text-base">To chase</h2>
            {overview.overdue.count > overdue.rows.length ? (
              <Link
                href={`${base}/invoices?status=overdue`}
                className="text-primary text-sm hover:underline"
              >
                All {overview.overdue.count} overdue
              </Link>
            ) : null}
          </div>
          {overdue.rows.length === 0 ? (
            <div className="rounded-2xl border border-dashed px-5 py-8 text-sm">
              <p className="font-medium">Nobody is late paying.</p>
              <p className="mt-1 text-muted-foreground">
                Invoices past their due date show up here, oldest first, so you know who to call.
              </p>
            </div>
          ) : (
            <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
              {[...overdue.rows]
                .sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""))
                .map((doc) => {
                  const late = daysOverdue(doc.dueDate, today);
                  return (
                    <li key={doc.id}>
                      <Link
                        href={`${base}/documents/${doc.id}`}
                        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 px-4 py-3 transition-colors hover:bg-accent/40 sm:px-5"
                      >
                        <span className="min-w-0 truncate font-medium text-sm">
                          {doc.contactName ?? "No customer"}
                        </span>
                        <Amount
                          value={formatDecimal(
                            parseDecimal(doc.total) - parseDecimal(doc.amountPaid),
                          )}
                          currency={doc.currency}
                          locale={locale}
                          className="text-end font-medium text-sm"
                        />
                        <span className="text-muted-foreground text-xs">
                          {doc.numberText} · due{" "}
                          {doc.dueDate ? formatDate(doc.dueDate, locale) : "—"}
                        </span>
                        <span className="tabular text-end text-destructive text-xs">
                          {late} {late === 1 ? "day" : "days"} late
                        </span>
                      </Link>
                    </li>
                  );
                })}
            </ul>
          )}
          {overview.drafts > 0 ? (
            <Link
              href={`${base}/invoices?status=draft`}
              className="flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm transition-colors hover:bg-accent/40 sm:px-5"
            >
              <span>
                <span className="tabular font-medium">{overview.drafts}</span>{" "}
                {overview.drafts === 1 ? "draft hasn't" : "drafts haven't"} been issued yet
              </span>
              <ArrowRight className="size-4 text-muted-foreground rtl:rotate-180" />
            </Link>
          ) : null}
        </section>

        <section className="grid content-start gap-3">
          <h2 className="font-semibold text-base">Recent activity</h2>
          {activity.length === 0 ? (
            <p className="text-muted-foreground text-sm">Nothing yet.</p>
          ) : (
            <ol className="grid gap-0.5">
              {activity.map((a) => (
                <li key={a.id}>
                  <Link
                    href={`${base}/documents/${a.documentId}`}
                    className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 rounded-lg px-2 py-2 transition-colors hover:bg-accent/40"
                  >
                    <span className="min-w-0 truncate text-sm">{eventLabel(a, a, locale)}</span>
                    <span className="tabular text-muted-foreground text-xs">
                      {formatDate(a.at.toISOString().slice(0, 10), locale)}
                    </span>
                    <span className="col-span-2 truncate text-muted-foreground text-xs">
                      {[a.numberText ?? "Draft", a.contactName].filter(Boolean).join(" · ")}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}

/** A company that hasn't made a document yet: what the first one takes, in three steps. */
function FirstRun({ slug, hasSettings }: { slug: string; hasSettings: boolean }) {
  const base = `/o/${slug}/invoicing`;
  const steps = [
    {
      title: "Check how your documents look",
      body: "Pick a template and add your email and payment details. Your logo comes from the Brand page.",
      href: `${base}/templates`,
      action: hasSettings ? "Templates" : "Choose a template",
    },
    {
      title: "Create an invoice",
      body: "Choose the customer (or add one as you type), add what you sold, and watch the invoice take shape beside you.",
      href: `${base}/new?kind=invoice`,
      action: "New invoice",
    },
    {
      title: "Issue it, then record the payment",
      body: "Issuing numbers it and puts it in your books as money owed. When they pay, record it and it's done.",
      href: `${base}/invoices`,
      action: "Invoices",
    },
  ];
  return (
    <div className="grid gap-8">
      <PageHeader
        title="Invoicing"
        description="Bill customers, follow up what's owed and record payments. Every invoice goes straight into your books."
        actions={<NewDocumentMenu slug={slug} />}
      />
      <section className="grid gap-6 rounded-2xl border bg-card p-6 sm:p-8">
        <div className="grid gap-1">
          <h2 className="font-semibold text-lg">Your first invoice takes a couple of minutes</h2>
          <p className="max-w-xl text-muted-foreground text-sm">
            Quotes, credit notes, receipts and the other documents work the same way. Start from the
            menu beside New invoice.
          </p>
        </div>
        <ol className="grid gap-6 md:grid-cols-3">
          {steps.map((s, i) => (
            <li key={s.title} className="grid content-start gap-2">
              <span className="tabular font-semibold text-muted-foreground text-sm">{i + 1}</span>
              <span className="font-medium">{s.title}</span>
              <span className="text-muted-foreground text-sm leading-relaxed">{s.body}</span>
              <Link href={s.href} className="text-primary text-sm hover:underline">
                {s.action}
              </Link>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
