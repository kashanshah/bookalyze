import { ratingSummary } from "@bookalyze/core";
import { Star } from "lucide-react";
import type { SiteReview } from "@/lib/reviews";
import { cn } from "@/lib/site";
import { REVIEWS_SHOWN } from "@/lib/structured-data";
import { Section, SectionHeading } from "./section";

function Stars({ rating, className }: { rating: number; className?: string }) {
  return (
    <span
      role="img"
      aria-label={`${rating} out of 5 stars`}
      className="inline-flex items-center gap-0.5"
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          aria-hidden="true"
          className={cn(
            "size-4",
            n <= rating ? "fill-warning text-warning" : "text-muted-foreground/30",
            className,
          )}
        />
      ))}
    </span>
  );
}

/**
 * What customers say, from reviews they wrote in the app and allowed us to show. Nothing at all
 * until there's one, so the page never shows an empty block. The same reviews feed the page's
 * structured data (softwareApplication), which must match what's visible here.
 */
export function CustomerReviews({
  reviews,
  tint,
}: {
  reviews: readonly SiteReview[];
  tint?: boolean;
}) {
  const summary = ratingSummary(reviews);
  if (!summary) return null;
  return (
    <Section tint={tint} className="grid gap-12">
      <SectionHeading
        eyebrow="Reviews"
        title="What customers say"
        lead={
          <span className="inline-flex flex-wrap items-center justify-center gap-2">
            <Stars rating={Math.round(Number(summary.average))} />
            {summary.average} out of 5 from {summary.count}{" "}
            {summary.count === 1 ? "review" : "reviews"}
          </span>
        }
      />
      <ul className="flex flex-wrap justify-center gap-4">
        {reviews.slice(0, REVIEWS_SHOWN).map((r) => (
          <li
            key={`${r.displayName}-${r.publishedAt}`}
            className="flex w-full flex-col gap-4 rounded-2xl border bg-card p-6 shadow-xs sm:w-[calc(50%-0.5rem)] lg:w-[calc((100%-2rem)/3)]"
          >
            <Stars rating={r.rating} />
            {r.comment ? (
              <blockquote className="flex-1 whitespace-pre-line text-pretty text-sm leading-6">
                {r.comment}
              </blockquote>
            ) : (
              <div className="flex-1" />
            )}
            <p className="text-sm">
              <span className="font-medium">{r.displayName}</span>
              {r.displayDetail ? (
                <span className="block text-muted-foreground">{r.displayDetail}</span>
              ) : null}
            </p>
          </li>
        ))}
      </ul>
    </Section>
  );
}
