import { parseDecimal, readPaging } from "@bookalyze/core";
import { customerBalances, customerParties } from "@bookalyze/db";
import { Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Amount } from "@/components/accounting/amount";
import { PageHeader } from "@/components/shell/page-header";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { formatDate, nowIn } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { inOrg } from "@/server/accounting";
import { getInvoicingContext } from "@/server/invoicing";

export const metadata: Metadata = { title: "Customers" };

/**
 * The people and companies you bill, with what each owes. They're the same contacts as in
 * Accounting, so a customer added here is there too.
 */
export default async function CustomersPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q)?.trim().slice(0, 100) ?? "";
  const owing = sp.show === "owing";
  const paging = readPaging(sp, 50);
  const ctx = await getInvoicingContext(slug);
  const { locale, timezone, baseCurrency } = ctx.profile;
  const today = nowIn(timezone).date;
  const { parties, balances } = await inOrg(ctx, async (tx) => ({
    parties: await customerParties(tx),
    balances: await customerBalances(tx, today),
  }));
  const needle = q.toLowerCase();
  const rows = parties
    .filter((p) => p.type !== "vendor" || balances.has(p.id))
    .filter(
      (p) =>
        !needle ||
        p.name.toLowerCase().includes(needle) ||
        (p.email ?? "").toLowerCase().includes(needle),
    )
    .map((p) => ({ ...p, balance: balances.get(p.id) ?? null }))
    .filter((p) => !owing || (p.balance && p.balance.open > 0))
    .sort((a, b) => {
      if (owing) {
        const d = parseDecimal(b.balance?.balance ?? "0") - parseDecimal(a.balance?.balance ?? "0");
        if (d !== 0n) return d > 0n ? 1 : -1;
      }
      return a.name.localeCompare(b.name);
    });
  const page = rows.slice(paging.offset, paging.offset + paging.perPage);
  const base = `/o/${slug}/invoicing/customers`;
  const query = { ...(q ? { q } : {}), ...(owing ? { show: "owing" } : {}) };

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Customers"
        description="Who you bill and what each owes you. These are the same contacts as in Accounting; add new ones as you write an invoice."
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Which customers" className="flex gap-1">
          {[
            {
              key: "all",
              label: "Everyone",
              href: `${base}${q ? `?q=${encodeURIComponent(q)}` : ""}`,
            },
            {
              key: "owing",
              label: "Owe you money",
              href: `${base}?show=owing${q ? `&q=${encodeURIComponent(q)}` : ""}`,
            },
          ].map((t) => (
            <Link
              key={t.key}
              href={t.href}
              aria-current={(t.key === "owing") === owing ? "page" : undefined}
              className={cn(
                "rounded-lg px-3 py-2 font-medium text-sm transition-colors",
                (t.key === "owing") === owing
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        <form className="relative w-full sm:w-72" action={base}>
          {owing ? <input type="hidden" name="show" value="owing" /> : null}
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            name="q"
            defaultValue={q}
            placeholder="Name or email"
            aria-label="Search customers"
            className="ps-9"
          />
        </form>
      </div>

      {page.length === 0 ? (
        <div className="rounded-2xl border border-dashed p-10 text-center">
          <p className="font-medium">
            {q
              ? "Nobody matches that search."
              : owing
                ? "Nobody owes you anything."
                : "No customers yet"}
          </p>
          <p className="mt-1 text-muted-foreground text-sm">
            {q || owing
              ? "Try another name or tab."
              : "Add a customer as you write your first invoice: type their name and choose Add."}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card">
          <div className="hidden grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_7rem_minmax(0,1fr)] gap-4 border-b px-5 py-2.5 font-medium text-muted-foreground text-xs md:grid">
            <span>Customer</span>
            <span>Email</span>
            <span>Last billed</span>
            <span className="text-end">Owes you</span>
          </div>
          <ul className="divide-y">
            {page.map((c) => (
              <li key={c.id}>
                <Link
                  href={`${base}/${c.id}`}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 px-4 py-3.5 transition-colors hover:bg-accent/40 sm:px-5 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_7rem_minmax(0,1fr)]"
                >
                  <span className="min-w-0 truncate font-medium text-sm">{c.name}</span>
                  <span className="col-span-2 row-start-2 min-w-0 truncate text-muted-foreground text-xs md:col-span-1 md:row-start-auto md:text-sm">
                    {c.email ?? "—"}
                  </span>
                  <span className="tabular hidden text-muted-foreground text-sm md:block">
                    {c.balance?.lastIssued ? formatDate(c.balance.lastIssued, locale) : "—"}
                  </span>
                  <span className="col-start-2 row-start-1 text-end text-sm md:col-start-auto md:row-start-auto">
                    {c.balance && c.balance.open > 0 ? (
                      <>
                        <Amount
                          value={c.balance.balance}
                          currency={baseCurrency}
                          locale={locale}
                          className={cn("font-medium", c.balance.overdue > 0 && "text-destructive")}
                        />
                        {c.balance.overdue > 0 ? (
                          <span className="block text-destructive text-xs">
                            {c.balance.overdue} overdue
                          </span>
                        ) : null}
                      </>
                    ) : (
                      <span className="text-muted-foreground/60">—</span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Pagination
        page={paging.page}
        perPage={paging.perPage}
        total={rows.length}
        noun={["customer", "customers"]}
        query={query}
        locale={locale}
        defaultPerPage={50}
      />
    </div>
  );
}
