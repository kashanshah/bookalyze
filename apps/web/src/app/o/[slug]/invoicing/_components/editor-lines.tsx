"use client";

import {
  type CustomFieldDef,
  type DocumentTotals,
  isPricedLine,
  LINE_NA_COLUMNS,
  type LineNaColumn,
  type LineType,
} from "@bookalyze/core";
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  Check,
  Heading,
  MoreHorizontal,
  Plus,
  Sigma,
  SlidersHorizontal,
  Tag,
  Trash2,
  Type,
  X,
} from "lucide-react";
import { useId, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Amount } from "@/components/accounting/amount";
import { Button } from "@/components/ui/button";
import { Combobox, MultiCombobox } from "@/components/ui/combobox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { saveInvoiceItemAction } from "../actions";
import { CustomFieldInput } from "./editor-pro";
import type { EditorItem, EditorLine, EditorValues } from "./editor-types";

export function newLine(type: LineType = "item"): EditorLine {
  return {
    key:
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : String(Math.random()),
    type,
    itemId: "",
    description: "",
    quantity: type === "discount" || isPricedLine(type) ? "1" : "",
    unit: "",
    unitPrice: "",
    discount: null,
    taxRateIds: [],
    accountId: "",
    sku: "",
    hsCode: "",
    origin: "",
    weight: "",
    customFields: {},
    na: [],
    firstOnly: false,
  };
}

const PLACEHOLDER: Record<LineType, string> = {
  item: "What you sold: type to pick a saved item",
  service: "The work you did",
  hours: "What the hours were for",
  discount: "Discount, e.g. Loyal customer",
  heading: "A heading, e.g. Phase 1",
  text: "A note between the lines",
  subtotal: "Subtotal",
};

/** The lines: saved items as you type, taxes per line, and headings or notes between them. */
export function EditorLines({
  slug,
  values,
  setValues,
  totals,
  items,
  onItemSaved,
  taxOptions,
  incomeAccounts,
  errors,
  locale,
  lineFieldDefs = [],
}: {
  slug: string;
  values: EditorValues;
  setValues: React.Dispatch<React.SetStateAction<EditorValues>>;
  totals: DocumentTotals;
  items: EditorItem[];
  onItemSaved: (item: EditorItem) => void;
  taxOptions: { value: string; label: string }[];
  incomeAccounts: { id: string; name: string; code: string | null }[];
  errors: Record<string, string>;
  locale: string;
  /** Custom fields asked on each line (Invoicing Pro). */
  lineFieldDefs?: CustomFieldDef[];
}) {
  const update = (key: string, patch: Partial<EditorLine>) =>
    setValues((v) => ({
      ...v,
      lines: v.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)),
    }));
  const add = (type: LineType = "item") =>
    setValues((v) => ({ ...v, lines: [...v.lines, newLine(type)] }));
  const move = (index: number, by: -1 | 1) =>
    setValues((v) => {
      const lines = [...v.lines];
      const [line] = lines.splice(index, 1);
      if (!line) return v;
      lines.splice(Math.max(0, Math.min(lines.length, index + by)), 0, line);
      return { ...v, lines };
    });
  const remove = (key: string) =>
    setValues((v) => ({ ...v, lines: v.lines.filter((l) => l.key !== key) }));
  const showPrices = values.kind !== "delivery_note";
  const exportFields = values.kind === "commercial_invoice";
  // A repeating invoice: lines can be marked for its first invoice only (a setup fee, say).
  const repeating = values.kind === "invoice" && values.repeat.on;

  return (
    <section className="@container grid grid-cols-[minmax(0,1fr)] gap-3" aria-label="Lines">
      <div className="@3xl:grid hidden grid-cols-[minmax(0,1fr)_5rem_7.5rem_9rem_7rem_2.25rem] gap-3 px-1 text-muted-foreground text-xs">
        <span>Description</span>
        <span className="text-end">Qty</span>
        {showPrices ? <span className="text-end">Price</span> : <span />}
        {showPrices ? <span>Tax</span> : <span />}
        {showPrices ? <span className="text-end">Amount</span> : <span />}
        <span />
      </div>
      {values.lines.length === 0 ? (
        <button
          type="button"
          onClick={() => add()}
          className="rounded-xl border border-dashed px-4 py-8 text-center text-muted-foreground text-sm transition-colors hover:border-foreground/30 hover:text-foreground"
        >
          Add the first line: what you&apos;re billing for
        </button>
      ) : (
        <ol className="grid grid-cols-[minmax(0,1fr)] gap-2">
          {values.lines.map((line, index) => (
            <LineRow
              key={line.key}
              slug={slug}
              line={line}
              index={index}
              count={values.lines.length}
              amount={totals.lines[index]}
              currency={values.currency}
              locale={locale}
              items={items}
              onItemSaved={onItemSaved}
              taxOptions={taxOptions}
              incomeAccounts={incomeAccounts}
              errors={errors}
              showPrices={showPrices}
              exportFields={exportFields}
              repeating={repeating}
              lineFieldDefs={lineFieldDefs}
              onChange={(patch) => update(line.key, patch)}
              onMove={(by) => move(index, by)}
              onRemove={() => remove(line.key)}
            />
          ))}
        </ol>
      )}
      {errors.lines ? <p className="text-destructive text-xs">{errors.lines}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => add()}>
          <Plus />
          Add a line
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="sm">
              More kinds of line
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onSelect={() => add("service")}>
              <Tag /> Service
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => add("hours")}>
              <Tag /> Hours worked
            </DropdownMenuItem>
            {showPrices ? (
              <DropdownMenuItem onSelect={() => add("discount")}>
                <Tag /> Discount line
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => add("heading")}>
              <Heading /> Heading
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => add("text")}>
              <Type /> Note
            </DropdownMenuItem>
            {showPrices ? (
              <DropdownMenuItem onSelect={() => add("subtotal")}>
                <Sigma /> Subtotal so far
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </section>
  );
}

function LineRow({
  slug,
  line,
  index,
  count,
  amount,
  currency,
  locale,
  items,
  onItemSaved,
  taxOptions,
  incomeAccounts,
  errors,
  showPrices,
  exportFields,
  repeating,
  lineFieldDefs,
  onChange,
  onMove,
  onRemove,
}: {
  slug: string;
  line: EditorLine;
  index: number;
  count: number;
  amount: DocumentTotals["lines"][number] | undefined;
  currency: string;
  locale: string;
  items: EditorItem[];
  onItemSaved: (item: EditorItem) => void;
  taxOptions: { value: string; label: string }[];
  incomeAccounts: { id: string; name: string; code: string | null }[];
  errors: Record<string, string>;
  showPrices: boolean;
  exportFields: boolean;
  /** The invoice repeats: offer "Only on the first invoice". */
  repeating: boolean;
  lineFieldDefs: CustomFieldDef[];
  onChange: (patch: Partial<EditorLine>) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const [more, setMore] = useState(
    Boolean(line.discount || line.unit || line.accountId || line.hsCode || line.origin),
  );
  const [saving, startSaving] = useTransition();
  const err = (field: string) => errors[`lines.${index}.${field}`];
  const priced = isPricedLine(line.type);
  const unpricedOnly = line.type === "heading" || line.type === "text" || line.type === "subtotal";
  // N/A columns: for lines that sell something (not discount lines).
  const naAllowed = priced && line.type !== "discount";
  const firstOnlyAllowed = repeating && priced;
  const firstOnly = firstOnlyAllowed && line.firstOnly;
  const isNa = (column: LineNaColumn) => naAllowed && line.na.includes(column);
  // Turning a column N/A also clears what was typed in it (a half-typed "N/" included).
  const cleared: Record<LineNaColumn, Partial<EditorLine>> = {
    quantity: { quantity: "1" },
    unitPrice: { unitPrice: "" },
    discount: { discount: null },
    tax: { taxRateIds: [] },
  };
  const setNa = (column: LineNaColumn, on: boolean) =>
    onChange({
      ...(on ? cleared[column] : {}),
      na: LINE_NA_COLUMNS.filter((c) => (c === column ? on : line.na.includes(c))),
    });
  const qtyLabel = line.type === "hours" ? "Hours" : "Qty";
  const priceLabel = line.type === "hours" ? "Rate" : "Price";
  const naOptions: { column: LineNaColumn; label: string }[] = [
    { column: "quantity", label: qtyLabel },
    ...(showPrices
      ? [
          { column: "unitPrice" as const, label: `${priceLabel} and amount` },
          { column: "discount" as const, label: "Discount" },
          { column: "tax" as const, label: "Tax" },
        ]
      : []),
  ];

  const pick = (item: EditorItem) =>
    onChange({
      itemId: item.id,
      description: item.description ? `${item.name}\n${item.description}` : item.name,
      unitPrice: item.unitPrice,
      unit: item.unit ?? "",
      taxRateIds: item.taxRateIds,
      accountId: item.incomeAccountId ?? "",
      sku: item.sku ?? "",
      type:
        line.type === "item" || line.type === "service"
          ? item.kind === "product"
            ? "item"
            : "service"
          : line.type,
    });

  const saveAsItem = () => {
    const [name = "", ...rest] = line.description.split("\n");
    if (!name.trim()) {
      toast.error("Give the line a description first.");
      return;
    }
    startSaving(async () => {
      const result = await saveInvoiceItemAction(slug, {
        name: name.trim(),
        description: rest.join("\n").trim() || null,
        kind: line.type === "item" ? "product" : "service",
        sku: line.sku || null,
        unit: line.unit || null,
        unitPrice: line.unitPrice || "0",
        taxRateIds: line.taxRateIds,
        incomeAccountId: line.accountId || null,
      });
      if (!result.ok) {
        toast.error(result.errors?.name ?? result.errors?.unitPrice ?? result.message);
        return;
      }
      onItemSaved({
        id: result.id,
        name: result.name,
        description: rest.join("\n").trim() || null,
        kind: line.type === "item" ? "product" : "service",
        sku: line.sku || null,
        unit: line.unit || null,
        unitPrice: line.unitPrice || "0",
        currency: null,
        taxRateIds: line.taxRateIds,
        incomeAccountId: line.accountId || null,
      });
      onChange({ itemId: result.id });
      toast.success(`${result.name} saved to your items`);
    });
  };

  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label={`Line ${index + 1} options`}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {priced ? (
          <DropdownMenuItem onSelect={() => setMore((m) => !m)}>
            <SlidersHorizontal /> {more ? "Fewer details" : "Unit, discount, account…"}
          </DropdownMenuItem>
        ) : null}
        {priced && !line.itemId && line.type !== "discount" ? (
          <DropdownMenuItem onSelect={saveAsItem} disabled={saving}>
            <BookmarkPlus /> Save to items
          </DropdownMenuItem>
        ) : null}
        {naAllowed ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Doesn't apply (prints N/A)</DropdownMenuLabel>
            {naOptions.map((o) => (
              <DropdownMenuItem
                key={o.column}
                onSelect={() => setNa(o.column, !isNa(o.column))}
                aria-checked={isNa(o.column)}
                role="menuitemcheckbox"
              >
                <Check className={cn(!isNa(o.column) && "invisible")} /> {o.label}
              </DropdownMenuItem>
            ))}
          </>
        ) : null}
        {firstOnlyAllowed ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => onChange({ firstOnly: !line.firstOnly })}
              aria-checked={firstOnly}
              role="menuitemcheckbox"
            >
              <Check className={cn(!firstOnly && "invisible")} /> Only on the first invoice
            </DropdownMenuItem>
          </>
        ) : null}
        <DropdownMenuItem onSelect={() => onMove(-1)} disabled={index === 0}>
          <ArrowUp /> Move up
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onMove(1)} disabled={index === count - 1}>
          <ArrowDown /> Move down
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onRemove} className="text-destructive focus:text-destructive">
          <Trash2 /> Remove
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  if (unpricedOnly) {
    return (
      <li className="grid grid-cols-[minmax(0,1fr)_2.25rem] items-center gap-3">
        {line.type === "subtotal" ? (
          <div className="flex items-center justify-between rounded-lg bg-muted/50 px-3 py-2 text-sm">
            <span className="text-muted-foreground">Subtotal so far</span>
            {showPrices ? (
              <Amount value={amount?.runningSubtotal ?? "0"} currency={currency} locale={locale} />
            ) : null}
          </div>
        ) : (
          <Input
            aria-label={line.type === "heading" ? "Heading" : "Note"}
            value={line.description}
            placeholder={PLACEHOLDER[line.type]}
            onChange={(e) => onChange({ description: e.target.value })}
            className={cn(line.type === "heading" && "font-semibold")}
          />
        )}
        {menu}
      </li>
    );
  }

  return (
    <li className="grid grid-cols-[minmax(0,1fr)] gap-2 @3xl:rounded-none rounded-xl border @3xl:border-0 @3xl:p-0 p-3">
      <div className="grid @3xl:grid-cols-[minmax(0,1fr)_5rem_7.5rem_9rem_7rem_2.25rem] grid-cols-[minmax(0,1fr)_2.25rem] @3xl:items-start @3xl:gap-3 gap-2">
        <div className="@3xl:col-auto">
          <ItemSuggest
            value={line.description}
            items={items}
            placeholder={PLACEHOLDER[line.type]}
            invalid={Boolean(err("description"))}
            onChange={(description) =>
              onChange({ description, ...(description ? {} : { itemId: "" }) })
            }
            onPick={pick}
            label={`Line ${index + 1} description`}
          />
          {err("description") ? (
            <p className="mt-1 text-destructive text-xs">{err("description")}</p>
          ) : null}
          {firstOnly ? (
            <p className="mt-1 flex flex-wrap items-center gap-x-2 text-muted-foreground text-xs">
              Only on the first invoice: the ones that repeat leave it off.
              <button
                type="button"
                onClick={() => onChange({ firstOnly: false })}
                className="rounded-sm underline underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                Repeat it too
              </button>
            </p>
          ) : null}
        </div>
        <div className="row-span-1 @3xl:hidden">{menu}</div>
        <div className="col-span-2 grid @3xl:contents grid-cols-3 gap-2">
          <div className="@3xl:block grid grid-cols-[minmax(0,1fr)] gap-1">
            <span className="@3xl:sr-only text-muted-foreground text-xs">{qtyLabel}</span>
            {isNa("quantity") ? (
              <NaChip
                label={`Line ${index + 1} ${qtyLabel.toLowerCase()}`}
                onClear={() => setNa("quantity", false)}
              />
            ) : (
              <Input
                inputMode="decimal"
                value={line.quantity}
                onChange={(e) =>
                  naAllowed && NA_TYPED.test(e.target.value)
                    ? setNa("quantity", true)
                    : onChange({ quantity: e.target.value })
                }
                className="tabular text-end"
                aria-invalid={Boolean(err("quantity"))}
                aria-label={`Line ${index + 1} ${line.type === "hours" ? "hours" : "quantity"}`}
              />
            )}
          </div>
          {showPrices ? (
            <div className="@3xl:block grid grid-cols-[minmax(0,1fr)] gap-1">
              <span className="@3xl:sr-only text-muted-foreground text-xs">{priceLabel}</span>
              {isNa("unitPrice") ? (
                <NaChip
                  label={`Line ${index + 1} ${priceLabel.toLowerCase()}`}
                  onClear={() => setNa("unitPrice", false)}
                />
              ) : (
                <Input
                  inputMode="decimal"
                  value={line.unitPrice}
                  placeholder="0.00"
                  onChange={(e) =>
                    naAllowed && NA_TYPED.test(e.target.value)
                      ? setNa("unitPrice", true)
                      : onChange({ unitPrice: e.target.value })
                  }
                  className="tabular text-end"
                  aria-invalid={Boolean(err("unitPrice"))}
                  aria-label={`Line ${index + 1} ${priceLabel.toLowerCase()}`}
                />
              )}
            </div>
          ) : (
            <span className="@3xl:block hidden" />
          )}
          {showPrices ? (
            <div className="@3xl:col-auto col-span-3 @3xl:row-auto row-start-2">
              <span className="@3xl:sr-only mb-1 block text-muted-foreground text-xs">Tax</span>
              {isNa("tax") ? (
                <NaChip label={`Line ${index + 1} tax`} onClear={() => setNa("tax", false)} />
              ) : (
                <MultiCombobox
                  aria-label={`Line ${index + 1} taxes`}
                  options={taxOptions}
                  values={line.taxRateIds}
                  onChange={(ids) => onChange({ taxRateIds: ids })}
                  allLabel={taxOptions.length ? "No tax" : "No tax rates yet"}
                  disabled={taxOptions.length === 0}
                  invalid={Boolean(err("taxRateIds"))}
                />
              )}
            </div>
          ) : (
            <span className="@3xl:block hidden" />
          )}
          {showPrices ? (
            <div className="@3xl:block grid grid-cols-[minmax(0,1fr)] gap-1 @3xl:pt-2.5 @3xl:text-end">
              <span className="@3xl:sr-only text-muted-foreground text-xs">Amount</span>
              {isNa("unitPrice") ? (
                <span className="@3xl:pt-0 pt-2 text-end text-muted-foreground text-sm">N/A</span>
              ) : (
                <Amount
                  value={amount?.amount ?? "0"}
                  currency={currency}
                  locale={locale}
                  className="@3xl:pt-0 pt-2 text-end text-sm"
                />
              )}
            </div>
          ) : (
            <span className="@3xl:block hidden" />
          )}
        </div>
        <div className="@3xl:block hidden">{menu}</div>
      </div>
      {err("quantity") || err("unitPrice") || err("taxRateIds") ? (
        <p className="text-destructive text-xs">
          {err("quantity") ?? err("unitPrice") ?? err("taxRateIds")}
        </p>
      ) : null}
      {priced && line.type !== "discount" && lineFieldDefs.length ? (
        <div className="grid @3xl:grid-cols-4 @md:grid-cols-2 grid-cols-[minmax(0,1fr)] gap-3">
          {lineFieldDefs.map((d) => (
            <div key={d.key} className="grid grid-cols-[minmax(0,1fr)] gap-1">
              <label htmlFor={`${line.key}-cf-${d.key}`} className="text-muted-foreground text-xs">
                {d.label}
              </label>
              <CustomFieldInput
                def={d}
                id={`${line.key}-cf-${d.key}`}
                value={line.customFields[d.key] ?? ""}
                invalid={Boolean(err(`customFields.${d.key}`))}
                onChange={(v) => onChange({ customFields: { ...line.customFields, [d.key]: v } })}
              />
              {err(`customFields.${d.key}`) ? (
                <p className="text-destructive text-xs">{err(`customFields.${d.key}`)}</p>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
      {more && priced ? (
        <div className="grid @3xl:grid-cols-4 @md:grid-cols-2 grid-cols-[minmax(0,1fr)] gap-3 rounded-lg bg-muted/40 p-3">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
            <span className="text-muted-foreground text-xs">Unit</span>
            <Input
              aria-label="Unit"
              value={line.unit}
              placeholder={line.type === "hours" ? "hrs" : "pcs, kg, m²"}
              onChange={(e) => onChange({ unit: e.target.value })}
            />
          </div>
          {line.type !== "discount" ? (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
              <span className="text-muted-foreground text-xs">Discount on this line</span>
              {isNa("discount") ? (
                <NaChip label="Line discount" onClear={() => setNa("discount", false)} />
              ) : (
                <div className="flex gap-2">
                  <Input
                    aria-label="Line discount"
                    inputMode="decimal"
                    placeholder="0"
                    value={line.discount?.value ?? ""}
                    onChange={(e) =>
                      naAllowed && NA_TYPED.test(e.target.value)
                        ? setNa("discount", true)
                        : onChange({
                            discount: e.target.value
                              ? { kind: line.discount?.kind ?? "percent", value: e.target.value }
                              : null,
                          })
                    }
                  />
                  <Combobox
                    aria-label="Line discount as"
                    options={[
                      { value: "percent", label: "%" },
                      { value: "amount", label: currency },
                    ]}
                    value={line.discount?.kind ?? "percent"}
                    onChange={(k) =>
                      onChange({
                        discount: {
                          kind: k as "percent" | "amount",
                          value: line.discount?.value ?? "",
                        },
                      })
                    }
                    searchable={false}
                    wrapperClassName="w-24 shrink-0"
                  />
                </div>
              )}
            </div>
          ) : null}
          <div className="@md:col-span-2 grid grid-cols-[minmax(0,1fr)] gap-1">
            <span className="text-muted-foreground text-xs">Income account</span>
            <Combobox
              aria-label="Income account"
              options={[
                { value: "", label: "The usual (from the item or Settings)" },
                ...incomeAccounts.map((a) => ({
                  value: a.id,
                  label: a.code ? `${a.code} · ${a.name}` : a.name,
                })),
              ]}
              value={line.accountId}
              onChange={(v) => onChange({ accountId: v })}
            />
          </div>
          {exportFields ? (
            <>
              <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
                <span className="text-muted-foreground text-xs">HS code</span>
                <Input
                  aria-label="HS code"
                  value={line.hsCode}
                  onChange={(e) => onChange({ hsCode: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
                <span className="text-muted-foreground text-xs">Made in</span>
                <Input
                  aria-label="Made in"
                  value={line.origin}
                  onChange={(e) => onChange({ origin: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
                <span className="text-muted-foreground text-xs">Weight</span>
                <Input
                  aria-label="Weight"
                  value={line.weight}
                  onChange={(e) => onChange({ weight: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
                <span className="text-muted-foreground text-xs">SKU</span>
                <Input
                  aria-label="SKU"
                  value={line.sku}
                  onChange={(e) => onChange({ sku: e.target.value })}
                />
              </div>
            </>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/**
 * The description box, which offers saved items as you type. The first line of the description
 * is the item's name; more lines print under it.
 */
function ItemSuggest({
  value,
  items,
  placeholder,
  invalid,
  onChange,
  onPick,
  label,
}: {
  value: string;
  items: EditorItem[];
  placeholder: string;
  invalid: boolean;
  onChange: (value: string) => void;
  onPick: (item: EditorItem) => void;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const query = (value.split("\n")[0] ?? "").trim().toLowerCase();
  const matches = useMemo(() => {
    if (!items.length) return [];
    const found = query
      ? items.filter(
          (i) =>
            i.name.toLowerCase().includes(query) || (i.sku ?? "").toLowerCase().includes(query),
        )
      : items;
    return found.slice(0, 6);
  }, [items, query]);
  const exact = matches.some((m) => m.name.toLowerCase() === query);
  const show = open && matches.length > 0 && !exact;

  return (
    <div className="relative">
      <Textarea
        aria-label={label}
        role="combobox"
        aria-expanded={show}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-invalid={invalid}
        rows={Math.min(4, Math.max(1, value.split("\n").length))}
        value={value}
        placeholder={placeholder}
        className="field-sizing-content min-h-10 resize-none py-2"
        onFocus={() => setOpen(true)}
        onBlur={() => {
          blurTimer.current = setTimeout(() => setOpen(false), 120);
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (!show) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => (a + 1) % matches.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => (a - 1 + matches.length) % matches.length);
          } else if (e.key === "Enter" && !e.shiftKey) {
            const item = matches[active];
            if (item) {
              e.preventDefault();
              onPick(item);
              setOpen(false);
            }
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {show ? (
        <div
          id={listId}
          role="listbox"
          className="fade-in-0 zoom-in-95 absolute inset-x-0 top-full z-20 mt-1 animate-in overflow-hidden rounded-lg border bg-popover p-1 shadow-lg"
        >
          {matches.map((item, i) => (
            <button
              type="button"
              key={item.id}
              role="option"
              tabIndex={-1}
              aria-selected={i === active}
              className={cn(
                "flex w-full cursor-pointer items-baseline justify-between gap-3 rounded-md px-2 py-1.5 text-sm",
                i === active && "bg-accent",
              )}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => {
                if (blurTimer.current) clearTimeout(blurTimer.current);
                onPick(item);
                setOpen(false);
              }}
            >
              <span className="min-w-0 truncate">
                {item.name}
                {item.sku ? (
                  <span className="ms-2 text-muted-foreground text-xs">{item.sku}</span>
                ) : null}
              </span>
              <span className="tabular shrink-0 text-muted-foreground text-xs">
                {item.unitPrice}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** "N/A", "n/a", "NA": typed into a number box, the column becomes N/A. */
const NA_TYPED = /^\s*n\s*\/?\s*a\s*$/i;

/** A column that doesn't apply: shows N/A; pressing it brings the box back to type a value. */
function NaChip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <button
      type="button"
      onClick={onClear}
      title="Doesn't apply, so it prints N/A. Press to enter a value instead."
      aria-label={`${label}: N/A. Enter a value instead`}
      className="flex h-10 w-full items-center justify-between gap-1 rounded-lg border border-input border-dashed bg-muted/40 px-3 text-muted-foreground text-sm transition-colors hover:border-foreground/20 hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/20"
    >
      <span className="font-medium">N/A</span>
      <X className="size-3.5" aria-hidden />
    </button>
  );
}
