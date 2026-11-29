"use client";

import { INVOICE_DOCUMENT_KIND_INFO, type InvoiceDocumentKind } from "@bookalyze/core";
import { MoreHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useId, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { setDefaultInvoiceTemplateAction } from "../actions";
import {
  duplicateInvoiceTemplateAction,
  setInvoiceTemplateArchivedAction,
} from "../templates/actions";

/** A small set of choices as one row of buttons (2–4 options). */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="grid gap-2">
      <span id={id} className="font-medium text-sm">
        {label}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={id}
        className="grid auto-cols-fr grid-flow-col gap-1 rounded-lg border bg-muted/40 p-1"
      >
        {options.map((o) => (
          // biome-ignore lint/a11y/useSemanticElements: a styled radio group of buttons.
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            className={cn(
              "min-w-0 truncate rounded-md px-2 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:opacity-50",
              value === o.value
                ? "bg-background font-medium text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** A switch with its label (and an optional hint) on one row. */
export function ToggleRow({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="grid gap-0.5">
        <Label htmlFor={id} className="font-normal">
          {label}
        </Label>
        {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </div>
  );
}

const HEX = /^#[0-9a-f]{6}$/i;

/** A colour: a swatch that opens the system picker, and the hex code to type. */
export function ColorField({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} picker`}
          value={HEX.test(value) ? value : "#000000"}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="size-9 shrink-0 cursor-pointer rounded-md border bg-background p-1 disabled:cursor-not-allowed"
        />
        <Input
          id={id}
          value={value}
          disabled={disabled}
          maxLength={7}
          spellCheck={false}
          className="font-mono uppercase"
          onChange={(e) => {
            const next = e.target.value.trim();
            onChange(next.startsWith("#") ? next : `#${next}`);
          }}
        />
      </div>
    </div>
  );
}

/** A number with a unit after it ("mm", "pt"), kept within min and max. */
export function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  unit,
  disabled,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          type="number"
          inputMode="decimal"
          value={value}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          className={cn("tabular-nums", unit && "pe-10")}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
          }}
        />
        {unit ? (
          <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">
            {unit}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** Tabs drawn as a row of buttons; on phones the builders switch panels with these. */
export function TabBar<T extends string>({
  tabs,
  value,
  onChange,
  className,
  label,
}: {
  tabs: readonly { value: T; label: string; className?: string }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className={cn("flex gap-1 border-b", className)}>
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          role="tab"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={cn(
            "-mb-px border-b-2 px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30",
            value === t.value
              ? "border-primary font-medium text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground",
            t.className,
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

const DEFAULT_KINDS: InvoiceDocumentKind[] = ["invoice", "quote", "credit_note", "sales_receipt"];

/**
 * A saved template's other actions: use it as a default, duplicate it, archive or restore it.
 * `onDuplicated` gets the copy's id (the designer opens it).
 */
export function TemplateActionsMenu({
  slug,
  id,
  name,
  archived = false,
  onDuplicated,
  onArchived,
  disabled,
}: {
  slug: string;
  id: string;
  name: string;
  archived?: boolean;
  onDuplicated?: (id: string) => void;
  onArchived?: () => void;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (work: () => Promise<void>) => start(work);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          aria-label={`More for ${name}`}
          disabled={pending || disabled}
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {archived ? null : (
          <>
            <DropdownMenuLabel>Use as the default for</DropdownMenuLabel>
            {DEFAULT_KINDS.map((kind) => (
              <DropdownMenuItem
                key={kind}
                onSelect={() =>
                  run(async () => {
                    const result = await setDefaultInvoiceTemplateAction(slug, {
                      kind,
                      template: id,
                    });
                    if (!result.ok) {
                      toast.error(result.message);
                      return;
                    }
                    toast.success(`${INVOICE_DOCUMENT_KIND_INFO[kind].plural} will use ${name}`);
                    router.refresh();
                  })
                }
              >
                {INVOICE_DOCUMENT_KIND_INFO[kind].plural}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() =>
                run(async () => {
                  const result = await duplicateInvoiceTemplateAction(slug, id);
                  if (!result.ok) {
                    toast.error(result.message);
                    return;
                  }
                  toast.success("Copy made");
                  if (onDuplicated) onDuplicated(result.id);
                  else router.refresh();
                })
              }
            >
              Duplicate
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuItem
          onSelect={() =>
            run(async () => {
              const result = await setInvoiceTemplateArchivedAction(slug, id, !archived);
              if (!result.ok) {
                toast.error(result.message);
                return;
              }
              toast.success(
                archived ? "Restored" : "Archived. Documents that use it keep their look.",
              );
              if (onArchived) onArchived();
              else router.refresh();
            })
          }
        >
          {archived ? "Restore" : "Archive"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
