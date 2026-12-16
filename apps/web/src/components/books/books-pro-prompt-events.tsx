"use client";

import type { BooksProFeature } from "@bookalyze/core";
import Link from "next/link";
import { type ComponentProps, useEffect } from "react";
import { captureProductEvent } from "@/components/growth/product-analytics";

type Prompt = { feature: BooksProFeature; compact: boolean };

const properties = ({ feature, compact }: Prompt) => ({
  plan: "books_pro",
  feature,
  placement: compact ? "inline" : "card",
});

/** Records that a Books Pro prompt was shown (once each time it appears). Renders nothing. */
export function BooksProPromptSeen(prompt: Prompt) {
  const { feature, compact } = prompt;
  useEffect(() => {
    captureProductEvent("upgrade_prompt_viewed", properties({ feature, compact }));
  }, [feature, compact]);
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
        captureProductEvent("upgrade_prompt_clicked", properties(prompt));
        onClick?.(event);
      }}
    />
  );
}
