import { type BooksProFeature, booksProUpgradePath, PLAN_PART_INFO } from "@bookalyze/core";
import { ArrowRight } from "lucide-react";
import { BooksProPromptLink, BooksProPromptSeen } from "@/components/books/books-pro-prompt-events";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** The price every Books Pro prompt names (the `books` package, monthly). */
export const BOOKS_PRO_PRICE = "$9/month";

/** What each Books Pro feature is called, and what it does for someone on the free books. */
const POINTS: Record<BooksProFeature, { title: string; body: string }> = {
  "books.bank_sync": {
    title: "Bring your bank in every day",
    body: "Connect Wise once and every balance, in every currency, arrives in your books each morning. On the free books, upload statements whenever you like.",
  },
  "books.rules": {
    title: "Sort transactions as they arrive",
    body: "Rules put repeat payments straight into their category, so you only look at what's new. On the free books, you categorise each one yourself.",
  },
  "books.files": {
    title: "Keep receipts with your transactions",
    body: "Upload receipts and bills, or forward them by email, and match them to their transactions. Ready when your accountant or the tax office asks.",
  },
  "books.team": {
    title: "Invite your team",
    body: "The free plan is for one person. Books Pro lets you invite your team and your accountant, each with their own login.",
  },
};

/**
 * The prompt shown wherever someone on the free books meets a Books Pro feature: what it does
 * and one way to get it. `compact` is a single line for tight places (a dialog, a list's footer).
 */
export function BooksProUpgrade({
  slug,
  feature,
  title,
  body,
  compact = false,
  className,
}: {
  slug: string;
  feature: BooksProFeature;
  title?: string;
  body?: string;
  compact?: boolean;
  className?: string;
}) {
  const heading = title ?? POINTS[feature].title;
  const text = body ?? POINTS[feature].body;
  const name = PLAN_PART_INFO.books.name;
  // `from` and the two events let Plan and billing, and PostHog, tell which prompt led to an upgrade.
  const href = booksProUpgradePath(slug, feature);
  const prompt = { feature, placement: compact ? ("inline" as const) : ("card" as const) };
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
          <span className="text-muted-foreground">with {name}.</span>
        </p>
        <Button asChild size="sm">
          <BooksProPromptLink href={href} prompt={prompt}>
            Upgrade · {BOOKS_PRO_PRICE}
          </BooksProPromptLink>
        </Button>
        <BooksProPromptSeen {...prompt} />
      </div>
    );
  }
  return (
    <section
      className={cn(
        "fade-in-0 grid animate-in gap-3 rounded-2xl border bg-card p-5 sm:p-6",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold text-base">{heading}</h2>
        <Badge variant="secondary">{name}</Badge>
      </div>
      <p className="max-w-prose text-muted-foreground text-sm leading-relaxed">{text}</p>
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <Button asChild>
          <BooksProPromptLink href={href} prompt={prompt}>
            Get {name}
            <ArrowRight className="rtl:rotate-180" />
          </BooksProPromptLink>
        </Button>
        <span className="text-muted-foreground text-sm tabular-nums">
          {BOOKS_PRO_PRICE}, cancel any time
        </span>
      </div>
      <BooksProPromptSeen {...prompt} />
    </section>
  );
}
