"use client";

import { INVOICE_DOCUMENT_KIND_INFO, type InvoiceDocumentKind } from "@bookalyze/core";
import { ChevronDown, Plus } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const OTHERS: InvoiceDocumentKind[] = [
  "sales_receipt",
  "credit_note",
  "debit_note",
  "proforma",
  "deposit_invoice",
  "commercial_invoice",
  "delivery_note",
];

/**
 * The most frequent job one click away ("New invoice", or the list's own kind), and every other
 * kind in the menu beside it, each with a line on what it's for.
 */
export function NewDocumentMenu({
  slug,
  primary = "invoice",
  kinds,
}: {
  slug: string;
  primary?: InvoiceDocumentKind;
  /** The kinds in the menu; defaults to every kind but the primary. */
  kinds?: InvoiceDocumentKind[];
}) {
  const href = (kind: InvoiceDocumentKind) => `/o/${slug}/invoicing/new?kind=${kind}`;
  const menu = (kinds ?? ["invoice", "quote", ...OTHERS]).filter((k) => k !== primary);
  const main = menu.filter((k) => k === "invoice" || k === "quote");
  const rest = menu.filter((k) => k !== "invoice" && k !== "quote");
  return (
    <div className="flex items-stretch">
      <Button asChild className="rounded-e-none">
        <Link href={href(primary)}>
          <Plus />
          New {INVOICE_DOCUMENT_KIND_INFO[primary].label.toLowerCase()}
        </Link>
      </Button>
      {menu.length ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              className="rounded-s-none border-primary-foreground/20 border-s px-2.5"
              aria-label="Other kinds of document"
            >
              <ChevronDown />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-80">
            {main.map((kind) => (
              <KindItem key={kind} kind={kind} href={href(kind)} />
            ))}
            {main.length && rest.length ? <DropdownMenuSeparator /> : null}
            {rest.map((kind) => (
              <KindItem key={kind} kind={kind} href={href(kind)} />
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}

function KindItem({ kind, href }: { kind: InvoiceDocumentKind; href: string }) {
  const info = INVOICE_DOCUMENT_KIND_INFO[kind];
  return (
    <DropdownMenuItem asChild className="items-start">
      <Link href={href} className="grid gap-0.5">
        <span className="font-medium">{info.label}</span>
        <span className="text-muted-foreground text-xs leading-snug">{info.hint}</span>
      </Link>
    </DropdownMenuItem>
  );
}
