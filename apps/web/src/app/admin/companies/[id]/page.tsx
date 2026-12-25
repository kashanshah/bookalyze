import { getDb, platformCompanies, platformCompanyUsage } from "@bookalyze/db";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { requireSupportAgent } from "@/server/support";
import {
  ago,
  areaLabel,
  changeLabel,
  count,
  country,
  frequency,
  holdings,
  PERIODS,
  periodOf,
  plan,
  when,
} from "../labels";

export const metadata: Metadata = { title: "Company" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const dayLabel = new Intl.DateTimeFormat("en-CA", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

/** A titled list of label / number / when rows, or a line saying there's nothing. */
function UsageList({
  title,
  hint,
  empty,
  rows,
  now,
}: {
  title: string;
  hint: string;
  empty: string;
  rows: { key: string; label: string; sub?: string; n: number; lastAt: Date | null }[];
  now: Date;
}) {
  const top = Math.max(1, ...rows.map((r) => r.n));
  return (
    <section className="grid content-start gap-3 rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
      <div>
        <h2 className="font-semibold">{title}</h2>
        <p className="text-muted-foreground text-sm">{hint}</p>
      </div>
      {rows.length ? (
        <ul className="grid gap-2.5 text-sm">
          {rows.map((r) => (
            <li key={r.key} className="grid gap-1">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate">
                  {r.label}
                  {r.sub ? <span className="text-muted-foreground"> · {r.sub}</span> : null}
                </span>
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {count.format(r.n)}
                  {r.lastAt ? ` · ${ago(r.lastAt, now)}` : ""}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-muted">
                <div
                  className="h-1.5 rounded-full bg-primary/70"
                  style={{ width: `${Math.max(3, (r.n * 100) / top)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm">{empty}</p>
      )}
    </section>
  );
}

/**
 * One company's use of Bookalyze for platform admins: activity day by day, the screens its
 * people open, what they change (and how much through the API or an AI agent), and who is
 * active. Counts and dates only, never any of its books.
 */
export default async function CompanyUsagePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ days?: string }>;
}) {
  const { id } = await params;
  await requireSupportAgent(`/admin/companies/${id}`);
  if (!UUID.test(id)) notFound();
  const period = periodOf((await searchParams).days);
  const now = new Date();
  const since = new Date(now.getTime() - period.days * 86_400_000);
  const [{ rows }, usage] = await Promise.all([
    platformCompanies(getDb(), {
      since,
      exclude: [],
      organizationId: id,
      limit: 1,
      offset: 0,
    }),
    platformCompanyUsage(getDb(), id, since),
  ]);
  const company = rows[0];
  if (!company) notFound();

  const p = plan(company);
  const f = frequency(company.activeDays, period.days);
  const held = holdings(company);

  // One bar a day for the whole period, oldest first.
  const byDay = new Map(usage.days.map((d) => [d.day, d.count]));
  const days = Array.from({ length: period.days }, (_, i) => {
    const at = new Date(now.getTime() - (period.days - 1 - i) * 86_400_000);
    const day = at.toISOString().slice(0, 10);
    return { day, at, n: byDay.get(day) ?? 0 };
  });
  const busiest = Math.max(1, ...days.map((d) => d.n));

  return (
    <>
      <Link
        href={`/admin/companies${period.key === "30" ? "" : `?days=${period.key}`}`}
        className="flex w-fit items-center gap-1.5 text-muted-foreground text-sm hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Companies
      </Link>
      <PageHeader
        title={company.name}
        description={`${company.ownerName || company.ownerEmail || "No owner"}${
          company.ownerName && company.ownerEmail ? ` · ${company.ownerEmail}` : ""
        } · ${country(company.countryCode)} · since ${when.format(company.createdAt)}`}
        actions={
          <div className="flex flex-wrap gap-1.5">
            <Badge variant={f.variant}>{f.label}</Badge>
            <Badge variant={p.variant}>{p.label}</Badge>
          </div>
        }
      />

      <nav className="-mx-1 flex gap-1 overflow-x-auto px-1" aria-label="Period">
        {PERIODS.map((x) => {
          const current = x.key === period.key;
          return (
            <Link
              key={x.key}
              href={`/admin/companies/${id}${x.key === "30" ? "" : `?days=${x.key}`}`}
              aria-current={current ? "page" : undefined}
              className={cn(
                "shrink-0 rounded-lg px-3 py-1.5 text-sm",
                current
                  ? "bg-card font-medium shadow-xs ring-1 ring-border"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Last {x.label}
            </Link>
          );
        })}
      </nav>

      <section className="grid gap-4 rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-5">
          {[
            { label: "Last active", value: ago(company.lastActiveAt, now) },
            {
              label: "Active days",
              value: `${count.format(company.activeDays)} of ${period.days}`,
            },
            { label: "Changes by people", value: count.format(company.changes) },
            { label: "Screens opened", value: count.format(company.visits) },
            { label: "Automatic changes", value: count.format(company.autoChanges) },
          ].map((s) => (
            <div key={s.label} className="grid gap-0.5">
              <dt className="text-muted-foreground text-xs sm:text-sm">{s.label}</dt>
              <dd className="font-semibold text-xl tabular-nums">{s.value}</dd>
            </div>
          ))}
        </dl>
        <div className="grid gap-1.5">
          <p className="text-muted-foreground text-xs">
            Activity each day (UTC): screens opened plus changes by people
          </p>
          <div className="flex h-16 items-end gap-px" role="img" aria-label="Activity by day">
            {days.map((d) => (
              <div
                key={d.day}
                title={`${dayLabel.format(d.at)}: ${count.format(d.n)}`}
                className={cn("min-w-0 flex-1 rounded-t-sm", d.n ? "bg-primary/70" : "bg-muted")}
                style={{ height: d.n ? `${Math.max(8, (d.n * 100) / busiest)}%` : "4px" }}
              />
            ))}
          </div>
        </div>
        <div className="grid gap-1 text-muted-foreground text-sm">
          <p>
            <span className="text-foreground">Holds: </span>
            {held.length ? held.join(" · ") : "nothing yet"}
          </p>
          <p>
            <span className="text-foreground">Modules on: </span>
            {company.modules?.replaceAll("_", " ") || "none"}
          </p>
          {company.planItems ? (
            <p>
              <span className="text-foreground">Pays for: </span>
              {company.planItems.replaceAll("_", " ")}
            </p>
          ) : null}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <UsageList
          title="Screens they open"
          hint="Visits to each part of the app, counted once per area per browser tab."
          empty="No screen visits counted in this period."
          now={now}
          rows={usage.areas.map((a) => ({
            key: a.area,
            label: areaLabel(a.area),
            n: a.visits,
            lastAt: a.lastAt,
          }))}
        />
        <UsageList
          title="What they change"
          hint="Changes people saved in the app, by kind, from the audit log."
          empty="No changes in this period."
          now={now}
          rows={usage.changes.map((c) => ({
            key: c.kind,
            label: changeLabel(c.kind),
            n: c.count,
            lastAt: c.lastAt,
          }))}
        />
        <UsageList
          title="Through the API or an AI agent"
          hint="Changes made with an API key (the public API or MCP)."
          empty="Nothing through the API or an AI agent in this period."
          now={now}
          rows={usage.apiChanges.map((c) => ({
            key: c.kind,
            label: changeLabel(c.kind),
            n: c.count,
            lastAt: c.lastAt,
          }))}
        />
        <UsageList
          title="People"
          hint="Each member's screens opened plus changes in this period, and when last active."
          empty="No members."
          now={now}
          rows={usage.people.map((u, i) => ({
            key: `${u.detail}-${i}`,
            label: u.name || "No name",
            sub: u.detail,
            n: u.count,
            lastAt: u.lastAt,
          }))}
        />
        <UsageList
          title="Done automatically"
          hint="Changes Bookalyze made on its own, like the daily marketplace and bank syncs. Not counted as activity."
          empty="No automatic changes in this period."
          now={now}
          rows={usage.autoChanges.map((c) => ({
            key: c.kind,
            label: changeLabel(c.kind),
            n: c.count,
            lastAt: c.lastAt,
          }))}
        />
      </div>
    </>
  );
}
