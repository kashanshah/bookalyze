import {
  addDaysIso,
  formatMoney,
  SKU_FLAG_LABELS,
  SKU_VERDICT_LABELS,
  SKU_VERDICTS,
  type SkuFlag,
  type SkuVerdict,
} from "@bookalyze/core";
import { ChartNoAxesCombined, PackageSearch } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { nowIn } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { fiscalConfigOf, isOrgAdmin } from "@/server/org";
import { type ActRow, getAnalyticsContext, productsToActOn } from "@/server/sku-analytics";
import { rangePresets, resolveRange } from "../accounting/reports/periods";
import { RangeControls } from "../accounting/reports/report-controls";
import { ThresholdsDialog } from "./thresholds-dialog";

export const metadata: Metadata = { title: "Products to act on" };

const VERDICT_STYLE: Record<
  SkuVerdict,
  { variant: "destructive" | "warning" | "success" | "outline"; tone: string }
> = {
  discontinue: { variant: "destructive", tone: "bg-destructive/10 text-destructive" },
  watch: { variant: "warning", tone: "bg-warning/10" },
  continue: { variant: "success", tone: "bg-success/10" },
  too_early: { variant: "outline", tone: "bg-muted" },
};

/**
 * Analytics → Products to act on (PLAN.md §3.7): each product's warning signs over the period,
 * and whether to keep it (Continue), fix something (Watch) or stop reordering it (Discontinue).
 */
export default async function AnalyticsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ from?: string; to?: string; verdict?: string }>;
}) {
  const { slug } = await params;
  const ctx = await getAnalyticsContext(slug);
  const sp = await searchParams;
  const { locale, timezone } = ctx.profile;
  const today = nowIn(timezone).date;
  const last90 = { key: "last-90", label: "Last 90 days", from: addDaysIso(today, -89), to: today };
  const presets = [last90, ...rangePresets(today, fiscalConfigOf(ctx.profile))];
  const { from, to } = resolveRange(
    { from: sp.from ?? last90.from, to: sp.to ?? last90.to },
    today,
    fiscalConfigOf(ctx.profile),
  );
  const verdict = SKU_VERDICTS.find((v) => v === sp.verdict) ?? null;
  const result = await productsToActOn(ctx, { from, to });
  const { thresholds, counts } = result;
  const shown = verdict ? result.rows.filter((r) => r.assessment.verdict === verdict) : result.rows;

  const base = `/o/${slug}`;
  const query = (extra: Record<string, string | null>) => {
    const q = new URLSearchParams({ from, to });
    for (const [k, v] of Object.entries(extra)) if (v) q.set(k, v);
    return `?${q}`;
  };
  const n = new Intl.NumberFormat(locale);
  const pct = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  const money = (v: string | null, currency: string | null) =>
    v === null || currency === null ? "—" : formatMoney(v, currency, locale);

  const reason = (row: ActRow, flag: SkuFlag): string => {
    const a = row.assessment;
    switch (flag) {
      case "losing":
        return `Loses ${money(row.profitAfterAds?.replace(/^-/, "") ?? null, row.currency)} in the period, and would lose money even without ads.`;
      case "ads_losing":
        return `Its ad spend of ${money(row.adSpend, row.currency)} is more than it makes before ads.`;
      case "low_margin":
        return `Keeps ${a.margin === null ? "—" : pct.format(a.margin)} of its sales after ads, below your ${thresholds.minMarginPct}%.`;
      case "low_roi":
        return `Earns ${a.roi === null ? "—" : pct.format(a.roi)} on what it cost you, below your ${thresholds.minRoiPct}%.`;
      case "not_selling":
        return `${n.format(row.inStock ?? 0)} in stock and none sold in the period.`;
      case "slow_mover":
        return `${n.format(a.daysOfStock ?? 0)} days of stock at its pace, more than your ${thresholds.maxDaysOfStock}.`;
      case "aged_stock":
        return `Its oldest stock arrived ${n.format(a.stockAgeDays ?? 0)} days ago, longer than your ${thresholds.maxStockAgeDays}.`;
    }
  };

  return (
    <div className="grid gap-6">
      <PageHeader
        eyebrow="Analytics"
        title="Products to act on"
        description="Which products to keep, which to fix and which to stop reordering, from their profit after fees, cost and ads, and how their stock is moving."
        actions={isOrgAdmin(ctx) ? <ThresholdsDialog slug={slug} thresholds={thresholds} /> : null}
      />

      <RangeControls from={from} to={to} presets={presets} />

      {result.rows.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed p-10 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <PackageSearch className="size-6" />
          </span>
          <p className="font-medium">Nothing to judge yet</p>
          <p className="max-w-sm text-muted-foreground text-sm">
            Products show here once they sell in the period or have stock. Link your marketplace
            SKUs to products and set their cost, so their profit can be worked out.
          </p>
          <Button asChild variant="outline">
            <Link href={`${base}/inventory/products`}>Go to Products</Link>
          </Button>
        </div>
      ) : (
        <>
          <nav aria-label="Filter by suggestion" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {SKU_VERDICTS.map((v, i) => {
              const active = verdict === v;
              return (
                <Link
                  key={v}
                  href={`${base}/analytics${query({ verdict: active ? null : v })}`}
                  aria-current={active ? "true" : undefined}
                  className={cn(
                    "fade-in-0 slide-in-from-bottom-1 animate-in rounded-2xl border bg-card fill-mode-both p-4 shadow-xs transition-colors hover:border-primary/30",
                    active && "border-primary ring-1 ring-primary",
                  )}
                  style={{ animationDelay: `${i * 40}ms` }}
                >
                  <p className="text-muted-foreground text-xs">{SKU_VERDICT_LABELS[v].label}</p>
                  <p className="mt-1 font-semibold text-2xl tabular-nums">{n.format(counts[v])}</p>
                  <p className="mt-1 line-clamp-2 text-muted-foreground text-xs">
                    {SKU_VERDICT_LABELS[v].hint}
                  </p>
                </Link>
              );
            })}
          </nav>

          {shown.length === 0 ? (
            <p className="rounded-xl bg-muted px-4 py-3 text-muted-foreground text-sm">
              No products with this suggestion in the period.
            </p>
          ) : (
            <section
              aria-label="Products"
              className="overflow-hidden rounded-2xl border bg-card shadow-xs"
            >
              <ul className="divide-y">
                {shown.map((row, i) => {
                  const a = row.assessment;
                  return (
                    <li
                      key={row.key}
                      aria-label={row.name}
                      className="fade-in-0 grid animate-in gap-3 fill-mode-both px-5 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start"
                      style={{ animationDelay: `${Math.min(i, 12) * 25}ms` }}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate font-medium">{row.name}</span>
                          <Badge variant={VERDICT_STYLE[a.verdict].variant}>
                            {SKU_VERDICT_LABELS[a.verdict].label}
                          </Badge>
                        </div>
                        <p className="mt-0.5 text-muted-foreground text-xs">
                          {row.channel
                            ? `${row.channel.name} · ${row.sku}`
                            : "Not sold anywhere in the period"}
                          {row.productNames.length > 1
                            ? ` · a set of ${row.productNames.join(", ")}`
                            : ""}
                        </p>
                        {a.flags.length ? (
                          <ul className="mt-3 grid gap-1.5">
                            {a.flags.map((f) => (
                              <li key={f} className="flex flex-wrap items-baseline gap-x-2 text-sm">
                                <span
                                  className={cn(
                                    "rounded-md px-1.5 py-0.5 font-medium text-xs",
                                    VERDICT_STYLE[a.verdict].tone,
                                  )}
                                  title={SKU_FLAG_LABELS[f].hint}
                                >
                                  {SKU_FLAG_LABELS[f].label}
                                </span>
                                <span className="text-muted-foreground">{reason(row, f)}</span>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                        <dl className="mt-3 grid grid-cols-3 gap-x-4 gap-y-2 text-sm sm:grid-cols-6">
                          <Stat label="Sold" value={row.channel ? n.format(row.units) : "—"} />
                          <Stat
                            label="Sales"
                            value={row.channel ? money(row.sales, row.currency) : "—"}
                          />
                          <Stat
                            label="Profit after ads"
                            value={money(row.profitAfterAds, row.currency)}
                            tone={row.profitAfterAds?.startsWith("-")}
                          />
                          <Stat
                            label="Margin"
                            value={a.margin === null ? "—" : pct.format(a.margin)}
                            tone={a.flags.includes("low_margin")}
                          />
                          <Stat
                            label="In stock"
                            value={row.inStock === null ? "—" : n.format(row.inStock)}
                          />
                          <Stat
                            label="Stock lasts"
                            value={
                              a.daysOfStock === null
                                ? row.inStock
                                  ? "Not selling"
                                  : "—"
                                : `${n.format(a.daysOfStock)} days`
                            }
                            tone={a.flags.includes("slow_mover") || a.flags.includes("not_selling")}
                          />
                        </dl>
                      </div>
                      <div className="flex items-center gap-1 sm:justify-end">
                        {row.sku ? (
                          <Button asChild size="sm" variant="ghost">
                            <Link
                              href={`${base}/commerce/profit/products/pnl/${encodeURIComponent(row.sku)}${query({})}`}
                            >
                              <ChartNoAxesCombined />
                              Profit details
                            </Link>
                          </Button>
                        ) : (
                          <Button asChild size="sm" variant="ghost">
                            <Link href={`${base}/inventory/lots`}>Stock lots</Link>
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <p className="text-muted-foreground text-xs leading-relaxed">
            <strong className="font-medium text-foreground">How it's worked out.</strong> Profit is
            the same as Profit by product: sales, less the marketplace's fees, the product's cost
            and its ads. Its profit is judged once it sells {n.format(thresholds.minUnits)} units in
            the period and its cost is set. Stock is what's in your stock lots, and its pace is the
            reorder planner's. <strong className="font-medium text-foreground">Discontinue</strong>{" "}
            means it loses money even before ads, its stock isn't moving and is old, or ads make it
            lose money while its stock sits. Anything else flagged is{" "}
            <strong className="font-medium text-foreground">Watch</strong>.
          </p>
        </>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: boolean | undefined;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className={cn("truncate tabular-nums", tone && "text-destructive")}>{value}</dd>
    </div>
  );
}
