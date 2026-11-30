"use client";

import { ChevronDown, FileCheck2, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/** The page that opens the email form once a document is issued (`?send=1`). */
export const SEND_AFTER_ISSUE = "send";

/**
 * Issue a document, or issue it and go straight to emailing it. Issuing alone numbers it and puts
 * it in the books, ready to download or print; nothing is sent.
 */
export function IssueButton({
  label,
  disabled,
  onIssue,
  className,
}: {
  /** The kind's name in lower case: "invoice", "quote"… */
  label: string;
  disabled?: boolean;
  onIssue: (thenEmail: boolean) => void;
  className?: string;
}) {
  return (
    <div className={cn("inline-flex", className)}>
      <Button disabled={disabled} onClick={() => onIssue(false)} className="rounded-e-none">
        Issue {label}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            disabled={disabled}
            aria-label={`More ways to issue this ${label}`}
            className="rounded-s-none border-primary-foreground/20 border-s px-2"
          >
            <ChevronDown />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuItem onSelect={() => onIssue(false)} className="items-start">
            <FileCheck2 className="mt-0.5" />
            <span className="grid gap-0.5">
              <span>Issue {label}</span>
              <span className="text-muted-foreground text-xs">
                Number it and add it to your books. Download or print it; nothing is emailed.
              </span>
            </span>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onIssue(true)} className="items-start">
            <Mail className="mt-0.5" />
            <span className="grid gap-0.5">
              <span>Issue and email…</span>
              <span className="text-muted-foreground text-xs">
                Issue it, then check the email to the customer before it goes.
              </span>
            </span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
