import { INVOICING_PRO_POINTS, type InvoicingProFeature } from "@bookalyze/core";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Where every Invoicing Pro prompt leads: the billing page with Invoicing Pro chosen. */
export const proUpgradeHref = (slug: string) => `/o/${slug}/settings/billing?upgrade=invoicing_pro`;

/** The price every prompt names (the `invoicing_pro` package, monthly). */
export const PRO_PRICE = "$9/month";

/**
 * The prompt shown wherever a free company meets an Invoicing Pro feature: what it gets, a small
 * preview of the feature itself (`preview`), and one clear way to upgrade. `compact` is a single
 * line for tight places (a dialog, a list's footer).
 */
export function ProUpgrade({
  slug,
  feature,
  title,
  body,
  preview,
  compact = false,
  className,
}: {
  slug: string;
  feature: InvoicingProFeature;
  title?: string;
  body?: string;
  /** A small, non-interactive picture of the feature, drawn with real-looking content. */
  preview?: ReactNode;
  compact?: boolean;
  className?: string;
}) {
  const point = INVOICING_PRO_POINTS.find((p) => p.feature === feature);
  const heading = title ?? point?.title ?? "Invoicing Pro";
  const text = body ?? point?.body ?? "";
  if (compact) {
    return (
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/40 px-4 py-3 text-sm",
          className,
        )}
      >
        <p className="min-w-0">
          <span className="font-medium">{heading}</span>{" "}
          <span className="text-muted-foreground">needs Invoicing Pro.</span>
        </p>
        <Button asChild size="sm">
          <Link href={proUpgradeHref(slug)}>Upgrade · {PRO_PRICE}</Link>
        </Button>
      </div>
    );
  }
  return (
    <section
      className={cn(
        "fade-in-0 grid animate-in gap-5 overflow-hidden rounded-2xl border bg-card p-5 sm:p-6",
        preview ? "md:grid-cols-[minmax(0,1fr)_minmax(0,16rem)] md:items-center" : "",
        className,
      )}
    >
      <div className="grid content-start gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold text-base">{heading}</h2>
          <Badge variant="secondary">Invoicing Pro</Badge>
        </div>
        {text ? (
          <p className="max-w-prose text-muted-foreground text-sm leading-relaxed">{text}</p>
        ) : null}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Button asChild>
            <Link href={proUpgradeHref(slug)}>
              Get Invoicing Pro
              <ArrowRight className="rtl:rotate-180" />
            </Link>
          </Button>
          <span className="text-muted-foreground text-sm tabular-nums">
            {PRO_PRICE}, cancel any time
          </span>
        </div>
      </div>
      {preview ? (
        <div
          aria-hidden
          className="pointer-events-none select-none rounded-xl border bg-muted/40 p-3 text-xs"
        >
          {preview}
        </div>
      ) : null}
    </section>
  );
}
