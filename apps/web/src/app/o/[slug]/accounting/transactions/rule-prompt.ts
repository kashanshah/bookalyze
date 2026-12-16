"use client";

import { booksProUpgradePath, PLAN_PART_INFO, UPGRADE_MOMENTS } from "@bookalyze/core";
import { upgradeToast } from "@/components/books/upgrade-toast";
import type { RulePrompt } from "./actions";

/**
 * The free books' "make this a rule" moment: shown after a save when the payee has gone to the
 * same category by hand enough times (the server decides). Once per payee per page.
 */
export function offerRule(
  slug: string,
  prompt: RulePrompt | null | undefined,
  go: (href: string) => void,
) {
  if (!prompt) return;
  const name = PLAN_PART_INFO.books.name;
  upgradeToast({
    key: `rule:${prompt.payee}`,
    prompt: UPGRADE_MOMENTS.repeatPayee,
    title: `Make this a rule with ${name}`,
    description: `That's ${prompt.count} times you've put "${prompt.payee}" in this category. A rule sorts the next ones as they arrive.`,
    action: `See ${name}`,
    href: booksProUpgradePath(slug, UPGRADE_MOMENTS.repeatPayee),
    go,
  });
}
