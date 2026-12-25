import { readPaging } from "@bookalyze/core";
import { getDb, platformCompanies } from "@bookalyze/db";
import { Building2, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { cn } from "@/lib/utils";
import { env } from "@/server/env";
import { requireSupportAgent } from "@/server/support";
import {
  ago,
  areaLabel,
  count,
  country,
  frequency,
  holdings,
  PERIODS,
  periodOf,
  plan,
  when,
} from "./labels";

export const metadata: Metadata = { title: "Companies" };

/**
 * Every company, most recently active first, for platform admins: how often it's used, which
 * parts, and how much it holds. Counts and dates only, from our own database (the audit log,
 * screen-visit counts and record counts), never any of a company's books.
 */
export default async function CompaniesPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; q?: string; all?: string; page?: string; per?: string }>;
}) {
  await requireSupportAgent("/admin/companies");
  const params = await searchParams;
  const now = new Date();
  const period = periodOf(params.days);
  const since = new Date(now.getTime() - period.days * 86_400_000);
  const includeAdmins = params.all === "1";
  const q = (params.q ?? "").slice(0, 100);
  const { page, perPage, offset } = readPaging(params);
  const list = await platformCompanies(getDb(), {
    since,
    exclude: includeAdmins ? [] : env().PLATFORM_ADMIN_EMAILS,
    search: q,
    limit: perPage,
    offset,
  });

  const keep = {
    days: period.key === "30" ? undefined : period.key,
    q: q || undefined,
    all: includeAdmins ? "1" : undefined,
  };
  const link = (change: Partial<typeof keep>) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...keep, ...change })) if (v) next.set(k, v);
    const s = next.toString();
    return s ? `/admin/companies?${s}` : "/admin/companies";
  };
  const detail = (id: string) => `/admin/companies/${id}${keep.days ? `?days=${keep.days}` : ""}`;

  return (
    <>
      <PageHeader
        title="Companies"
        description="How each company uses Bookalyze: how often, which parts, and how much it holds. Counts only, never their books."
      />

      <div className="grid gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <nav className="-mx-1 flex gap-1 overflow-x-auto px-1" aria-label="Period">
            {PERIODS.map((p) => {
              const current = p.key === period.key;
              return (
                <Link
                  key={p.key}
                  href={link({ days: p.key === "30" ? undefined : p.key })}
                  aria-current={current ? "page" : undefined}
                  className={cn(
                    "shrink-0 rounded-lg px-3 py-1.5 text-sm",
                    current
                      ? "bg-card font-medium shadow-xs ring-1 ring-border"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Last {p.label}
                </Link>
              );
            })}
          </nav>
          <Link
            href={link({ all: includeAdmins ? undefined : "1" })}
            className="ms-auto text-muted-foreground text-sm hover:text-foreground"
          >
            {includeAdmins ? "Leave out my companies" : "Include my companies"}
          </Link>
        </div>
        <form action="/admin/companies" className="relative max-w-sm">
          {keep.days ? <input type="hidden" name="days" value={keep.days} /> : null}
          {keep.all ? <input type="hidden" name="all" value="1" /> : null}
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            name="q"
            defaultValue={q}
            placeholder="Company, or a member's name or email"
            aria-label="Search companies"
            className="ps-9"
          />
        </form>
      </div>

      {list.rows.length === 0 ? (
        <div className="grid justify-items-center gap-2 rounded-2xl border border-dashed bg-card px-6 py-12 text-center">
          <Building2 className="size-6 text-muted-foreground" />
          <p className="font-medium">{q ? `No company matches “${q}”` : "No companies yet"}</p>
          <p className="max-w-sm text-muted-foreground text-sm">
            {q ? "Try part of the name, or a member's email." : "Try including your companies."}
          </p>
        </div>
      ) : (
        <>
          <ul className="grid gap-3">
            {list.rows.map((r) => {
              const p = plan(r);
              const f = frequency(r.activeDays, period.days);
              const held = holdings(r);
              return (
                <li key={r.organizationId}>
                  <Link
                    href={detail(r.organizationId)}
                    className="grid gap-3 rounded-2xl border bg-card p-4 text-sm shadow-xs transition-colors hover:border-primary/40 sm:p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-base">{r.name}</p>
                        <p className="truncate text-muted-foreground">
                          {r.ownerName || r.ownerEmail || "No owner"}
                          {r.ownerName && r.ownerEmail ? ` · ${r.ownerEmail}` : ""} ·{" "}
                          {country(r.countryCode)} · since {when.format(r.createdAt)}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-1.5">
                        <Badge variant={f.variant}>{f.label}</Badge>
                        <Badge variant={p.variant}>{p.label}</Badge>
                      </div>
                    </div>

                    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                      {[
                        { label: "Last active", value: ago(r.lastActiveAt, now) },
                        {
                          label: "Active days",
                          value: `${count.format(r.activeDays)} of ${period.days}`,
                        },
                        {
                          label: "Changes by people",
                          value: `${count.format(r.changes)}${
                            r.apiChanges ? ` (${count.format(r.apiChanges)} by API/AI)` : ""
                          }`,
                        },
                        { label: "Screens opened", value: count.format(r.visits) },
                        { label: "Automatic changes", value: count.format(r.autoChanges) },
                      ].map((s) => (
                        <div key={s.label} className="grid gap-0.5">
                          <dt className="text-muted-foreground text-xs">{s.label}</dt>
                          <dd className="font-medium tabular-nums">{s.value}</dd>
                        </div>
                      ))}
                    </dl>

                    {r.areas.length ? (
                      <div className="flex flex-wrap gap-1.5">
                        {r.areas.map((a) => (
                          <span
                            key={a}
                            className="rounded-md bg-muted px-2 py-0.5 text-muted-foreground text-xs"
                          >
                            {areaLabel(a)}
                          </span>
                        ))}
                      </div>
                    ) : null}

                    <p className="text-muted-foreground">
                      {held.length ? held.join(" · ") : "Nothing added yet"}
                      {r.members > 1 ? ` · ${count.format(r.members)} people` : ""}
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
          <Pagination
            page={page}
            perPage={perPage}
            total={list.total}
            noun={["company", "companies"]}
            locale="en-CA"
            query={keep}
          />
        </>
      )}
    </>
  );
}
