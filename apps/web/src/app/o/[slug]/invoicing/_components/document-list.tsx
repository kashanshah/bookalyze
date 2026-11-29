import {
  type DocumentStatus,
  daysOverdue,
  formatDecimal,
  INVOICE_DOCUMENT_KIND_INFO,
  type InvoiceDocumentKind,
  parseDecimal,
  readPaging,
} from "@bookalyze/core";
import { type DocumentListFilter, documentStatusCounts, listDocuments } from "@bookalyze/db";
import { Search } from "lucide-react";
import Link from "next/link";
import { Amount } from "@/components/accounting/amount";
import { PageHeader } from "@/components/shell/page-header";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { formatDate, nowIn } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { inOrg } from "@/server/accounting";
import { getInvoicingContext } from "@/server/invoicing";
import { NewDocumentMenu } from "./new-document-menu";
import { DocumentStatusBadge } from "./status-badge";

export type ListScope = "invoices" | "quotes" | "documents";

type Tab = {
  key: string;
  label: string;
  filter: (today: string) => DocumentListFilter;
  /** Which count from `documentStatusCounts` to show beside it. */
  count?: (counts: Record<string, number>) => number;
};

const OPEN: DocumentStatus[] = ["issued", "sent", "viewed", "partly_paid"];
const sum = (counts: Record<string, number>, keys: string[]) =>
  keys.reduce((n, k) => n + (counts[k] ?? 0), 0);

const SCOPES: Record<
  ListScope,
  {
    title: string;
    description: string;
    kinds: InvoiceDocumentKind[];
    primary: InvoiceDocumentKind;
    noun: readonly [string, string];
    tabs: Tab[];
    empty: { title: string; body: string };
  }
> = {
  invoices: {
    title: "Invoices",
    description:
      "Everything you've billed. Unpaid invoices count toward what customers owe you; record a payment when the money arrives.",
    kinds: ["invoice", "deposit_invoice", "commercial_invoice"],
    primary: "invoice",
    noun: ["invoice", "invoices"],
    tabs: [
      { key: "all", label: "All", filter: () => ({}) },
      {
        key: "unpaid",
        label: "Unpaid",
        filter: () => ({ statuses: OPEN }),
        count: (c) => sum(c, OPEN),
      },
      {
        key: "overdue",
        label: "Overdue",
        filter: (today) => ({ overdueOn: today }),
        count: (c) => c.overdue ?? 0,
      },
      {
        key: "draft",
        label: "Drafts",
        filter: () => ({ statuses: ["draft"] }),
        count: (c) => c.draft ?? 0,
      },
      { key: "paid", label: "Paid", filter: () => ({ statuses: ["paid"] }) },
      { key: "void", label: "Void", filter: () => ({ statuses: ["void"] }) },
    ],
    empty: {
      title: "No invoices yet",
      body: "Create your first invoice: pick a customer, add what you sold, and issue it. It goes into your books as money owed to you.",
    },
  },
  quotes: {
    title: "Quotes",
    description:
      "Price offers to customers. Nothing goes into your books until a quote becomes an invoice, which takes one click.",
    kinds: ["quote"],
    primary: "quote",
    noun: ["quote", "quotes"],
    tabs: [
      { key: "all", label: "All", filter: () => ({}) },
      {
        key: "open",
        label: "Waiting",
        filter: (today) => ({ statuses: ["issued", "sent", "viewed"], notExpiredOn: today }),
      },
      {
        key: "expired",
        label: "Expired",
        filter: (today) => ({ expiredOn: today }),
        count: (c) => c.expired ?? 0,
      },
      {
        key: "draft",
        label: "Drafts",
        filter: () => ({ statuses: ["draft"] }),
        count: (c) => c.draft ?? 0,
      },
      {
        key: "accepted",
        label: "Accepted",
        filter: () => ({ statuses: ["accepted", "converted"] }),
      },
      { key: "declined", label: "Declined", filter: () => ({ statuses: ["declined"] }) },
    ],
    empty: {
      title: "No quotes yet",
      body: "Send a quote when a customer wants a price first. When they say yes, turn it into an invoice without typing it again.",
    },
  },
  documents: {
    title: "Other documents",
    description:
      "Credit notes, sales receipts, proformas, delivery notes and the rest. Credit notes and receipts go into your books; the others are paperwork only.",
    kinds: ["credit_note", "sales_receipt", "debit_note", "proforma", "delivery_note"],
    primary: "sales_receipt",
    noun: ["document", "documents"],
    tabs: [
      { key: "all", label: "All", filter: () => ({}) },
      {
        key: "draft",
        label: "Drafts",
        filter: () => ({ statuses: ["draft"] }),
        count: (c) => c.draft ?? 0,
      },
      {
        key: "issued",
        label: "Issued",
        filter: () => ({
          statuses: ["issued", "sent", "viewed", "partly_paid", "paid", "accepted", "converted"],
        }),
      },
      { key: "void", label: "Void", filter: () => ({ statuses: ["void"] }) },
    ],
    empty: {
      title: "Nothing here yet",
      body: "Make a credit note from an invoice to refund or correct it, or record a sale paid on the spot with a sales receipt.",
    },
  },
};

/** One of the three document lists (Invoices, Quotes, Other documents). */
export async function DocumentListPage({
  slug,
  scope,
  searchParams,
}: {
  slug: string;
  scope: ListScope;
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const config = SCOPES[scope];
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const tab = config.tabs.find((t) => t.key === one(searchParams.status)) ?? config.tabs[0];
  if (!tab) throw new Error("A list needs tabs.");
  const q = one(searchParams.q).trim().slice(0, 100);
  const kindParam = one(searchParams.kind);
  const kind = config.kinds.includes(kindParam as InvoiceDocumentKind)
    ? (kindParam as InvoiceDocumentKind)
    : null;
  const paging = readPaging(searchParams, 50);

  const ctx = await getInvoicingContext(slug);
  const { locale, timezone } = ctx.profile;
  const today = nowIn(timezone).date;
  const kinds = kind ? [kind] : config.kinds;
  const { rows, total, counts } = await inOrg(ctx, async (tx) => {
    const [list, counts] = await Promise.all([
      listDocuments(tx, {
        kinds,
        ...tab.filter(today),
        ...(q ? { search: q } : {}),
        limit: paging.perPage,
        offset: paging.offset,
      }),
      documentStatusCounts(tx, kinds, today),
    ]);
    return { ...list, counts };
  });

  const base = `/o/${slug}/invoicing/${scope}`;
  const query = {
    ...(tab.key !== "all" ? { status: tab.key } : {}),
    ...(q ? { q } : {}),
    ...(kind ? { kind } : {}),
  };
  const href = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams(query);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "all") p.delete(k);
      else p.set(k, v);
    }
    return `${base}${p.size ? `?${p}` : ""}`;
  };
  const showBalance = scope === "invoices";
  const nothingAtAll = total === 0 && tab.key === "all" && !q && !kind;

  return (
    <div className="grid gap-6">
      <PageHeader
        title={config.title}
        description={config.description}
        actions={
          <NewDocumentMenu
            slug={slug}
            primary={config.primary}
            {...(scope === "documents" ? { kinds: config.kinds } : {})}
          />
        }
      />

      {nothingAtAll ? (
        <div className="grid justify-items-start gap-3 rounded-2xl border border-dashed p-8 sm:p-10">
          <p className="font-medium text-lg">{config.empty.title}</p>
          <p className="max-w-md text-muted-foreground text-sm leading-relaxed">
            {config.empty.body}
          </p>
        </div>
      ) : (
        <>
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <nav
                aria-label={`${config.title} by status`}
                className="-mx-1 flex max-w-full gap-1 overflow-x-auto px-1"
              >
                {config.tabs.map((t) => {
                  const n = t.count?.(counts) ?? 0;
                  const active = t.key === tab.key;
                  return (
                    <Link
                      key={t.key}
                      href={href({ status: t.key, page: null })}
                      scroll={false}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 font-medium text-sm transition-colors",
                        active
                          ? "bg-primary/10 text-primary"
                          : "text-muted-foreground hover:bg-accent hover:text-foreground",
                      )}
                    >
                      {t.label}
                      {n > 0 ? (
                        <span
                          className={cn(
                            "tabular text-xs",
                            t.key === "overdue" ? "text-destructive" : "opacity-70",
                          )}
                        >
                          {n}
                        </span>
                      ) : null}
                    </Link>
                  );
                })}
              </nav>
              <form className="relative w-full sm:w-72" action={base}>
                {tab.key !== "all" ? <input type="hidden" name="status" value={tab.key} /> : null}
                {kind ? <input type="hidden" name="kind" value={kind} /> : null}
                <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  name="q"
                  defaultValue={q}
                  placeholder="Customer, number or reference"
                  aria-label={`Search ${config.title.toLowerCase()}`}
                  className="ps-9"
                />
              </form>
            </div>
            {config.kinds.length > 1 ? (
              <fieldset className="flex flex-wrap gap-1.5">
                <legend className="sr-only">Kind of document</legend>
                {[null, ...config.kinds].map((k) => (
                  <Link
                    key={k ?? "all"}
                    href={href({ kind: k, page: null })}
                    scroll={false}
                    aria-current={kind === k ? "true" : undefined}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs transition-colors",
                      kind === k
                        ? "border-foreground/30 bg-foreground/5 text-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {k ? INVOICE_DOCUMENT_KIND_INFO[k].plural : "Every kind"}
                  </Link>
                ))}
              </fieldset>
            ) : null}
          </div>

          {rows.length === 0 ? (
            <div className="rounded-2xl border border-dashed p-10 text-center">
              <p className="font-medium">{q ? "Nothing matches that search." : "None here."}</p>
              <p className="mt-1 text-muted-foreground text-sm">
                {q
                  ? "Try a customer's name, a number like INV-0012, or a reference."
                  : "Try another tab."}
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border bg-card">
              <div
                className={cn(
                  "hidden gap-4 border-b px-5 py-2.5 font-medium text-muted-foreground text-xs md:grid",
                  showBalance
                    ? "grid-cols-[7.5rem_minmax(0,1.5fr)_6.5rem_7rem_7rem_minmax(0,1fr)_minmax(0,1fr)]"
                    : "grid-cols-[7.5rem_minmax(0,1.5fr)_6.5rem_7rem_7rem_minmax(0,1fr)]",
                )}
              >
                <span>Number</span>
                <span>Customer</span>
                <span>Date</span>
                <span>{scope === "quotes" ? "Valid until" : "Due"}</span>
                <span>Status</span>
                <span className="text-end">Total</span>
                {showBalance ? <span className="text-end">Balance due</span> : null}
              </div>
              <ul className="divide-y">
                {rows.map((doc, i) => {
                  const info = INVOICE_DOCUMENT_KIND_INFO[doc.kind as InvoiceDocumentKind];
                  const balance = formatDecimal(
                    parseDecimal(doc.total) - parseDecimal(doc.amountPaid),
                  );
                  const late = doc.status !== "draft" ? daysOverdue(doc.dueDate, today) : 0;
                  const open = OPEN.includes(doc.status as DocumentStatus);
                  const dateCol = scope === "quotes" ? doc.expiryDate : doc.dueDate;
                  return (
                    <li
                      key={doc.id}
                      className="fade-in-0 animate-in fill-mode-both"
                      style={{ animationDelay: `${Math.min(i, 12) * 20}ms` }}
                    >
                      <Link
                        href={`/o/${slug}/invoicing/documents/${doc.id}`}
                        className={cn(
                          "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3.5 transition-colors hover:bg-accent/40 sm:px-5",
                          showBalance
                            ? "md:grid-cols-[7.5rem_minmax(0,1.5fr)_6.5rem_7rem_7rem_minmax(0,1fr)_minmax(0,1fr)]"
                            : "md:grid-cols-[7.5rem_minmax(0,1.5fr)_6.5rem_7rem_7rem_minmax(0,1fr)]",
                        )}
                      >
                        <span className="min-w-0 truncate font-medium text-sm">
                          {doc.numberText ?? <span className="text-muted-foreground">Draft</span>}
                          {kinds.length > 1 && scope === "documents" ? (
                            <span className="block font-normal text-muted-foreground text-xs">
                              {info.label}
                            </span>
                          ) : null}
                        </span>
                        <span className="col-span-2 row-start-2 min-w-0 truncate text-sm md:col-span-1 md:row-start-auto">
                          {doc.contactName ?? (
                            <span className="text-muted-foreground">No customer yet</span>
                          )}
                        </span>
                        <span className="tabular hidden text-muted-foreground text-sm md:block">
                          {formatDate(doc.issueDate, locale)}
                        </span>
                        <span
                          className={cn(
                            "tabular hidden text-sm md:block",
                            late > 0 && open ? "text-destructive" : "text-muted-foreground",
                          )}
                        >
                          {dateCol ? formatDate(dateCol, locale) : "—"}
                        </span>
                        <span className="col-span-2 row-start-3 flex items-center gap-2 md:col-span-1 md:row-start-auto">
                          <DocumentStatusBadge doc={doc} today={today} />
                          {late > 0 && open ? (
                            <span className="text-destructive text-xs md:hidden">
                              {late} {late === 1 ? "day" : "days"} late
                            </span>
                          ) : null}
                        </span>
                        <span className="col-start-2 row-start-1 text-end text-sm md:col-start-auto md:row-start-auto">
                          <Amount value={doc.total} currency={doc.currency} locale={locale} />
                        </span>
                        {showBalance ? (
                          <span className="hidden text-end text-sm md:block">
                            {open ? (
                              <Amount
                                value={balance}
                                currency={doc.currency}
                                locale={locale}
                                className="font-medium"
                              />
                            ) : (
                              <span className="text-muted-foreground/60">—</span>
                            )}
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          <Pagination
            page={paging.page}
            perPage={paging.perPage}
            total={total}
            noun={config.noun}
            query={query}
            locale={locale}
            defaultPerPage={50}
          />
        </>
      )}
    </div>
  );
}
