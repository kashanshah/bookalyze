"use client";

import {
  addableBlocks,
  addBlock,
  BLOCK_LABELS,
  BUILTIN_DESIGNS,
  BUILTIN_TEMPLATE_INFO,
  BUILTIN_TEMPLATE_NAMES,
  type BuiltinTemplateName,
  canRemoveBlock,
  DESIGN_FONT_KEYS,
  DESIGN_FONTS,
  DESIGN_LIMITS,
  type DesignBlock,
  type DocumentDesign,
  fieldColumn,
  fieldColumnKey,
  LINE_COLUMNS,
  type LineColumn,
  MAX_FIELD_COLUMNS,
  META_FIELDS,
  type MetaField,
  moveBlock,
  type PaymentMethod,
  parseDesign,
  type RenderTemplate,
  removeBlock,
  updateBlock,
} from "@bookalyze/core";
import { ArrowDown, ArrowUp, GripVertical, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Combobox } from "@/components/ui/combobox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { saveInvoiceTemplateAction } from "../templates/actions";
import { PreviewFrame } from "./preview-frame";
import { PRO_PRICE, proUpgradeHref } from "./pro-upgrade";
import {
  ColorField,
  NumberField,
  Segmented,
  TabBar,
  TemplateActionsMenu,
  ToggleRow,
} from "./template-controls";
import {
  SampleControls,
  type SampleOptions,
  type TemplatePreviewContext,
  useSampleHtml,
} from "./template-sample";

const META_FIELD_LABELS: Record<MetaField, string> = {
  number: "Number",
  issue_date: "Date",
  due_date: "Due date",
  expiry_date: "Valid until",
  terms: "Payment terms",
  po_number: "PO number",
  reference: "Reference",
  order_number: "Order number",
  marketplace: "Marketplace",
  purchased_on: "Purchase date",
  balance_due: "Balance due",
};

const COLUMN_LABELS: Record<BuiltinColumn, string> = {
  position: "Line number",
  description: "Description",
  quantity: "Quantity",
  unit: "Unit",
  price: "Price",
  discount: "Discount",
  tax: "Tax",
  amount: "Amount",
  hs_code: "HS code",
  origin: "Country of origin",
  weight: "Weight",
};

/**
 * Where the designer is used: a Pro company editing (`edit`), or a free or downgraded company
 * looking (`demo`), which can try every control but not save.
 */
export type DesignerMode = "edit" | "demo";

export function TemplateDesigner({
  slug,
  mode,
  initial,
  preview,
  demoNote,
  upgrade = true,
}: {
  slug: string;
  mode: DesignerMode;
  initial: {
    id: string | null;
    name: string;
    design: DocumentDesign;
    basedOn: BuiltinTemplateName | null;
  };
  preview: TemplatePreviewContext;
  /** What the demo banner says (free: an upgrade pitch; downgraded: kept, read-only). */
  demoNote?: ReactNode;
  /** The demo banner offers Invoicing Pro (not for a Pro company's members who aren't admins). */
  upgrade?: boolean;
}) {
  const router = useRouter();
  const [id, setId] = useState(initial.id);
  const [name, setName] = useState(initial.name);
  const [design, setDesign] = useState(initial.design);
  const [basedOn, setBasedOn] = useState(initial.basedOn);
  const [selected, setSelected] = useState(0);
  // Line custom fields that print (Settings → Custom fields): each can be a column of its own.
  const lineFields = useMemo<LineFields>(
    () => ({
      fields: (preview.settings.customFieldDefs ?? [])
        .filter((d) => d.on === "line" && d.showOnPdf)
        .map((d) => ({ key: d.key, label: d.label })),
      settingsHref: `/o/${slug}/invoicing/settings?tab=fields`,
    }),
    [preview.settings.customFieldDefs, slug],
  );
  const [tab, setTab] = useState<"blocks" | "style" | "preview">("blocks");
  const [sample, setSample] = useState<SampleOptions>({
    kind: "invoice",
    currency: "AED",
    long: false,
  });
  const [dirty, setDirty] = useState(false);
  const [nameError, setNameError] = useState<string | undefined>();
  const [pending, start] = useTransition();
  const editable = mode === "edit";

  const change = (next: DocumentDesign) => {
    setDesign(next);
    setDirty(true);
  };
  const problems = useMemo(() => parseDesign(design).problems, [design]);
  const template = useMemo<RenderTemplate>(() => ({ engine: "design", design }), [design]);
  const html = useSampleHtml(template, preview, sample);

  const save = () =>
    start(async () => {
      setNameError(undefined);
      const result = await saveInvoiceTemplateAction(slug, {
        id,
        name,
        engine: "design",
        design,
        basedOn,
      });
      if (!result.ok) {
        if (result.errors?.name) setNameError(result.errors.name);
        toast.error(result.message);
        return;
      }
      setDirty(false);
      if (result.problems.length > 0) {
        toast.warning(`Saved, with changes: ${result.problems.join(" ")}`);
      } else toast.success("Template saved");
      if (!id) {
        setId(result.id);
        router.replace(`/o/${slug}/invoicing/templates/${result.id}`);
      } else router.refresh();
    });

  const startFrom = (builtin: string) => {
    const design = BUILTIN_DESIGNS[builtin as BuiltinTemplateName];
    if (!design) return;
    change(structuredClone(design));
    setBasedOn(builtin as BuiltinTemplateName);
    setSelected(0);
    toast.success(`Started from ${BUILTIN_TEMPLATE_INFO[builtin as BuiltinTemplateName].label}`);
  };

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
      {mode === "demo" ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/40 px-4 py-3 text-sm">
          <div className="min-w-0">{demoNote}</div>
          {upgrade ? (
            <Button asChild size="sm">
              <Link href={proUpgradeHref(slug)}>Upgrade · {PRO_PRICE}</Link>
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-end gap-3">
        <Field
          label="Template name"
          htmlFor="template-name"
          error={nameError}
          className="min-w-[12rem] flex-1"
        >
          <Input
            id="template-name"
            value={name}
            maxLength={120}
            onChange={(e) => {
              setName(e.target.value);
              setDirty(true);
            }}
          />
        </Field>
        <div className="grid w-full gap-2 sm:w-48">
          <span className="font-medium text-sm" id="start-from">
            Start from
          </span>
          <Combobox
            aria-labelledby="start-from"
            searchable={false}
            placeholder="A built-in template"
            options={BUILTIN_TEMPLATE_NAMES.map((n) => ({
              value: n,
              label: BUILTIN_TEMPLATE_INFO[n].label,
              description: BUILTIN_TEMPLATE_INFO[n].description,
            }))}
            value={basedOn ?? ""}
            onChange={startFrom}
          />
        </div>
        <div className="flex items-center gap-2">
          {id && editable ? (
            <TemplateActionsMenu
              slug={slug}
              id={id}
              name={name}
              onDuplicated={(copy) => router.push(`/o/${slug}/invoicing/templates/${copy}`)}
              onArchived={() => router.push(`/o/${slug}/invoicing/templates`)}
            />
          ) : null}
          <Button onClick={save} disabled={!editable || pending || (!dirty && Boolean(id))}>
            {pending ? "Saving…" : id ? (dirty ? "Save changes" : "Saved") : "Save template"}
          </Button>
        </div>
      </div>

      <TabBar
        label="Designer"
        className="lg:hidden"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "blocks", label: "Blocks" },
          { value: "style", label: "Style" },
          { value: "preview", label: "Preview" },
        ]}
      />

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
        <div className={cn("grid gap-5", tab === "preview" && "max-lg:hidden")}>
          <TabBar
            label="Designer"
            className="max-lg:hidden"
            value={tab === "preview" ? "blocks" : tab}
            onChange={setTab}
            tabs={[
              { value: "blocks", label: "Blocks" },
              { value: "style", label: "Style" },
            ]}
          />
          {tab === "style" ? (
            <StylePanel design={design} onChange={change} badgeEditable={editable} />
          ) : (
            <BlocksPanel
              design={design}
              onChange={change}
              selected={selected}
              onSelect={setSelected}
              lineFields={lineFields}
            />
          )}
          {problems.length > 0 ? (
            <Alert>
              <p className="font-medium">When saved, this design will be tidied:</p>
              <ul className="mt-1 list-disc ps-5 text-muted-foreground">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </Alert>
          ) : null}
          <p className="text-muted-foreground text-xs">
            To use a template for one customer only, choose it on the customer's page.
          </p>
        </div>

        <div
          className={cn("grid gap-3 lg:sticky lg:top-4", tab === "preview" ? "" : "max-lg:hidden")}
        >
          <SampleControls value={sample} onChange={setSample} />
          <PreviewFrame html={html} title="Template preview" pages={1} interactive />
          <p className="text-muted-foreground text-xs">
            A made-up document with your company's details. Scroll inside the page to see it all.
          </p>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Blocks

type LineFields = { fields: { key: string; label: string }[]; settingsHref: string };

type BuiltinColumn = (typeof LINE_COLUMNS)[number];
/** Built-in columns a custom field column goes before, so it sits next to the description. */
const AFTER_FIELD_COLUMNS: readonly BuiltinColumn[] = [
  "quantity",
  "unit",
  "price",
  "discount",
  "tax",
  "amount",
  "hs_code",
  "origin",
  "weight",
];

/** The table's columns: the built-in ones in their usual order, field columns after the text. */
function orderColumns(
  builtins: readonly BuiltinColumn[],
  fields: readonly LineColumn[],
): LineColumn[] {
  const at = builtins.findIndex((c) => AFTER_FIELD_COLUMNS.includes(c));
  const split = at === -1 ? builtins.length : at;
  return [...builtins.slice(0, split), ...fields, ...builtins.slice(split)];
}

function BlocksPanel({
  design,
  onChange,
  selected,
  onSelect,
  lineFields,
}: {
  design: DocumentDesign;
  onChange: (design: DocumentDesign) => void;
  selected: number;
  onSelect: (index: number) => void;
  lineFields: LineFields;
}) {
  const dragFrom = useRef<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const rows = useRef<(HTMLLIElement | null)[]>([]);
  const addable = addableBlocks(design);
  const block = design.blocks[selected];

  const move = (from: number, to: number) => {
    if (to < 0 || to >= design.blocks.length || from === to) return;
    onChange(moveBlock(design, from, to));
    onSelect(to);
    requestAnimationFrame(() => rows.current[to]?.focus());
  };

  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">Drag to reorder, or use the arrows.</p>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="outline" disabled={addable.length === 0}>
              <Plus />
              Add block
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {addable.map((type) => (
              <DropdownMenuItem
                key={type}
                onSelect={() => {
                  const added = addBlock(design, type);
                  if (added.index < 0) return;
                  onChange(added.design);
                  onSelect(added.index);
                }}
              >
                {BLOCK_LABELS[type]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <ol className="grid gap-1.5" aria-label="Blocks, top to bottom">
        {design.blocks.map((b, i) => {
          const removable = canRemoveBlock(design, i);
          const label = b.type === "custom_text" && b.title ? b.title : BLOCK_LABELS[b.type];
          return (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: blocks have no ids; order is the identity.
              key={`${b.type}-${i}`}
              ref={(el) => {
                rows.current[i] = el;
              }}
              draggable
              // biome-ignore lint/a11y/noNoninteractiveTabindex: a reorderable row, focused to move it with Alt and the arrow keys.
              tabIndex={0}
              aria-current={selected === i}
              aria-label={`${label}, block ${i + 1} of ${design.blocks.length}. Alt and arrow keys move it.`}
              onClick={() => onSelect(i)}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return;
                if (e.altKey && e.key === "ArrowUp") {
                  e.preventDefault();
                  move(i, i - 1);
                } else if (e.altKey && e.key === "ArrowDown") {
                  e.preventDefault();
                  move(i, i + 1);
                } else if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect(i);
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  rows.current[i - 1]?.focus();
                } else if (e.key === "ArrowDown") {
                  e.preventDefault();
                  rows.current[i + 1]?.focus();
                }
              }}
              onDragStart={(e) => {
                dragFrom.current = i;
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", String(i));
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(i);
              }}
              onDragLeave={() => setOver((o) => (o === i ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                if (dragFrom.current !== null) move(dragFrom.current, i);
                dragFrom.current = null;
                setOver(null);
              }}
              onDragEnd={() => {
                dragFrom.current = null;
                setOver(null);
              }}
              className={cn(
                "flex min-w-0 cursor-pointer items-center gap-2 rounded-lg border bg-card py-1.5 ps-2 pe-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30",
                selected === i ? "border-primary" : "hover:border-foreground/20",
                over === i && dragFrom.current !== i && "border-primary border-dashed",
              )}
            >
              <GripVertical
                aria-hidden
                className="size-4 shrink-0 cursor-grab text-muted-foreground"
              />
              <span className="min-w-0 flex-1 truncate">{label}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="size-7 p-0"
                aria-label={`Move ${label} up`}
                disabled={i === 0}
                onClick={(e) => {
                  e.stopPropagation();
                  move(i, i - 1);
                }}
              >
                <ArrowUp />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="size-7 p-0"
                aria-label={`Move ${label} down`}
                disabled={i === design.blocks.length - 1}
                onClick={(e) => {
                  e.stopPropagation();
                  move(i, i + 1);
                }}
              >
                <ArrowDown />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="size-7 p-0"
                aria-label={removable ? `Remove ${label}` : `${label} can't be removed`}
                title={removable ? undefined : "Every document needs its lines and totals."}
                disabled={!removable}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange(removeBlock(design, i));
                  onSelect(Math.max(0, Math.min(selected, design.blocks.length - 2)));
                }}
              >
                <X />
              </Button>
            </li>
          );
        })}
      </ol>

      {block ? (
        <section
          key={`${block.type}-${selected}`}
          className="fade-in-0 grid animate-in gap-4 rounded-xl border bg-card p-4 duration-150"
          aria-label={`${BLOCK_LABELS[block.type]} options`}
        >
          <h3 className="font-medium text-sm">{BLOCK_LABELS[block.type]}</h3>
          <BlockOptions
            block={block}
            lineFields={lineFields}
            onChange={(patch) => onChange(updateBlock(design, selected, patch))}
          />
        </section>
      ) : null}
    </div>
  );
}

const METHOD_KINDS: { kind: PaymentMethod["kind"]; label: string; hint: string }[] = [
  { kind: "text", label: "Your own text", hint: "Bank transfer, ACH, SWIFT, e-Transfer…" },
  { kind: "card", label: "Card payment link", hint: "When you take card payments with Stripe." },
  { kind: "settings", label: "From Invoicing settings", hint: "“How to pay you” under General." },
];

function newMethod(kind: PaymentMethod["kind"]): PaymentMethod {
  if (kind === "text") return { kind, title: "", details: "" };
  if (kind === "card") return { kind, title: "Pay by credit or debit card" };
  return { kind, title: "" };
}

/** The "How to pay" section's ways to pay, in the order they print. */
function PaymentMethodsEditor({
  methods,
  onChange,
}: {
  methods: PaymentMethod[];
  onChange: (methods: PaymentMethod[]) => void;
}) {
  const update = (i: number, patch: Partial<PaymentMethod>) =>
    onChange(methods.map((m, j) => (j === i ? ({ ...m, ...patch } as PaymentMethod) : m)));
  const move = (from: number, to: number) => {
    const next = [...methods];
    const [m] = next.splice(from, 1);
    if (m) next.splice(to, 0, m);
    onChange(next);
  };
  const full = methods.length >= DESIGN_LIMITS.paymentMethods;
  return (
    <div className="grid gap-3">
      <p className="text-muted-foreground text-sm">
        Each way to pay prints in this order, with its heading. A card link only shows when you take
        card payments and something is owed.
      </p>
      {methods.length === 0 ? (
        <p className="rounded-lg border border-dashed p-3 text-muted-foreground text-sm">
          No ways to pay yet, so this section doesn&apos;t print.
        </p>
      ) : null}
      {methods.map((m, i) => {
        const kind = METHOD_KINDS.find((k) => k.kind === m.kind);
        const id = `pay-method-${i}`;
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: ways to pay have no ids; order is the identity.
          <div key={i} className="grid gap-3 rounded-lg border p-3">
            <div className="flex items-center gap-2">
              <p className="min-w-0 flex-1 truncate font-medium text-sm">{kind?.label}</p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="size-7 p-0"
                aria-label="Move up"
                disabled={i === 0}
                onClick={() => move(i, i - 1)}
              >
                <ArrowUp />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="size-7 p-0"
                aria-label="Move down"
                disabled={i === methods.length - 1}
                onClick={() => move(i, i + 1)}
              >
                <ArrowDown />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="size-7 p-0"
                aria-label="Remove"
                onClick={() => onChange(methods.filter((_, j) => j !== i))}
              >
                <X />
              </Button>
            </div>
            <Field label="Heading" htmlFor={`${id}-title`} hint="Optional.">
              <Input
                id={`${id}-title`}
                value={m.title}
                maxLength={DESIGN_LIMITS.customTitle}
                placeholder={m.kind === "text" ? "ACH transfer" : undefined}
                onChange={(e) => update(i, { title: e.target.value })}
              />
            </Field>
            {m.kind === "text" ? (
              <Field label="Details" htmlFor={`${id}-details`}>
                <Textarea
                  id={`${id}-details`}
                  rows={4}
                  value={m.details}
                  maxLength={DESIGN_LIMITS.customBody}
                  placeholder={"Bank name\nAccount number\nRouting number"}
                  onChange={(e) => update(i, { details: e.target.value })}
                />
              </Field>
            ) : (
              <p className="text-muted-foreground text-xs">{kind?.hint}</p>
            )}
          </div>
        );
      })}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="justify-self-start"
            disabled={full}
          >
            <Plus /> Add a way to pay
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {METHOD_KINDS.map((k) => (
            <DropdownMenuItem
              key={k.kind}
              onSelect={() => onChange([...methods, newMethod(k.kind)])}
              className="grid gap-0.5"
            >
              <span>{k.label}</span>
              <span className="text-muted-foreground text-xs">{k.hint}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function BlockOptions({
  block,
  onChange,
  lineFields,
}: {
  block: DesignBlock;
  onChange: (patch: Partial<DesignBlock>) => void;
  lineFields: LineFields;
}) {
  const set = onChange as (patch: Record<string, unknown>) => void;
  switch (block.type) {
    case "header":
      return (
        <>
          <Segmented
            label="Layout"
            value={block.layout}
            onChange={(layout) => set({ layout })}
            options={[
              { value: "split", label: "Split" },
              { value: "stacked", label: "Stacked" },
              { value: "centered", label: "Centred" },
              { value: "band", label: "Band" },
            ]}
          />
          <Segmented
            label="Title size"
            value={block.titleSize}
            onChange={(titleSize) => set({ titleSize })}
            options={[
              { value: "md", label: "Medium" },
              { value: "lg", label: "Large" },
              { value: "xl", label: "Extra large" },
            ]}
          />
          <ToggleRow label="Logo" checked={block.showLogo} onChange={(v) => set({ showLogo: v })} />
          <ToggleRow
            label="Company details"
            hint="Address, tax number and contact details."
            checked={block.showCompanyDetails}
            onChange={(v) => set({ showCompanyDetails: v })}
          />
          <ToggleRow
            label="Rule under the header"
            checked={block.rule}
            onChange={(v) => set({ rule: v })}
          />
          <ToggleRow
            label="Title in Arabic too"
            checked={block.showArabicTitle}
            onChange={(v) => set({ showArabicTitle: v })}
          />
        </>
      );
    case "parties":
      return (
        <>
          <ToggleRow
            label="Ship to"
            hint="Shown when the document has a delivery address."
            checked={block.showShipTo}
            onChange={(v) => set({ showShipTo: v })}
          />
          <ToggleRow
            label="Tax numbers"
            checked={block.showTaxNumbers}
            onChange={(v) => set({ showTaxNumbers: v })}
          />
          <ToggleRow
            label="Customer's email and phone"
            checked={block.showContactDetails}
            onChange={(v) => set({ showContactDetails: v })}
          />
        </>
      );
    case "meta":
      return (
        <>
          <Segmented
            label="Style"
            value={block.style}
            onChange={(style) => set({ style })}
            options={[
              { value: "list", label: "List" },
              { value: "grid", label: "Row" },
              { value: "panel", label: "Panel" },
            ]}
          />
          <Segmented
            label="Where"
            value={block.placement}
            onChange={(placement) => set({ placement })}
            options={[
              { value: "beside_parties", label: "Beside the customer" },
              { value: "own_row", label: "Own row" },
            ]}
          />
          <PickList
            label="Details shown"
            hint="Each shows only when the document has it."
            all={META_FIELDS}
            labels={META_FIELD_LABELS}
            value={block.fields}
            onChange={(fields) => set({ fields })}
          />
        </>
      );
    case "lines":
      return (
        <>
          <PickList
            label="Columns"
            hint="Description is always shown. Price columns hide on delivery notes."
            all={LINE_COLUMNS}
            labels={COLUMN_LABELS}
            locked={["description"]}
            value={block.columns.filter((c) => !fieldColumnKey(c)) as BuiltinColumn[]}
            onChange={(builtins) =>
              set({
                columns: orderColumns(
                  builtins,
                  block.columns.filter((c) => fieldColumnKey(c)),
                ),
              })
            }
          />
          <FieldColumns
            lineFields={lineFields}
            value={block.columns}
            onChange={(fields) =>
              set({
                columns: orderColumns(
                  block.columns.filter((c) => !fieldColumnKey(c)) as BuiltinColumn[],
                  fields,
                ),
              })
            }
          />
          <Segmented
            label="Column headings"
            value={block.headerStyle}
            onChange={(headerStyle) => set({ headerStyle })}
            options={[
              { value: "accent", label: "Colour" },
              { value: "subtle", label: "Tinted" },
              { value: "underline", label: "Underlined" },
            ]}
          />
          <Segmented
            label="Rows"
            value={block.rows}
            onChange={(rows) => set({ rows })}
            options={[
              { value: "lined", label: "Lined" },
              { value: "striped", label: "Striped" },
              { value: "plain", label: "Plain" },
            ]}
          />
          <ToggleRow
            label="SKU under the description"
            checked={block.showSku}
            onChange={(v) => set({ showSku: v })}
          />
        </>
      );
    case "totals":
      return (
        <>
          <Segmented
            label="Total"
            value={block.style}
            onChange={(style) => set({ style })}
            options={[
              { value: "plain", label: "Plain" },
              { value: "band", label: "Band" },
              { value: "boxed", label: "Boxed" },
            ]}
          />
          <ToggleRow
            label="Tax by rate"
            checked={block.showTaxBreakdown}
            onChange={(v) => set({ showTaxBreakdown: v })}
          />
          <ToggleRow
            label="Paid and balance due"
            checked={block.showBalanceDue}
            onChange={(v) => set({ showBalanceDue: v })}
          />
        </>
      );
    case "notes":
      return (
        <>
          <ToggleRow
            label="Notes"
            checked={block.showNotes}
            onChange={(v) => set({ showNotes: v })}
          />
          <ToggleRow
            label="Tax registration note"
            hint="For example, when you aren't registered for VAT."
            checked={block.showRegistrationNote}
            onChange={(v) => set({ showRegistrationNote: v })}
          />
        </>
      );
    case "payment":
      return (
        <PaymentMethodsEditor methods={block.methods} onChange={(methods) => set({ methods })} />
      );
    case "custom_text":
      return (
        <>
          <Field label="Heading" htmlFor="custom-title" hint="Optional.">
            <Input
              id="custom-title"
              value={block.title}
              maxLength={DESIGN_LIMITS.customTitle}
              onChange={(e) => set({ title: e.target.value })}
            />
          </Field>
          <Field label="Text" htmlFor="custom-body">
            <Textarea
              id="custom-body"
              rows={4}
              value={block.body}
              maxLength={DESIGN_LIMITS.customBody}
              onChange={(e) => set({ body: e.target.value })}
            />
          </Field>
          <Segmented
            label="Align"
            value={block.align}
            onChange={(align) => set({ align })}
            options={[
              { value: "start", label: "Start" },
              { value: "center", label: "Centre" },
              { value: "end", label: "End" },
            ]}
          />
        </>
      );
    case "footer":
      return (
        <>
          <ToggleRow
            label="Footer from Brand"
            hint="Bank details or a thank-you line, set on the Brand page."
            checked={block.showBrandFooter}
            onChange={(v) => set({ showBrandFooter: v })}
          />
          <ToggleRow
            label="Footer typed on the document"
            checked={block.showDocumentFooter}
            onChange={(v) => set({ showDocumentFooter: v })}
          />
          <Segmented
            label="Align"
            value={block.align}
            onChange={(align) => set({ align })}
            options={[
              { value: "start", label: "Start" },
              { value: "center", label: "Centre" },
            ]}
          />
        </>
      );
  }
}

/** Ticks for a list of choices, kept in their natural order. */
/**
 * The company's line custom fields as columns. A field shown as a column prints in its own column
 * instead of under the description, and only when some line has a value for it.
 */
function FieldColumns({
  lineFields: { fields, settingsHref },
  value,
  onChange,
}: {
  lineFields: LineFields;
  value: readonly LineColumn[];
  /** The chosen field columns, in the order they print. */
  onChange: (fields: LineColumn[]) => void;
}) {
  const current = value.filter((c) => fieldColumnKey(c));
  const chosen = current.length;
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 font-medium text-sm">Your line fields as columns</legend>
      {fields.length === 0 ? (
        <p className="-mt-1 text-muted-foreground text-xs">
          Add a custom field for lines in{" "}
          <Link href={settingsHref} className="font-medium text-primary hover:underline">
            Invoicing settings
          </Link>{" "}
          (Invoicing Pro) and it can have a column here.
        </p>
      ) : (
        <>
          <p className="-mt-1 mb-1 text-muted-foreground text-xs">
            A field with a column isn't repeated under the description. Empty columns don't print.
          </p>
          <div className="grid grid-cols-2 gap-x-3 gap-y-2">
            {fields.map((f) => {
              const column = fieldColumn(f.key);
              const on = value.includes(column);
              const full = !on && chosen >= MAX_FIELD_COLUMNS;
              return (
                <div key={f.key} className="flex min-w-0 items-center gap-2 text-sm">
                  <Checkbox
                    checked={on}
                    label={f.label}
                    className={full ? "pointer-events-none opacity-60" : undefined}
                    onChange={() => {
                      if (full) return;
                      onChange(on ? current.filter((c) => c !== column) : [...current, column]);
                    }}
                  />
                  <span className="truncate">{f.label}</span>
                </div>
              );
            })}
          </div>
        </>
      )}
    </fieldset>
  );
}

function PickList<T extends string>({
  label,
  hint,
  all,
  labels,
  value,
  onChange,
  locked = [],
}: {
  label: string;
  hint?: string;
  all: readonly T[];
  labels: Record<T, string>;
  value: readonly T[];
  onChange: (value: T[]) => void;
  locked?: readonly T[];
}) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 font-medium text-sm">{label}</legend>
      {hint ? <p className="-mt-1 mb-1 text-muted-foreground text-xs">{hint}</p> : null}
      <div className="grid grid-cols-2 gap-x-3 gap-y-2">
        {all.map((item) => {
          const on = value.includes(item);
          const isLocked = locked.includes(item);
          return (
            <div key={item} className="flex min-w-0 items-center gap-2 text-sm">
              <Checkbox
                checked={on}
                label={labels[item]}
                className={isLocked ? "pointer-events-none opacity-60" : undefined}
                onChange={() => {
                  if (isLocked) return;
                  onChange(all.filter((x) => (x === item ? !on : value.includes(x))));
                }}
              />
              <span className="truncate">{labels[item]}</span>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

// ---------------------------------------------------------------------------------------------
// Style

function StylePanel({
  design,
  onChange,
  badgeEditable,
}: {
  design: DocumentDesign;
  onChange: (design: DocumentDesign) => void;
  badgeEditable: boolean;
}) {
  const set = (patch: Partial<DocumentDesign>) => onChange({ ...design, ...patch });
  const colors = (patch: Partial<DocumentDesign["colors"]>) =>
    set({ colors: { ...design.colors, ...patch } });
  const margins = (patch: Partial<DocumentDesign["page"]["margins"]>) =>
    set({ page: { ...design.page, margins: { ...design.page.margins, ...patch } } });
  const m = design.page.margins;
  const { marginMin: min, marginMax: max } = DESIGN_LIMITS;
  return (
    <div className="grid gap-6">
      <section className="grid gap-4">
        <h3 className="font-semibold text-sm">Page</h3>
        <Segmented
          label="Paper size"
          value={design.page.size}
          onChange={(size) => set({ page: { ...design.page, size } })}
          options={[
            { value: "A4", label: "A4" },
            { value: "Letter", label: "US Letter" },
          ]}
        />
        <div className="grid grid-cols-2 gap-3">
          <NumberField
            label="Top"
            unit="mm"
            value={m.top}
            min={min}
            max={max}
            onChange={(top) => margins({ top })}
          />
          <NumberField
            label="Bottom"
            unit="mm"
            value={m.bottom}
            min={min}
            max={max}
            onChange={(bottom) => margins({ bottom })}
          />
          <NumberField
            label="Start"
            unit="mm"
            value={m.left}
            min={min}
            max={max}
            onChange={(left) => margins({ left })}
          />
          <NumberField
            label="End"
            unit="mm"
            value={m.right}
            min={min}
            max={max}
            onChange={(right) => margins({ right })}
          />
        </div>
        <p className="-mt-2 text-muted-foreground text-xs">
          Margins. A letterhead's own margins take over when you have one.
        </p>
      </section>

      <section className="grid gap-4">
        <h3 className="font-semibold text-sm">Type</h3>
        <div className="grid gap-2">
          <span className="font-medium text-sm" id="design-font">
            Font
          </span>
          <Combobox
            aria-labelledby="design-font"
            searchable={false}
            options={DESIGN_FONT_KEYS.map((k) => ({
              value: k,
              label: DESIGN_FONTS[k].label,
              description: DESIGN_FONTS[k].hint,
            }))}
            value={design.font}
            onChange={(font) => set({ font: font as DocumentDesign["font"] })}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <NumberField
            label="Text size"
            unit="pt"
            step={0.5}
            value={design.fontSize}
            min={DESIGN_LIMITS.fontSizeMin}
            max={DESIGN_LIMITS.fontSizeMax}
            onChange={(fontSize) => set({ fontSize })}
          />
          <NumberField
            label="Corner rounding"
            unit="pt"
            value={design.radius}
            min={0}
            max={DESIGN_LIMITS.radiusMax}
            onChange={(radius) => set({ radius })}
          />
        </div>
        <ToggleRow
          label="Titles in capitals"
          checked={design.uppercaseTitles}
          onChange={(uppercaseTitles) => set({ uppercaseTitles })}
        />
      </section>

      <section className="grid gap-4">
        <h3 className="font-semibold text-sm">Colour</h3>
        <ToggleRow
          label="Use your brand colour"
          hint="The accent colour from the Brand page."
          checked={design.colors.accent === null}
          onChange={(brand) => colors({ accent: brand ? null : "#0F766E" })}
        />
        {design.colors.accent !== null ? (
          <ColorField
            label="Accent"
            value={design.colors.accent}
            onChange={(accent) => colors({ accent })}
          />
        ) : null}
        <div className="grid grid-cols-2 gap-3">
          <ColorField
            label="Text"
            value={design.colors.text}
            onChange={(text) => colors({ text })}
          />
          <ColorField
            label="Secondary text"
            value={design.colors.muted}
            onChange={(muted) => colors({ muted })}
          />
          <ColorField
            label="Lines"
            value={design.colors.line}
            onChange={(line) => colors({ line })}
          />
          <ColorField
            label="Panels"
            value={design.colors.panel}
            onChange={(panel) => colors({ panel })}
          />
        </div>
        <Segmented
          label="Colour strip"
          value={design.accentBar}
          onChange={(accentBar) => set({ accentBar })}
          options={[
            { value: "none", label: "None" },
            { value: "top", label: "Across the top" },
            { value: "start", label: "Down the side" },
          ]}
        />
      </section>

      <section className="grid gap-4">
        <h3 className="font-semibold text-sm">Language and badge</h3>
        <ToggleRow
          label="English and Arabic"
          hint="Arabic labels and titles beside the English ones."
          checked={design.bilingual}
          onChange={(bilingual) => set({ bilingual })}
        />
        <ToggleRow
          label="“Made with Bookalyze” badge"
          hint={
            badgeEditable
              ? "A small line at the foot of the page."
              : "Free invoicing always prints it. With Invoicing Pro you choose."
          }
          checked={badgeEditable ? design.badge : true}
          disabled={!badgeEditable}
          onChange={(badge) => set({ badge })}
        />
      </section>
    </div>
  );
}
