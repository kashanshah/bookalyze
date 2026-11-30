"use client";

import { PDF_ZIP_LIMIT } from "@bookalyze/core";
import { Download, FileArchive, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** Export what the list shows (its tab, search and kind): a CSV, or the PDFs in a zip. */
export function ListExportMenu({
  slug,
  scope,
  query,
  total,
}: {
  slug: string;
  scope: string;
  query: Record<string, string>;
  total: number;
}) {
  const qs = new URLSearchParams(query);
  const base = `/api/o/${slug}/invoicing/export/${scope}`;
  const suffix = qs.size ? `?${qs}` : "";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">
          <Download />
          Export
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuItem asChild>
          <a href={`${base}/csv${suffix}`}>
            <FileSpreadsheet />
            Spreadsheet (CSV)
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={`${base}/pdfs${suffix}`}>
            <FileArchive />
            PDFs in a zip
          </a>
        </DropdownMenuItem>
        <DropdownMenuLabel className="font-normal text-muted-foreground text-xs">
          {total > PDF_ZIP_LIMIT
            ? `What this view shows. The zip holds the newest ${PDF_ZIP_LIMIT} of ${total}; narrow the view for the rest.`
            : "What this view shows, with its tab and search."}
        </DropdownMenuLabel>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
