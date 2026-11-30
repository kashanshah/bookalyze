import {
  arAging,
  type DocumentStatus,
  fiscalYearFor,
  formatDecimal,
  INVOICE_DOCUMENT_KIND_INFO,
  type InvoiceDocumentKind,
  isOpen,
  parseDecimal,
  salesByCustomer,
} from "@bookalyze/core";
import {
  agingDocuments,
  customerBalances,
  getContact,
  listDocuments,
  salesDocuments,
} from "@bookalyze/db";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Amount } from "@/components/accounting/amount";
import { Button } from "@/components/ui/button";
import { formatDate, nowIn } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { inOrg } from "@/server/accounting";
import { getInvoicingContext } from "@/server/invoicing";
import { fiscalConfigOf } from "@/server/org";
import { DocumentStatusBadge } from "../../_components/status-badge";
import { AgingBar } from "../../reports/_components/report-parts";
import { CustomerProSection } from "./_components/customer-pro-section";

export const metadata: Metadata = { title: "Customer" };

/** One customer: how to reach them, what they owe, and every document made for them. */
export default async function CustomerPage({
  params,
}: {
  params: Promise<{ slug: string; id: string }>;
}) {
  const { slug, id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const ctx = await getInvoicingContext(slug);
  const { locale, timezone, baseCurrency } = ctx.profile;
  const today = nowIn(timezone).date;
  const fy = fiscalYearFor(today, fiscalConfigOf(ctx.profile));
  const loaded = await inOrg(ctx, async (tx) => {
    const contact = await getContact(tx, id);
    if (!contact) return null;
    const [docs, balances, agingRows, salesRows] = await Promise.all([
      listDocuments(tx, { contactId: id, limit: 200 }),
      customerBalances(tx, today, id),
      agingDocuments(tx, { asOf: today, contactId: id }),
      salesDocuments(tx, { from: fy.start, to: fy.end, contactId: id }),
    ]);
    return { contact, docs, balance: balances.get(id) ?? null, agingRows, salesRows };
  });
  if (!loaded) notFound();
  const { contact, docs, balance, agingRows, salesRows } = loaded;
  const aging = arAging(agingRows, { asOf: today, baseCurrency });
  const sales = salesByCustomer(salesRows, baseCurrency).totals;
  const base = `/o/${slug}/invoicing`;
  const open = docs.rows.filter((d) => isOpen(d.status as DocumentStatus));

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-2">
          <Button
            asChild
            variant="ghost"
            size="icon"
            aria-label="Back to customers"
            className="mt-0.5"
          >
            <Link href={`${base}/customers`}>
              <ArrowLeft className="rtl:rotate-180" />
            </Link>
          </Button>
          <div className="min-w-0">
            <h1 className="truncate font-semibold text-[26px] leading-tight tracking-tight">
              {contact.name}
            </h1>
            <p className="mt-1 text-muted-foreground text-sm">
              {[contact.email, contact.phone].filter(Boolean).join(" · ") ||
                "No email or phone yet"}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline">
            <Link href={`/o/${slug}/accounting/contacts/${id}`}>Edit details</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`${base}/customers/${id}/statement`}>Statement</Link>
          </Button>
          <NewDocumentMenuFor slug={slug} customerId={id} />
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-y py-5 sm:grid-cols-4">
        <div className="grid gap-1">
          <dt className="text-muted-foreground text-sm">Owes you</dt>
          <dd>
            <Amount
              value={balance?.balance ?? "0"}
              currency={baseCurrency}
              locale={locale}
              className={cn(
                "font-semibold text-xl",
                (balance?.overdue ?? 0) > 0 && "text-destructive",
              )}
              muteZero
            />
          </dd>
        </div>
        <div className="grid gap-1">
          <dt className="text-muted-foreground text-sm">Unpaid</dt>
          <dd className="tabular text-xl">{balance?.open ?? 0}</dd>
        </div>
        <div className="grid gap-1">
          <dt className="text-muted-foreground text-sm">Overdue</dt>
          <dd className={cn("tabular text-xl", (balance?.overdue ?? 0) > 0 && "text-destructive")}>
            {balance?.overdue ?? 0}
          </dd>
        </div>
        <div className="grid gap-1">
          <dt className="text-muted-foreground text-sm">Billing address</dt>
          <dd className="whitespace-pre-line text-sm">{contact.address ?? "—"}</dd>
        </div>
      </dl>
      {open.some((d) => d.currency !== baseCurrency) ? (
        <p className="-mt-3 text-muted-foreground text-xs">
          Amounts in other currencies are counted in {baseCurrency} at the rate on each invoice.
        </p>
      ) : null}

      {aging.documentCount > 0 ? (
        <section aria-labelledby="aging-heading" className="grid gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="aging-heading" className="font-semibold text-base">
              How late
            </h2>
            <Link
              href={`${base}/reports/ar-aging`}
              className="text-primary text-sm hover:underline"
            >
              AR aging for everyone
            </Link>
          </div>
          <AgingBar amounts={aging.totals} currency={baseCurrency} locale={locale} compact />
        </section>
      ) : null}

      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
        <div className="grid gap-1">
          <dt className="text-muted-foreground text-sm">Sales this year</dt>
          <dd>
            <Amount
              value={sales.net}
              currency={baseCurrency}
              locale={locale}
              className="font-medium text-lg"
              muteZero
            />
            <span className="block text-muted-foreground text-xs">{fy.label}, before tax</span>
          </dd>
        </div>
        <div className="grid gap-1">
          <dt className="text-muted-foreground text-sm">Billed this year</dt>
          <dd>
            <Amount
              value={sales.total}
              currency={baseCurrency}
              locale={locale}
              className="font-medium text-lg"
              muteZero
            />
            <span className="block text-muted-foreground text-xs">With tax, less credit notes</span>
          </dd>
        </div>
        <div className="grid gap-1">
          <dt className="text-muted-foreground text-sm">Documents this year</dt>
          <dd className="tabular font-medium text-lg">
            {sales.documents}
            {sales.creditNotes ? (
              <span className="block font-normal text-muted-foreground text-xs">
                and {sales.creditNotes} {sales.creditNotes === 1 ? "credit note" : "credit notes"}
              </span>
            ) : null}
          </dd>
        </div>
        <div className="grid gap-1">
          <dt className="text-muted-foreground text-sm">Last document</dt>
          <dd className="tabular font-medium text-lg">
            {balance?.lastIssued ? formatDate(balance.lastIssued, locale) : "—"}
          </dd>
        </div>
      </dl>

      <section className="grid gap-3">
        <h2 className="font-semibold text-base">Documents</h2>
        {docs.rows.length === 0 ? (
          <div className="rounded-2xl border border-dashed p-8 text-sm">
            <p className="font-medium">Nothing made for {contact.name} yet.</p>
            <p className="mt-1 text-muted-foreground">
              Their invoices, quotes and receipts will be listed here.
            </p>
          </div>
        ) : (
          <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
            {docs.rows.map((d) => {
              const owed = formatDecimal(parseDecimal(d.total) - parseDecimal(d.amountPaid));
              const openDoc = isOpen(d.status as DocumentStatus);
              return (
                <li key={d.id}>
                  <Link
                    href={`${base}/documents/${d.id}`}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-accent/40 sm:grid-cols-[8rem_minmax(0,1fr)_7rem_auto_minmax(0,9rem)] sm:px-5"
                  >
                    <span className="font-medium text-sm">{d.numberText ?? "Draft"}</span>
                    <span className="hidden text-muted-foreground text-sm sm:block">
                      {INVOICE_DOCUMENT_KIND_INFO[d.kind as InvoiceDocumentKind].label}
                    </span>
                    <span className="tabular hidden text-muted-foreground text-sm sm:block">
                      {formatDate(d.issueDate, locale)}
                    </span>
                    <span className="row-start-2 sm:row-start-auto">
                      <DocumentStatusBadge doc={d} today={today} />
                    </span>
                    <span className="col-start-2 row-start-1 text-end text-sm sm:col-start-auto sm:row-start-auto">
                      <Amount
                        value={openDoc ? owed : d.total}
                        currency={d.currency}
                        locale={locale}
                      />
                      {openDoc ? (
                        <span className="block text-muted-foreground text-xs">due</span>
                      ) : null}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <CustomerProSection ctx={ctx} contactId={id} customerName={contact.name} />
    </div>
  );
}

/** New invoice (or another kind) with this customer already chosen. */
function NewDocumentMenuFor({ slug, customerId }: { slug: string; customerId: string }) {
  return (
    <Button asChild>
      <Link href={`/o/${slug}/invoicing/new?kind=invoice&customer=${customerId}`}>New invoice</Link>
    </Button>
  );
}
