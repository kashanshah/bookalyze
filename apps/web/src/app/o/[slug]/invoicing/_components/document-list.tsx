import {
  type DocumentStatus,
  daysOverdue,
  formatDecimal,
  INVOICE_DOCUMENT_KIND_INFO,
  type InvoiceDocumentKind,
  isMarketplaceSource,
  mayChange,
  parseDecimal,
  readPaging,
} from "@bookalyze/core";
import {
  documentShareTokens,
  documentStatusCounts,
  invoicingAccountOptions,
  listDocuments,
} from "@bookalyze/db";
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
import { hostedUrl } from "@/server/invoicing-send";
import { ArchiveAllVoidButton } from "./archive-all-void";
import { documentListQuery, type ListScope, OPEN } from "./document-list-scopes";
import { DocumentRowActions } from "./document-row-actions";
import { ListExportMenu } from "./list-export-menu";
import { NewDocumentMenu } from "./new-document-menu";
import { DocumentStatusBadge } from "./status-badge";
import { trimAmount } from "./trim-amount";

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
  const paging = readPaging(searchParams, 50);

  const ctx = await getInvoicingContext(slug);
  const { locale, timezone } = ctx.profile;
  const today = nowIn(timezone).date;
  const { config, tab, q, kind, kinds, filter, query } = documentListQuery(
    scope,
    searchParams,
    today,
  );
  const { rows, total, counts, tokens, accounts } = await inOrg(ctx, async (tx) => {
    const [list, counts, accounts] = await Promise.all([
      listDocuments(tx, {
        ...filter,
        limit: paging.perPage,
        offset: paging.offset,
      }),
      documentStatusCounts(tx, kinds, today),
      invoicingAccountOptions(tx),
    ]);
    // For each row's "Copy the customer's link".
    const tokens = await documentShareTokens(
      tx,
      list.rows.map((r) => r.id),
    );
    return { ...list, counts, tokens, accounts };
  });
  // Read-only Invoicing (a lapsed plan) refuses writes, so the row menus offer none.
  const canManage = mayChange(ctx.billing, "invoicing");

  const base = `/o/${slug}/invoicing/${scope}`;
  const href = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams(query);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "all") p.delete(k);
      else p.set(k, v);
    }
    return `${base}${p.size ? `?${p}` : ""}`;
  };
  const showBalance = scope === "invoices";
  const nothingAtAll = total === 0 && tab.key === "all" && !q && !kind && !counts.archived;

  return (
    <div className="grid gap-6">
      <PageHeader
        title={config.title}
        description={config.description}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {nothingAtAll ? null : (
              <ListExportMenu slug={slug} scope={scope} query={query} total={total} />
            )}
            <NewDocumentMenu
              slug={slug}
              primary={config.primary}
              {...(scope === "documents" ? { kinds: config.kinds } : {})}
            />
          </div>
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
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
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

          {tab.key === "void" && canManage && (counts.void ?? 0) > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/40 px-4 py-3">
              <p className="text-muted-foreground text-sm">
                Void {config.noun[1]} stay on file. Archive them to take them out of your lists;
                they keep their numbers and stay in your books.
              </p>
              <ArchiveAllVoidButton slug={slug} scope={scope} count={counts.void ?? 0} />
            </div>
          ) : null}
          {tab.key === "archived" && rows.length > 0 ? (
            <p className="text-muted-foreground text-sm">
              Void {config.noun[1]} you put away. Nothing about them changed; bring one back from
              its menu.
            </p>
          ) : null}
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
                  "hidden gap-3 border-b py-2.5 ps-5 pe-14 font-medium text-muted-foreground text-xs md:grid",
                  showBalance
                    ? "grid-cols-[6.5rem_minmax(0,1.5fr)_6.5rem_6.5rem_minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[6.5rem_minmax(0,1.5fr)_6.5rem_6.5rem_6.5rem_minmax(0,1fr)_minmax(0,1fr)]"
                    : "grid-cols-[6.5rem_minmax(0,1.5fr)_6.5rem_6.5rem_minmax(0,1fr)] xl:grid-cols-[6.5rem_minmax(0,1.5fr)_6.5rem_6.5rem_6.5rem_minmax(0,1fr)]",
                )}
              >
                <span>Number</span>
                <span>Customer</span>
                {/* The issue date needs the room of a wide screen; the due date matters more. */}
                <span className="hidden xl:block">Date</span>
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
                      className="fade-in-0 flex animate-in items-center fill-mode-both transition-colors hover:bg-accent/40"
                      style={{ animationDelay: `${Math.min(i, 12) * 20}ms` }}
                    >
                      <Link
                        href={`/o/${slug}/invoicing/documents/${doc.id}`}
                        className={cn(
                          "grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-3.5 ps-4 pe-2 outline-none focus-visible:bg-accent/40 sm:ps-5 md:gap-x-3",
                          showBalance
                            ? "md:grid-cols-[6.5rem_minmax(0,1.5fr)_6.5rem_6.5rem_minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[6.5rem_minmax(0,1.5fr)_6.5rem_6.5rem_6.5rem_minmax(0,1fr)_minmax(0,1fr)]"
                            : "md:grid-cols-[6.5rem_minmax(0,1.5fr)_6.5rem_6.5rem_minmax(0,1fr)] xl:grid-cols-[6.5rem_minmax(0,1.5fr)_6.5rem_6.5rem_6.5rem_minmax(0,1fr)]",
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
                        <span className="tabular hidden text-muted-foreground text-sm xl:block">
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
                      {/* Beside the link, not in it, so opening the menu never opens the document. */}
                      <div className="shrink-0 pe-2 sm:pe-3">
                        <DocumentRowActions
                          slug={slug}
                          id={doc.id}
                          kind={doc.kind as InvoiceDocumentKind}
                          status={doc.status as DocumentStatus}
                          numberText={doc.numberText}
                          currency={doc.currency}
                          baseCurrency={ctx.profile.baseCurrency}
                          balance={trimAmount(balance)}
                          today={today}
                          hasSent={Boolean(doc.sentAt)}
                          overdue={late > 0 && open && info.payable}
                          hostedUrl={
                            tokens.has(doc.id) ? hostedUrl(tokens.get(doc.id) ?? "") : null
                          }
                          moneyAccounts={accounts.money}
                          marketplace={isMarketplaceSource(doc.source)}
                          archived={Boolean(doc.archivedAt)}
                          canManage={canManage}
                        />
                      </div>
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
