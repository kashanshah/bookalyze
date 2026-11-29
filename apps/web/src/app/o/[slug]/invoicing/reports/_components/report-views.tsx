import {
  AGING_BUCKET_LABELS,
  AGING_BUCKETS,
  type ArAging,
  formatDecimal,
  formatTaxRate,
  INVOICE_DOCUMENT_KIND_INFO,
  parseDecimal,
  type SalesByCustomer,
  type SalesByItem,
  shareOfLargest,
  type TaxSummary,
} from "@bookalyze/core";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { DatePreset, RangePreset } from "@/app/o/[slug]/accounting/reports/periods";
import { DateControls, RangeControls } from "@/app/o/[slug]/accounting/reports/report-controls";
import { ReportCard } from "@/app/o/[slug]/accounting/reports/report-parts";
import { Amount } from "@/components/accounting/amount";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { MarketplaceToggle } from "./marketplace-toggle";
import {
  AgingBar,
  BUCKET_TONE,
  EmptyReport,
  FigureStrip,
  InvoicingReportHeader,
  ReportNotes,
  ShareBar,
} from "./report-parts";

/**
 * The four Invoicing reports as plain views: the pages load the data, and `/dev/invoicing-reports`
 * shows the same views with made-up data.
 */

type Common = {
  slug: string;
  company: string;
  locale: string;
  currency: string;
  includeMarketplace: boolean;
  hasMarketplace: boolean;
  csvHref?: string | undefined;
};

type RangeProps = { from: string; to: string; presets: RangePreset[] };

const HEAD = "font-medium text-muted-foreground text-xs uppercase tracking-wider";

function plural(n: number, one: string, many = `${one}s`) {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

function Controls({ children, common }: { children: React.ReactNode; common: Common }) {
  return (
    <div className="grid gap-3">
      {children}
      {common.hasMarketplace || common.includeMarketplace ? (
        <MarketplaceToggle checked={common.includeMarketplace} />
      ) : null}
    </div>
  );
}

function rangeLabel(from: string, to: string, locale: string) {
  return `${formatDate(from, locale)} – ${formatDate(to, locale)}`;
}

function marketplaceNote(common: Common) {
  return common.includeMarketplace
    ? "Marketplace order invoices are counted. Their sales are also in your books through the marketplace's payouts."
    : "Marketplace order invoices are left out: their sales are already in your books through the marketplace's payouts.";
}

// ---------------------------------------------------------------------------------------------
// AR aging

export function ArAgingView({
  date,
  presets,
  aging,
  ...common
}: Common & { date: string; presets: DatePreset[]; aging: ArAging }) {
  const { slug, locale, currency } = common;
  const base = `/o/${slug}/invoicing`;
  const overdue = formatDecimal(
    AGING_BUCKETS.filter((b) => b !== "current").reduce(
      (sum, b) => sum + parseDecimal(aging.totals[b]),
      0n,
    ),
  );
  const isZero = (v: string) => parseDecimal(v) === 0n;
  const late = aging.customers.filter((c) =>
    c.documents.some((d) => d.bucket !== "current"),
  ).length;
  return (
    <div className="grid gap-6">
      <InvoicingReportHeader
        slug={slug}
        title="AR aging"
        company={common.company}
        period={`As of ${formatDate(date, locale)}`}
        description="What customers owe you, by how late it is. Open a customer to see each invoice."
      />
      <Controls common={common}>
        <DateControls date={date} presets={presets} csvHref={common.csvHref} />
      </Controls>

      {aging.documentCount === 0 ? (
        <EmptyReport title="Nobody owes you anything on this day.">
          Issued invoices that aren't paid in full show up here, sorted by how late they are.
        </EmptyReport>
      ) : (
        <>
          <FigureStrip
            currency={currency}
            locale={locale}
            figures={[
              {
                label: "Customers owe you",
                value: aging.totals.total,
                note: plural(aging.documentCount, "open document"),
              },
              {
                label: "Not due yet",
                value: aging.totals.current,
                note: "Current",
              },
              {
                label: "Overdue",
                value: overdue,
                note: late ? `${plural(late, "customer")} late` : "Nothing late",
                tone: late ? "text-destructive" : "",
              },
              {
                label: "Over 90 days",
                value: aging.totals.days_over_90,
                note: "Worth a call",
                tone: isZero(aging.totals.days_over_90) ? "" : "text-destructive",
              },
            ]}
          />

          <section aria-label="Owed by how late it is" className="grid gap-3">
            <AgingBar amounts={aging.totals} currency={currency} locale={locale} />
          </section>

          <ReportCard>
            <div
              className={cn(
                "hidden gap-3 border-b bg-muted/30 px-6 py-2.5 md:grid md:grid-cols-[minmax(0,1.7fr)_repeat(5,minmax(0,1fr))_minmax(0,1.1fr)]",
                HEAD,
              )}
            >
              <span>Customer</span>
              {AGING_BUCKETS.map((b) => (
                <span key={b} className="text-end">
                  {AGING_BUCKET_LABELS[b]}
                </span>
              ))}
              <span className="text-end">Total</span>
            </div>
            <ul className="divide-y">
              {aging.customers.map((c) => (
                <li key={c.contactId ?? "none"}>
                  <details className="group">
                    <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 px-5 py-3.5 text-sm transition-colors hover:bg-accent/40 sm:px-6 md:grid-cols-[minmax(0,1.7fr)_repeat(5,minmax(0,1fr))_minmax(0,1.1fr)] [&::-webkit-details-marker]:hidden">
                      <span className="flex min-w-0 items-center gap-1.5 font-medium">
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90 rtl:rotate-180 rtl:group-open:rotate-90 print:hidden" />
                        <span className="truncate">{c.name}</span>
                        <span className="shrink-0 font-normal text-muted-foreground text-xs">
                          {c.documents.length}
                        </span>
                      </span>
                      {AGING_BUCKETS.map((b) => (
                        <Amount
                          key={b}
                          value={c.amounts[b]}
                          currency={currency}
                          locale={locale}
                          muteZero
                          className={cn(
                            "hidden text-end md:block",
                            b !== "current" &&
                              parseDecimal(c.amounts[b]) > 0n &&
                              "text-destructive",
                          )}
                        />
                      ))}
                      <Amount
                        value={c.amounts.total}
                        currency={currency}
                        locale={locale}
                        className="text-end font-semibold"
                      />
                    </summary>
                    <div className="fade-in-0 animate-in border-t bg-muted/20 px-5 py-3 duration-200 sm:px-6">
                      <ul className="grid gap-1">
                        {c.documents.map((d) => (
                          <li key={d.id}>
                            <Link
                              href={`${base}/documents/${d.id}`}
                              className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5 rounded-lg px-2 py-2 text-sm transition-colors hover:bg-accent/60 sm:grid-cols-[8rem_minmax(0,1fr)_9rem_auto]"
                            >
                              <span className="inline-flex items-center gap-2 font-medium">
                                <span
                                  className={cn(
                                    "size-2 shrink-0 rounded-full",
                                    BUCKET_TONE[d.bucket],
                                  )}
                                />
                                {d.numberText ?? "—"}
                              </span>
                              <span className="truncate text-muted-foreground">
                                {d.kind === "credit_note"
                                  ? "Credit not used yet"
                                  : d.daysOverdue > 0
                                    ? `${plural(d.daysOverdue, "day")} late`
                                    : d.dueDate
                                      ? `Due ${formatDate(d.dueDate, locale)}`
                                      : "Due now"}
                                {d.kind !== "invoice" && d.kind !== "credit_note"
                                  ? ` · ${INVOICE_DOCUMENT_KIND_INFO[d.kind].label}`
                                  : ""}
                              </span>
                              <span className="tabular hidden text-muted-foreground sm:block">
                                {formatDate(d.issueDate, locale)}
                              </span>
                              <span className="text-end">
                                <Amount value={d.balance} currency={d.currency} locale={locale} />
                                {d.currency !== currency ? (
                                  <Amount
                                    value={d.baseBalance}
                                    currency={currency}
                                    locale={locale}
                                    className="block text-muted-foreground text-xs"
                                  />
                                ) : null}
                              </span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                      {c.contactId ? (
                        <Link
                          href={`${base}/customers/${c.contactId}`}
                          className="mt-2 inline-flex px-2 text-primary text-sm hover:underline print:hidden"
                        >
                          Open {c.name}
                        </Link>
                      ) : null}
                    </div>
                  </details>
                </li>
              ))}
            </ul>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 border-t bg-primary/5 px-5 py-3.5 font-semibold text-sm sm:px-6 md:grid-cols-[minmax(0,1.7fr)_repeat(5,minmax(0,1fr))_minmax(0,1.1fr)]">
              <span>Total</span>
              {AGING_BUCKETS.map((b) => (
                <Amount
                  key={b}
                  value={aging.totals[b]}
                  currency={currency}
                  locale={locale}
                  muteZero
                  className="hidden text-end md:block"
                />
              ))}
              <Amount
                value={aging.totals.total}
                currency={currency}
                locale={locale}
                className="text-end"
              />
            </div>
          </ReportCard>

          {aging.currencies.length > 1 ? <CurrencyAging aging={aging} locale={locale} /> : null}

          <ReportNotes>
            <p>
              Amounts are in {currency}, at the rate on each document. A document ages from its due
              date; payments and credit notes dated after {formatDate(date, locale)} aren't counted
              yet. Credit not used yet lowers the customer's balance.
            </p>
            <p>{marketplaceNote(common)}</p>
          </ReportNotes>
        </>
      )}
    </div>
  );
}

function CurrencyAging({ aging, locale }: { aging: ArAging; locale: string }) {
  return (
    <section className="grid gap-3">
      <div>
        <h2 className="font-semibold text-base">By document currency</h2>
        <p className="text-muted-foreground text-sm">
          What's owed in each currency it was billed in.
        </p>
      </div>
      <ReportCard>
        <ul className="divide-y">
          {aging.currencies.map((cur) => (
            <li
              key={cur.currency}
              className="grid gap-2 px-5 py-3.5 text-sm sm:px-6 md:grid-cols-[minmax(0,1.7fr)_repeat(5,minmax(0,1fr))_minmax(0,1.1fr)] md:items-baseline md:gap-3"
            >
              <span className="font-medium">
                {cur.currency}
                <span className="ms-2 font-normal text-muted-foreground text-xs">
                  {plural(cur.documents, "document")}
                </span>
              </span>
              {AGING_BUCKETS.map((b) => (
                <span
                  key={b}
                  className={cn(
                    "flex items-baseline justify-between gap-4 md:block md:text-end",
                    parseDecimal(cur.amounts[b]) === 0n && "hidden",
                  )}
                >
                  <span className="text-muted-foreground text-xs md:hidden">
                    {AGING_BUCKET_LABELS[b]}
                  </span>
                  <Amount value={cur.amounts[b]} currency={cur.currency} locale={locale} muteZero />
                </span>
              ))}
              <span className="flex items-baseline justify-between gap-4 font-semibold md:block md:text-end">
                <span className="font-normal text-muted-foreground text-xs md:hidden">Total</span>
                <Amount value={cur.amounts.total} currency={cur.currency} locale={locale} />
              </span>
            </li>
          ))}
        </ul>
      </ReportCard>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Sales by customer

export function SalesByCustomerView({
  from,
  to,
  presets,
  report,
  ...common
}: Common & RangeProps & { report: SalesByCustomer }) {
  const { slug, locale, currency } = common;
  const shares = shareOfLargest(report.rows.map((r) => r.net));
  const t = report.totals;
  return (
    <div className="grid gap-6">
      <InvoicingReportHeader
        slug={slug}
        title="Sales by customer"
        company={common.company}
        period={rangeLabel(from, to, locale)}
        description="Who you sold to in this period, net of credit notes. Quotes and drafts don't count."
      />
      <Controls common={common}>
        <RangeControls from={from} to={to} presets={presets} csvHref={common.csvHref} />
      </Controls>
      {report.rows.length === 0 ? (
        <EmptyReport title="No sales in this period.">
          Invoices and sales receipts you issue in this period are added up here, per customer.
        </EmptyReport>
      ) : (
        <>
          <FigureStrip
            currency={currency}
            locale={locale}
            figures={[
              { label: "Sales before tax", value: t.net },
              { label: "Tax", value: t.tax },
              { label: "Total billed", value: t.total },
              {
                label: "Customers",
                value: report.rows.length.toLocaleString(),
                money: false,
                note: `${plural(t.documents, "document")}${t.creditNotes ? `, ${plural(t.creditNotes, "credit note")}` : ""}`,
              },
            ]}
          />
          <ReportCard>
            <div
              className={cn(
                "hidden gap-4 border-b bg-muted/30 px-6 py-2.5 md:grid md:grid-cols-[minmax(0,2fr)_5rem_repeat(3,minmax(0,1fr))]",
                HEAD,
              )}
            >
              <span>Customer</span>
              <span className="text-end">Documents</span>
              <span className="text-end">Before tax</span>
              <span className="text-end">Tax</span>
              <span className="text-end">Total</span>
            </div>
            <ul className="divide-y">
              {report.rows.map((r, i) => (
                <li
                  key={r.contactId ?? "none"}
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 px-5 py-3.5 text-sm sm:px-6 md:grid-cols-[minmax(0,2fr)_5rem_repeat(3,minmax(0,1fr))] md:items-center"
                >
                  <span className="grid min-w-0 gap-1.5">
                    {r.contactId ? (
                      <Link
                        href={`/o/${slug}/invoicing/customers/${r.contactId}`}
                        className="truncate font-medium underline-offset-4 hover:text-primary hover:underline"
                      >
                        {r.name}
                      </Link>
                    ) : (
                      <span className="truncate font-medium">{r.name}</span>
                    )}
                    <ShareBar share={shares[i] ?? 0} className="max-w-56" />
                  </span>
                  <span className="tabular hidden text-end text-muted-foreground md:block">
                    {r.documents}
                    {r.creditNotes ? ` − ${r.creditNotes}` : ""}
                  </span>
                  <Amount
                    value={r.net}
                    currency={currency}
                    locale={locale}
                    className="text-end font-medium md:font-normal"
                  />
                  <span className="col-span-2 flex justify-between text-muted-foreground text-xs md:hidden">
                    <span>
                      {plural(r.documents, "document")}
                      {r.creditNotes ? `, ${plural(r.creditNotes, "credit note")}` : ""}
                    </span>
                    <span>
                      Tax <Amount value={r.tax} currency={currency} locale={locale} />
                    </span>
                  </span>
                  <Amount
                    value={r.tax}
                    currency={currency}
                    locale={locale}
                    muteZero
                    className="hidden text-end md:block"
                  />
                  <Amount
                    value={r.total}
                    currency={currency}
                    locale={locale}
                    className="hidden text-end md:block"
                  />
                </li>
              ))}
            </ul>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-4 border-t bg-primary/5 px-5 py-3.5 font-semibold text-sm sm:px-6 md:grid-cols-[minmax(0,2fr)_5rem_repeat(3,minmax(0,1fr))]">
              <span>Total</span>
              <span className="tabular hidden text-end md:block">{t.documents}</span>
              <Amount value={t.net} currency={currency} locale={locale} className="text-end" />
              <Amount
                value={t.tax}
                currency={currency}
                locale={locale}
                className="hidden text-end md:block"
              />
              <Amount
                value={t.total}
                currency={currency}
                locale={locale}
                className="hidden text-end md:block"
              />
            </div>
          </ReportCard>
          {report.currencies.length > 1 ? (
            <CurrencySales rows={report.currencies} locale={locale} />
          ) : null}
          <ReportNotes>
            <p>
              Amounts are in {currency}, at the rate on each document, by issue date. Credit notes
              count against the customer. Void documents, drafts, quotes, proformas and delivery
              notes aren't counted.
            </p>
            <p>{marketplaceNote(common)}</p>
          </ReportNotes>
        </>
      )}
    </div>
  );
}

function CurrencySales({ rows, locale }: { rows: SalesByCustomer["currencies"]; locale: string }) {
  return (
    <section className="grid gap-3">
      <h2 className="font-semibold text-base">By document currency</h2>
      <ReportCard>
        <ul className="divide-y">
          {rows.map((r) => (
            <li
              key={r.currency}
              className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 px-5 py-3 text-sm sm:px-6 md:grid-cols-[minmax(0,2fr)_5rem_repeat(3,minmax(0,1fr))]"
            >
              <span className="font-medium">{r.currency}</span>
              <span className="tabular hidden text-end text-muted-foreground md:block">
                {r.documents}
              </span>
              <Amount value={r.net} currency={r.currency} locale={locale} className="text-end" />
              <Amount
                value={r.tax}
                currency={r.currency}
                locale={locale}
                muteZero
                className="hidden text-end md:block"
              />
              <Amount
                value={r.total}
                currency={r.currency}
                locale={locale}
                className="hidden text-end md:block"
              />
            </li>
          ))}
        </ul>
      </ReportCard>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Sales by item

export function SalesByItemView({
  from,
  to,
  presets,
  report,
  ...common
}: Common & RangeProps & { report: SalesByItem }) {
  const { slug, locale, currency } = common;
  const shares = shareOfLargest(report.rows.map((r) => r.net));
  const items = report.rows.filter((r) => r.kind === "item" || r.kind === "line");
  const top = items[0];
  return (
    <div className="grid gap-6">
      <InvoicingReportHeader
        slug={slug}
        title="Sales by item"
        company={common.company}
        period={rangeLabel(from, to, locale)}
        description="What you sold in this period, before tax and net of credit notes. Saved items are grouped; other lines go by their description."
      />
      <Controls common={common}>
        <RangeControls from={from} to={to} presets={presets} csvHref={common.csvHref} />
      </Controls>
      {report.rows.length === 0 ? (
        <EmptyReport title="Nothing sold in this period.">
          The lines of invoices and sales receipts you issue are added up here, per item.
        </EmptyReport>
      ) : (
        <>
          <FigureStrip
            currency={currency}
            locale={locale}
            figures={[
              { label: "Sales before tax", value: report.total },
              {
                label: "Items and services",
                value: items.length.toLocaleString(),
                money: false,
              },
              ...(top ? [{ label: "Best seller", value: top.net, note: top.name }] : []),
            ]}
          />
          <ReportCard>
            <div
              className={cn(
                "hidden gap-4 border-b bg-muted/30 px-6 py-2.5 md:grid md:grid-cols-[minmax(0,2fr)_repeat(2,6rem)_minmax(0,1fr)]",
                HEAD,
              )}
            >
              <span>Item</span>
              <span className="text-end">Quantity</span>
              <span className="text-end">Documents</span>
              <span className="text-end">Before tax</span>
            </div>
            <ul className="divide-y">
              {report.rows.map((r, i) => (
                <li
                  key={r.key}
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 px-5 py-3.5 text-sm sm:px-6 md:grid-cols-[minmax(0,2fr)_repeat(2,6rem)_minmax(0,1fr)] md:items-center"
                >
                  <span className="grid min-w-0 gap-1.5">
                    <span
                      className={cn(
                        "truncate font-medium",
                        (r.kind === "discount" || r.kind === "shipping") && "text-muted-foreground",
                      )}
                    >
                      {r.name}
                    </span>
                    {r.kind === "item" || r.kind === "line" ? (
                      <ShareBar share={shares[i] ?? 0} className="max-w-56" />
                    ) : null}
                  </span>
                  <span className="tabular hidden text-end text-muted-foreground md:block">
                    {r.quantity ? formatQuantity(r.quantity, locale) : "—"}
                  </span>
                  <span className="tabular hidden text-end text-muted-foreground md:block">
                    {r.documents}
                  </span>
                  <Amount value={r.net} currency={currency} locale={locale} className="text-end" />
                  <span className="col-span-2 text-muted-foreground text-xs md:hidden">
                    {r.quantity ? `${formatQuantity(r.quantity, locale)} sold · ` : ""}
                    {plural(r.documents, "document")}
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex items-baseline justify-between gap-4 border-t bg-primary/5 px-5 py-3.5 font-semibold text-sm sm:px-6">
              <span>Total</span>
              <Amount value={report.total} currency={currency} locale={locale} />
            </div>
          </ReportCard>
          <ReportNotes>
            <p>
              Amounts are in {currency} before tax, after every discount, at the rate on each
              document. Document discounts are shared across the lines; shipping is its own row. The
              total matches Sales by customer.
            </p>
            <p>{marketplaceNote(common)}</p>
          </ReportNotes>
        </>
      )}
    </div>
  );
}

function formatQuantity(value: string, locale: string) {
  const [whole = "0", frac = ""] = value.replace("-", "").split(".");
  const trimmed = frac.replace(/0+$/, "");
  const grouped = new Intl.NumberFormat(locale).format(BigInt(whole));
  return `${value.startsWith("-") ? "−" : ""}${grouped}${trimmed ? `.${trimmed}` : ""}`;
}

// ---------------------------------------------------------------------------------------------
// Tax summary

export function TaxSummaryView({
  from,
  to,
  presets,
  report,
  hasAccounting,
  ...common
}: Common & RangeProps & { report: TaxSummary; hasAccounting: boolean }) {
  const { slug, locale, currency } = common;
  return (
    <div className="grid gap-6">
      <InvoicingReportHeader
        slug={slug}
        title="Tax summary"
        company={common.company}
        period={rangeLabel(from, to, locale)}
        description="Tax you charged customers in this period, per rate, net of credit notes."
      />
      <Controls common={common}>
        <RangeControls from={from} to={to} presets={presets} csvHref={common.csvHref} />
      </Controls>
      {report.rows.length === 0 && parseDecimal(report.totalTax) === 0n ? (
        <EmptyReport title="No tax charged in this period.">
          Add tax rates to your invoice lines and the tax you collect is added up here, per rate.
        </EmptyReport>
      ) : (
        <>
          <FigureStrip
            currency={currency}
            locale={locale}
            figures={[
              { label: "Tax collected", value: report.totalTax },
              { label: "Rates used", value: report.rows.length.toLocaleString(), money: false },
            ]}
          />
          <ReportCard>
            <div
              className={cn(
                "hidden gap-4 border-b bg-muted/30 px-6 py-2.5 md:grid md:grid-cols-[minmax(0,2fr)_6rem_repeat(2,minmax(0,1fr))]",
                HEAD,
              )}
            >
              <span>Rate</span>
              <span className="text-end">Documents</span>
              <span className="text-end">Taxable sales</span>
              <span className="text-end">Tax collected</span>
            </div>
            <ul className="divide-y">
              {report.rows.map((r) => (
                <li
                  key={r.taxRateId}
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 px-5 py-3.5 text-sm sm:px-6 md:grid-cols-[minmax(0,2fr)_6rem_repeat(2,minmax(0,1fr))] md:items-baseline"
                >
                  <span className="min-w-0">
                    <span className="font-medium">{r.name}</span>
                    <span className="ms-2 text-muted-foreground text-xs">
                      {formatTaxRate(r.rate)}%
                    </span>
                  </span>
                  <span className="tabular hidden text-end text-muted-foreground md:block">
                    {r.documents}
                  </span>
                  <Amount
                    value={r.taxable}
                    currency={currency}
                    locale={locale}
                    className="hidden text-end md:block"
                  />
                  <Amount
                    value={r.tax}
                    currency={currency}
                    locale={locale}
                    className="text-end font-medium"
                  />
                  <span className="col-span-2 flex justify-between text-muted-foreground text-xs md:hidden">
                    <span>{plural(r.documents, "document")}</span>
                    <span>
                      On <Amount value={r.taxable} currency={currency} locale={locale} />
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex items-baseline justify-between gap-4 border-t bg-primary/5 px-5 py-3.5 font-semibold text-sm sm:px-6">
              <span>Total tax collected</span>
              <Amount value={report.totalTax} currency={currency} locale={locale} />
            </div>
          </ReportCard>
          {report.currencies.length > 1 ? (
            <section className="grid gap-3">
              <h2 className="font-semibold text-base">By document currency</h2>
              <ReportCard>
                <ul className="divide-y">
                  {report.currencies.map((c) => (
                    <li
                      key={c.currency}
                      className="flex items-baseline justify-between gap-4 px-5 py-3 text-sm sm:px-6"
                    >
                      <span className="font-medium">{c.currency}</span>
                      <Amount value={c.tax} currency={c.currency} locale={locale} />
                    </li>
                  ))}
                </ul>
              </ReportCard>
            </section>
          ) : null}
          <ReportNotes>
            <p>
              Amounts are in {currency}, at the rate on each document, by issue date. This covers
              your documents only.
              {hasAccounting ? (
                <>
                  {" "}
                  For your sales tax return (tax paid on purchases too), use{" "}
                  <Link
                    href={`/o/${slug}/accounting/reports/sales-tax`}
                    className="text-primary underline-offset-4 hover:underline"
                  >
                    Accounting → Sales tax
                  </Link>
                  .
                </>
              ) : null}
            </p>
            <p>{marketplaceNote(common)}</p>
          </ReportNotes>
        </>
      )}
    </div>
  );
}
