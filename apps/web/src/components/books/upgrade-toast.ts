"use client";

import type { UpgradePrompt } from "@bookalyze/core";
import { toast } from "sonner";
import { recordUpgradePrompt } from "@/components/books/books-pro-prompt-events";

/** Prompts already shown on this page, so a moment is offered once, not after every save. */
const shown = new Set<string>();

/**
 * An upgrade offered right after the action that shows the need (a second statement upload, the
 * third time a payee is categorized by hand): one toast with a button, never a dialog. `key`
 * keeps it to once per page for the same thing.
 */
export function upgradeToast(input: {
  key: string;
  prompt: UpgradePrompt;
  title: string;
  description: string;
  action: string;
  href: string;
  go: (href: string) => void;
}) {
  if (shown.has(input.key)) return;
  shown.add(input.key);
  const prompt = { feature: input.prompt, placement: "toast" as const };
  recordUpgradePrompt("viewed", prompt);
  toast(input.title, {
    description: input.description,
    duration: 12_000,
    action: {
      label: input.action,
      onClick: () => {
        recordUpgradePrompt("clicked", prompt);
        input.go(input.href);
      },
    },
  });
}
