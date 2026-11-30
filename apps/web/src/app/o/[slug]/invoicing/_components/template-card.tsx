"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PreviewFrame } from "./preview-frame";
import { TemplateActionsMenu } from "./template-controls";

/** One of the company's own templates in the gallery: its preview, what it's used for, actions. */
export function TemplateCard({
  slug,
  id,
  name,
  engine,
  html,
  usedFor,
  canEdit,
}: {
  slug: string;
  id: string;
  name: string;
  engine: "design" | "html";
  /** The template rendered with a sample document. */
  html: string;
  /** "Invoices, quotes": the kinds it's the default for. */
  usedFor: string | null;
  /** Pro and an owner or admin: edit, duplicate, archive. Otherwise it can only be looked at. */
  canEdit: boolean;
}) {
  return (
    <figure className="grid content-start gap-3">
      <Link
        href={`/o/${slug}/invoicing/templates/${id}`}
        className="rounded-xl transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30"
        aria-label={`${canEdit ? "Edit" : "View"} ${name}`}
      >
        <PreviewFrame html={html} title={`${name} template`} />
      </Link>
      <figcaption className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate font-medium">{name}</span>
            <Badge variant="secondary">{engine === "html" ? "HTML" : "Designer"}</Badge>
          </div>
          <div className="flex items-center gap-2">
            <Button asChild size="sm" variant="outline">
              <Link href={`/o/${slug}/invoicing/templates/${id}`}>{canEdit ? "Edit" : "View"}</Link>
            </Button>
            {canEdit ? <TemplateActionsMenu slug={slug} id={id} name={name} /> : null}
          </div>
        </div>
        {usedFor ? <p className="text-muted-foreground text-xs">Default for {usedFor}</p> : null}
      </figcaption>
    </figure>
  );
}

/** An archived template: its name and a way back. */
export function ArchivedTemplateRow({
  slug,
  id,
  name,
  canEdit,
}: {
  slug: string;
  id: string;
  name: string;
  canEdit: boolean;
}) {
  return (
    <li className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-5">
      <span className="min-w-0 truncate">{name}</span>
      {canEdit ? <TemplateActionsMenu slug={slug} id={id} name={name} archived /> : null}
    </li>
  );
}
