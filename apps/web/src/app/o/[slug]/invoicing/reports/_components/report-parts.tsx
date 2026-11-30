import {
  AGING_BUCKET_LABELS,
  AGING_BUCKETS,
  type AgingAmounts,
  type AgingBucket,
  parseDecimal,
} from "@bookalyze/core";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Amount } from "@/components/accounting/amount";
import { PageHeader } from "@/components/shell/page-header";
import { cn } from "@/lib/utils";

/** The top of every Invoicing report: back to the list, the company and period, the title. */
export function InvoicingReportHeader({
  slug,
  title,
  company,
  period,
  description,
}: {
  slug: string;
  title: string;
  company: string;
  period: string;
  description: string;
}) {
  return (
    <div className="grid gap-4">
      <Link
        href={`/o/${slug}/invoicing/reports`}
        className="inline-flex w-fit items-center gap-1.5 text-muted-foreground text-sm transition-colors hover:text-foreground print:hidden"
      >
        <ArrowLeft className="size-4 rtl:rotate-180" />
        All reports
      </Link>
      <PageHeader eyebrow={`${company} · ${period}`} title={title} description={description} />
    </div>
  );
}

/** Key figures in a row: a line above and below, no boxes. */
export function FigureStrip({
  figures,
  currency,
  locale,
}: {
  figures: { label: string; value: string; note?: string; tone?: string; money?: boolean }[];
  currency: string;
  locale: string;
}) {
  return (
    <dl
      className={cn(
        "grid grid-cols-2 gap-x-6 gap-y-5 border-y py-5 print:grid-cols-4",
        figures.length >= 4 ? "lg:grid-cols-4" : "sm:grid-cols-3",
      )}
    >
      {figures.map((f, i) => (
        <div
          key={f.label}
          className="fade-in-0 slide-in-from-bottom-1 grid animate-in content-start gap-1 fill-mode-both"
          style={{ animationDelay: `${i * 50}ms` }}
        >
          <dt className="text-muted-foreground text-sm">{f.label}</dt>
          <dd className={cn("font-semibold text-xl tracking-tight sm:text-2xl", f.tone)}>
            {f.money === false ? (
              <span className="tabular">{f.value}</span>
            ) : (
              <Amount value={f.value} currency={currency} locale={locale} />
            )}
          </dd>
          {f.note ? <dd className="text-muted-foreground text-xs">{f.note}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

/** Colour of each aging bucket: calm while current, warmer the later it gets. */
export const BUCKET_TONE: Record<AgingBucket, string> = {
  current: "bg-primary/40",
  days_1_30: "bg-warning/55",
  days_31_60: "bg-warning",
  days_61_90: "bg-destructive/70",
  days_over_90: "bg-destructive",
};

function positive(value: string): bigint {
  const u = parseDecimal(value);
  return u > 0n ? u : 0n;
}

/**
 * One bar split by how late the money is, with a legend that doubles as the figures. Unused
 * credit (a negative bucket) isn't drawn; its amount still shows in the legend.
 */
export function AgingBar({
  amounts,
  currency,
  locale,
  compact = false,
}: {
  amounts: AgingAmounts;
  currency: string;
  locale: string;
  /** A thin bar and a tighter legend (the customer page). */
  compact?: boolean;
}) {
  const units = AGING_BUCKETS.map((b) => positive(amounts[b]));
  const sum = units.reduce((s, u) => s + u, 0n);
  const label = AGING_BUCKETS.map((b) => `${AGING_BUCKET_LABELS[b]} ${amounts[b]}`).join(", ");
  return (
    <div className="grid gap-3">
      <div
        role="img"
        aria-label={`Owed by how late it is: ${label}`}
        className={cn("flex w-full overflow-hidden rounded-full bg-muted", compact ? "h-2" : "h-3")}
      >
        {sum > 0n
          ? AGING_BUCKETS.map((b, i) => {
              const share = Number(((units[i] ?? 0n) * 10_000n) / sum) / 100;
              if (share <= 0) return null;
              return (
                <span
                  key={b}
                  className={cn(
                    "fade-in-0 h-full animate-in border-card border-e-2 duration-500 last:border-e-0",
                    BUCKET_TONE[b],
                  )}
                  style={{ width: `${share}%` }}
                  title={AGING_BUCKET_LABELS[b]}
                />
              );
            })
          : null}
      </div>
      <ul
        className={cn(
          "grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-5",
          compact ? "text-xs" : "text-sm",
        )}
      >
        {AGING_BUCKETS.map((b) => (
          <li key={b} className="grid min-w-0 gap-0.5">
            <span className="inline-flex items-center gap-1.5 text-muted-foreground text-xs">
              <span className={cn("size-2 shrink-0 rounded-full", BUCKET_TONE[b])} />
              {AGING_BUCKET_LABELS[b]}
            </span>
            <Amount
              value={amounts[b]}
              currency={currency}
              locale={locale}
              muteZero
              className={cn("font-medium", !compact && "text-base")}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A quiet bar showing a row's share of the biggest row. */
export function ShareBar({ share, className }: { share: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("block h-1.5 w-full overflow-hidden rounded-full bg-muted", className)}
    >
      <span
        className="block h-full rounded-full bg-primary/60 transition-[width] duration-500"
        style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }}
      />
    </span>
  );
}

/** An empty report: what it will show and why there's nothing yet. */
export function EmptyReport({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed px-5 py-10 text-center">
      <p className="font-medium">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-muted-foreground text-sm">{children}</p>
    </div>
  );
}

/** The note under a report: what's counted, in plain words. */
export function ReportNotes({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5 text-muted-foreground text-xs leading-relaxed">{children}</div>
  );
}
