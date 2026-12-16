"use client";

import type { UpgradePrompt } from "@bookalyze/core";
import Link from "next/link";
import { type ComponentProps, useEffect } from "react";
import { captureProductEvent } from "@/components/growth/product-analytics";

/**
 * Where an upgrade prompt appeared: a card on a page, one line in a list, a toast after an action,
 * or a banner above a list.
 */
export type PromptPlacement = "card" | "inline" | "toast" | "banner";

type Prompt = { feature: UpgradePrompt; placement: PromptPlacement };

const properties = ({ feature, placement }: Prompt) => ({
  plan: feature.startsWith("marketplaces.") ? "marketplaces" : "books_pro",
  feature,
  placement,
});

/** Records an upgrade prompt shown or clicked: the prompt and its placement, nothing else. */
export function recordUpgradePrompt(event: "viewed" | "clicked", prompt: Prompt) {
  captureProductEvent(
    event === "viewed" ? "upgrade_prompt_viewed" : "upgrade_prompt_clicked",
    properties(prompt),
  );
}

/** Records that an upgrade prompt was shown (once each time it appears). Renders nothing. */
export function BooksProPromptSeen({ feature, placement }: Prompt) {
  useEffect(() => {
    recordUpgradePrompt("viewed", { feature, placement });
  }, [feature, placement]);
  return null;
}

/** The prompt's upgrade link: records the click, then goes to Plan and billing. */
export function BooksProPromptLink({
  prompt,
  onClick,
  ...props
}: ComponentProps<typeof Link> & { prompt: Prompt }) {
  return (
    <Link
      {...props}
      onClick={(event) => {
        recordUpgradePrompt("clicked", prompt);
        onClick?.(event);
      }}
    />
  );
}
