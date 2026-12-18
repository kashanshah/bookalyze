"use client";

import { marketplacesUpgradePath, PLAN_PART_INFO, UPGRADE_MOMENTS } from "@bookalyze/core";
import { Store, X } from "lucide-react";
import { useEffect, useState } from "react";
import { BooksProPromptLink, BooksProPromptSeen } from "@/components/books/books-pro-prompt-events";
import { Button } from "@/components/ui/button";

const list = (names: readonly string[]) =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/**
 * One line above Transactions on the free books when money in names Amazon, Walmart, Noon or
 * eBay: Marketplaces splits each payout into sales, fees and tax. Closing it hides it in this
 * browser (a display choice, not analytics).
 */
export function MarketplacePayoutPrompt({
  slug,
  companyId,
  marketplaces,
}: {
  slug: string;
  companyId: string;
  marketplaces: readonly string[];
}) {
  const storageKey = `bookalyze:payout-prompt-closed:${companyId}`;
  // Hidden until the browser says it wasn't closed, so it never flashes in and out.
  const [closed, setClosed] = useState(true);
  useEffect(() => {
    try {
      setClosed(window.localStorage.getItem(storageKey) === "1");
    } catch {
      setClosed(false);
    }
  }, [storageKey]);
  if (closed || !marketplaces.length) return null;
  const prompt = { feature: UPGRADE_MOMENTS.marketplacePayout, placement: "banner" as const };
  const name = PLAN_PART_INFO.marketplaces.name;
  return (
    <section
      aria-label={`${name} payouts`}
      className="fade-in-0 slide-in-from-top-1 relative grid animate-in grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-3 rounded-xl border border-primary/25 bg-primary/5 py-3 ps-4 pe-12 text-sm sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center"
    >
      <Store className="mt-0.5 size-4 shrink-0 text-primary sm:mt-0" />
      <p className="min-w-0">
        <span className="font-medium">
          Split your {list(marketplaces)} payouts into sales, fees and tax with {name}.
        </span>{" "}
        <span className="text-muted-foreground">
          Every order comes in on its own and each payout is matched to its deposit here.
        </span>
      </p>
      <Button asChild size="sm" className="col-start-2 justify-self-start sm:col-start-auto">
        <BooksProPromptLink
          href={marketplacesUpgradePath(slug, UPGRADE_MOMENTS.marketplacePayout)}
          prompt={prompt}
        >
          See {name}
        </BooksProPromptLink>
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Close"
        className="absolute end-1.5 top-1.5 sm:top-1/2 sm:-translate-y-1/2"
        onClick={() => {
          setClosed(true);
          try {
            window.localStorage.setItem(storageKey, "1");
          } catch {
            // Private browsing: it stays closed until the page reloads.
          }
        }}
      >
        <X />
      </Button>
      <BooksProPromptSeen {...prompt} />
    </section>
  );
}
