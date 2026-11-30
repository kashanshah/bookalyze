import { ratingSummary } from "@bookalyze/core";
import { getDb, listProductReviews } from "@bookalyze/db";
import { MessageSquareQuote, Star } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { requireSupportAgent } from "@/server/support";
import { ReviewButtons } from "./review-buttons";

export const metadata: Metadata = { title: "Reviews" };

const when = new Intl.DateTimeFormat("en-CA", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

const STATUS = {
  new: { label: "New", variant: "primary" },
  published: { label: "On bookalyze.com", variant: "success" },
  hidden: { label: "Hidden", variant: "outline" },
} as const;

/**
 * What people think of Bookalyze, from the home page's review card. Publishing puts a review on
 * bookalyze.com (Home and Pricing, with the stars in its structured data); only reviews the
 * person allowed can be published.
 */
export default async function AdminReviewsPage() {
  const session = await requireSupportAgent("/admin/reviews");
  const reviews = await listProductReviews(getDb(), session.user.id);
  const all = ratingSummary(reviews);
  const published = ratingSummary(reviews.filter((r) => r.status === "published"));

  return (
    <>
      <PageHeader
        title="Reviews"
        description={
          all
            ? `${all.count} ${all.count === 1 ? "review" : "reviews"}, ${all.average} stars on average. ${published ? `${published.count} on bookalyze.com (${published.average}).` : "None on bookalyze.com yet."}`
            : "Reviews from the app's home page will appear here, newest first."
        }
      />
      {reviews.length ? (
        <ul className="grid gap-3">
          {reviews.map((r) => {
            const status = STATUS[r.status as keyof typeof STATUS] ?? STATUS.new;
            return (
              <li
                key={r.userId}
                className="grid gap-3 rounded-xl border bg-card p-4 shadow-xs sm:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div
                    role="img"
                    className="flex items-center gap-0.5"
                    aria-label={`${r.rating} of 5 stars`}
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star
                        key={n}
                        aria-hidden="true"
                        className={cn(
                          "size-4",
                          n <= r.rating ? "fill-warning text-warning" : "text-muted-foreground/30",
                        )}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    {r.mayPublish ? null : <Badge variant="outline">Private</Badge>}
                    <Badge variant={status.variant}>{status.label}</Badge>
                  </div>
                </div>
                {r.comment ? (
                  <p className="whitespace-pre-line text-pretty text-sm leading-6">{r.comment}</p>
                ) : (
                  <p className="text-muted-foreground text-sm">No comment, just the stars.</p>
                )}
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <p className="text-muted-foreground text-xs">
                    <span className="font-medium text-foreground">{r.displayName}</span>
                    {r.displayDetail ? `, ${r.displayDetail}` : null} ·{" "}
                    {r.email ?? "account deleted"}
                    {r.company ? ` · ${r.company}` : null} · {when.format(r.updatedAt)}
                  </p>
                  <ReviewButtons
                    userId={r.userId}
                    status={r.status as keyof typeof STATUS}
                    mayPublish={r.mayPublish}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="grid justify-items-center gap-3 rounded-xl border border-dashed bg-card/50 px-6 py-14 text-center">
          <MessageSquareQuote className="size-6 text-muted-foreground" />
          <p className="max-w-sm text-muted-foreground text-sm">
            No reviews yet. The app asks people a week after they sign up, on their company's home
            page.
          </p>
        </div>
      )}
    </>
  );
}
