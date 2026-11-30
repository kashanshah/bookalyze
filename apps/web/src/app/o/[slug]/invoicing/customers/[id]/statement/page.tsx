import { isZeroAmount, STATEMENT_AGING_BUCKETS, STATEMENT_AGING_LABELS } from "@bookalyze/core";
import { ArrowLeft, Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Amount } from "@/components/accounting/amount";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { nowIn } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { getInvoicingContext } from "@/server/invoicing";
import { customerStatement, defaultStatementPeriod } from "@/server/invoicing-send";
import { PreviewFrame } from "../../../_components/preview-frame";
import { StatementSend } from "../../../_components/statement-send";

export const metadata: Metadata = { title: "Statement" };

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A customer's statement of account for a period: what they owed at the start, what was billed
 * and paid, what they owe now and how late it is. Printed as a PDF or emailed.
 */
export default async function StatementPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  searchParams: Promise<{ from?: string; to?: string; currency?: string }>;
}) {
  const { slug, id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const sp = await searchParams;
  const ctx = await getInvoicingContext(slug);
  const { locale, timezone } = ctx.profile;
  const today = nowIn(timezone).date;
  const period = defaultStatementPeriod(today);
  const from = sp.from && ISO.test(sp.from) ? sp.from : period.from;
  const to = sp.to && ISO.test(sp.to) ? sp.to : period.to;
  const result = await customerStatement(ctx, {
    contactId: id,
    from,
    to: to < from ? from : to,
    currency: sp.currency && /^[A-Z]{3}$/.test(sp.currency) ? sp.currency : null,
  });
  if (!result.ok) notFound();
  const { statement, customer, currencies, html } = result;
  const base = `/o/${slug}/invoicing`;
  const query = new URLSearchParams({
    from: statement.from,
    to: statement.to,
    currency: statement.currency,
  });

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-2">
          <Button
            asChild
            variant="ghost"
            size="icon"
            aria-label="Back to the customer"
            className="mt-0.5"
          >
            <Link href={`${base}/customers/${id}`}>
              <ArrowLeft className="rtl:rotate-180" />
            </Link>
          </Button>
          <div className="min-w-0">
            <h1 className="font-semibold text-[26px] leading-tight tracking-tight">Statement</h1>
            <p className="mt-1 truncate text-muted-foreground text-sm">{customer.name}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline">
            <a href={`/api/o/${slug}/invoicing/customers/${id}/statement?${query}&download=1`}>
              <Download />
              PDF
            </a>
          </Button>
          <StatementSend
            slug={slug}
            input={{
              contactId: id,
              from: statement.from,
              to: statement.to,
              currency: statement.currency,
            }}
            defaultTo={customer.email}
          />
        </div>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="st-from">From</Label>
          <Input
            id="st-from"
            name="from"
            type="date"
            defaultValue={statement.from}
            className="w-40"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="st-to">To</Label>
          <Input id="st-to" name="to" type="date" defaultValue={statement.to} className="w-40" />
        </div>
        {currencies.length > 1 ? (
          <div className="grid gap-1.5">
            <Label htmlFor="st-currency">Currency</Label>
            <select
              id="st-currency"
              name="currency"
              defaultValue={statement.currency}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            >
              {currencies.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <Button type="submit" variant="secondary">
          Show
        </Button>
      </form>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-y py-5 sm:grid-cols-4">
        <Figure label="Owed at the start">
          <Amount
            value={statement.opening}
            currency={statement.currency}
            locale={locale}
            className="text-xl"
            muteZero
          />
        </Figure>
        <Figure label="Billed">
          <Amount
            value={statement.billed}
            currency={statement.currency}
            locale={locale}
            className="text-xl"
            muteZero
          />
        </Figure>
        <Figure label="Paid">
          <Amount
            value={statement.paid}
            currency={statement.currency}
            locale={locale}
            className="text-xl"
            muteZero
          />
        </Figure>
        <Figure label="Owed at the end">
          <Amount
            value={statement.closing}
            currency={statement.currency}
            locale={locale}
            className="font-semibold text-xl"
            muteZero
          />
        </Figure>
      </dl>

      <section className="grid gap-3">
        <h2 className="font-semibold text-sm">How late</h2>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {STATEMENT_AGING_BUCKETS.map((b) => (
            <li
              key={b}
              className={cn(
                "grid gap-1 rounded-xl border p-3",
                b !== "current" && !isZeroAmount(statement.aging[b]) && "border-destructive/40",
              )}
            >
              <span className="text-muted-foreground text-xs">{STATEMENT_AGING_LABELS[b]}</span>
              <Amount
                value={statement.aging[b]}
                currency={statement.currency}
                locale={locale}
                muteZero
              />
            </li>
          ))}
        </ul>
      </section>

      <PreviewFrame html={html} title={`Statement for ${customer.name}`} pages={1.4} interactive />
    </div>
  );
}

function Figure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid content-start gap-1">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
