"use client";

import {
  CUSTOM_FIELD_PLACE_LABELS,
  CUSTOM_FIELD_PLACES,
  CUSTOM_FIELD_TYPE_LABELS,
  CUSTOM_FIELD_TYPES,
  type CustomFieldDef,
  type CustomFieldPlace,
  type CustomFieldType,
  customFieldKey,
} from "@bookalyze/core";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useId, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { saveCustomFieldsAction, saveLabelsAction } from "../actions";

const SELECT =
  "h-10 w-full min-w-0 rounded-lg border border-input bg-card px-3 text-base shadow-xs sm:text-sm";

type Draft = {
  /** Kept for saved fields, so placeholders like {{invoice.fields.project_code}} keep working. */
  key: string | null;
  label: string;
  type: CustomFieldType;
  on: CustomFieldPlace;
  options: string;
  showOnPdf: boolean;
};

const toDraft = (d: CustomFieldDef): Draft => ({
  key: d.key,
  label: d.label,
  type: d.type,
  on: d.on,
  options: d.options.join(", "),
  showOnPdf: d.showOnPdf,
});

/**
 * The company's custom fields: a name, what kind of value, where it goes (each document, each
 * line, each customer) and whether it prints. Keys are made from the name once and then kept.
 */
export function CustomFieldsEditor({
  slug,
  canManage,
  initial,
  max,
}: {
  slug: string;
  canManage: boolean;
  initial: CustomFieldDef[];
  max: number;
}) {
  const id = useId();
  const [fields, setFields] = useState<Draft[]>(initial.map(toDraft));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();

  const set = (i: number, patch: Partial<Draft>) =>
    setFields(fields.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  const move = (i: number, by: number) => {
    const next = [...fields];
    const [item] = next.splice(i, 1);
    if (item) next.splice(i + by, 0, item);
    setFields(next);
  };

  const save = () =>
    start(async () => {
      const taken = new Set(fields.map((f) => f.key).filter((k): k is string => Boolean(k)));
      const payload = fields.map((f) => {
        const key = f.key ?? customFieldKey(f.label, taken);
        taken.add(key);
        return {
          key,
          label: f.label,
          type: f.type,
          on: f.on,
          options: f.options
            .split(",")
            .map((o) => o.trim())
            .filter(Boolean),
          showOnPdf: f.showOnPdf,
        };
      });
      const result = await saveCustomFieldsAction(slug, { fields: payload });
      if (!result.ok) {
        setErrors(result.errors ?? {});
        toast.error(result.message);
        return;
      }
      setErrors({});
      setFields(payload.map((p) => ({ ...p, options: p.options.join(", ") })));
      toast.success("Custom fields saved");
    });

  return (
    <div className="grid gap-4">
      {fields.length === 0 ? (
        <div className="rounded-2xl border border-dashed px-5 py-8 text-center">
          <p className="font-medium text-sm">No custom fields yet</p>
          <p className="mx-auto mt-1 max-w-sm text-muted-foreground text-sm">
            Add the details your documents need that Bookalyze doesn&apos;t have a box for: a
            project code, a vehicle plate, a site address.
          </p>
        </div>
      ) : (
        <ol className="grid gap-3">
          {fields.map((f, i) => {
            const err = (k: string) => errors[`fields.${i}.${k}`];
            return (
              <li
                // biome-ignore lint/suspicious/noArrayIndexKey: rows have no id until saved.
                key={i}
                className="fade-in-0 grid animate-in gap-4 rounded-2xl border bg-card p-4"
              >
                <div className="grid gap-4 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
                  <Field label="Name" htmlFor={`${id}-${i}-label`} error={err("label")}>
                    <Input
                      id={`${id}-${i}-label`}
                      value={f.label}
                      maxLength={60}
                      placeholder="Project code"
                      disabled={!canManage}
                      onChange={(e) => set(i, { label: e.target.value })}
                    />
                  </Field>
                  <Field label="Value" htmlFor={`${id}-${i}-type`}>
                    <select
                      id={`${id}-${i}-type`}
                      className={SELECT}
                      value={f.type}
                      disabled={!canManage}
                      onChange={(e) => set(i, { type: e.target.value as CustomFieldType })}
                    >
                      {CUSTOM_FIELD_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {CUSTOM_FIELD_TYPE_LABELS[t]}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Asked on" htmlFor={`${id}-${i}-on`}>
                    <select
                      id={`${id}-${i}-on`}
                      className={SELECT}
                      value={f.on}
                      disabled={!canManage}
                      onChange={(e) => set(i, { on: e.target.value as CustomFieldPlace })}
                    >
                      {CUSTOM_FIELD_PLACES.map((p) => (
                        <option key={p} value={p}>
                          {CUSTOM_FIELD_PLACE_LABELS[p]}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                {f.type === "select" ? (
                  <Field
                    label="Choices"
                    htmlFor={`${id}-${i}-options`}
                    hint="Separate them with commas."
                    error={err("options")}
                  >
                    <Input
                      id={`${id}-${i}-options`}
                      value={f.options}
                      placeholder="Standard, Express, Overnight"
                      disabled={!canManage}
                      onChange={(e) => set(i, { options: e.target.value })}
                    />
                  </Field>
                ) : null}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label htmlFor={`${id}-${i}-print`} className="flex items-center gap-3 text-sm">
                    <Switch
                      id={`${id}-${i}-print`}
                      checked={f.showOnPdf}
                      disabled={!canManage}
                      onCheckedChange={(v) => set(i, { showOnPdf: v })}
                    />
                    <span>
                      Print it
                      <span className="block text-muted-foreground text-xs">
                        {f.showOnPdf
                          ? "Shows on the PDF and the customer's page."
                          : "Kept for your own records only."}
                      </span>
                    </span>
                  </label>
                  {canManage ? (
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Move up"
                        disabled={i === 0}
                        onClick={() => move(i, -1)}
                      >
                        <ArrowUp />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Move down"
                        disabled={i === fields.length - 1}
                        onClick={() => move(i, 1)}
                      >
                        <ArrowDown />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove ${f.label || "field"}`}
                        onClick={() => setFields(fields.filter((_, j) => j !== i))}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  ) : null}
                </div>
                {f.key ? (
                  <p className="text-muted-foreground text-xs">
                    In HTML templates:{" "}
                    <code className="rounded bg-muted px-1 py-0.5 font-mono">
                      {f.on === "customer"
                        ? `{{customer.fields.${f.key}}}`
                        : f.on === "line"
                          ? `{{fields.${f.key}}}`
                          : `{{invoice.fields.${f.key}}}`}
                    </code>
                  </p>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
      {canManage ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            disabled={fields.length >= max}
            onClick={() =>
              setFields([
                ...fields,
                {
                  key: null,
                  label: "",
                  type: "text",
                  on: "document",
                  options: "",
                  showOnPdf: true,
                },
              ])
            }
          >
            <Plus />
            Add a field
          </Button>
          <Button onClick={save} disabled={pending}>
            Save fields
          </Button>
          {errors.fields ? <p className="text-destructive text-sm">{errors.fields}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Renamed or translated labels for the whole company, or for one kind of document: keyed by
 * the English text ("Bill to") or by kind and text ("quote:Bill to").
 */
export function LabelsEditor({
  slug,
  canManage,
  texts,
  kinds,
  initial,
  maxLength,
}: {
  slug: string;
  canManage: boolean;
  /** Every printed label, in English. */
  texts: string[];
  kinds: { value: string; label: string }[];
  initial: Record<string, string>;
  maxLength: number;
}) {
  const id = useId();
  const [labels, setLabels] = useState<Record<string, string>>(initial);
  const [scope, setScope] = useState("");
  const [filter, setFilter] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const keyOf = (t: string) => (scope ? `${scope}:${t}` : t);
  const renamed = Object.values(labels).filter((v) => v.trim()).length;

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const list = q
      ? texts.filter(
          (t) =>
            t.toLowerCase().includes(q) ||
            (labels[scope ? `${scope}:${t}` : t] ?? "").toLowerCase().includes(q),
        )
      : texts;
    return [...list].sort(
      (a, b) =>
        Number(Boolean(labels[scope ? `${scope}:${b}` : b]?.trim())) -
        Number(Boolean(labels[scope ? `${scope}:${a}` : a]?.trim())),
    );
  }, [filter, texts, labels, scope]);

  const save = () =>
    start(async () => {
      const result = await saveLabelsAction(slug, { labels });
      if (!result.ok) {
        setErrors(
          Object.fromEntries(
            Object.entries(result.errors ?? {}).map(([k, m]) => [k.replace(/^labels\./, ""), m]),
          ),
        );
        toast.error(result.message);
        return;
      }
      setErrors({});
      toast.success("Labels saved");
    });

  return (
    <div className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto] sm:items-end">
        <Field label="For" htmlFor={`${id}-scope`}>
          <select
            id={`${id}-scope`}
            className={SELECT}
            value={scope}
            onChange={(e) => setScope(e.target.value)}
          >
            <option value="">Every kind of document</option>
            {kinds.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label} only
              </option>
            ))}
          </select>
        </Field>
        <Input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Find a label"
          aria-label="Find a label"
        />
        <span className="text-muted-foreground text-sm tabular-nums sm:pb-2.5">
          {renamed ? `${renamed} renamed` : "None renamed"}
        </span>
      </div>
      <div className="max-h-[28rem] divide-y overflow-y-auto rounded-xl border bg-card">
        {shown.map((t) => {
          const k = keyOf(t);
          return (
            <div
              key={k}
              className="grid gap-1.5 px-3 py-2.5 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)] sm:items-center sm:gap-4"
            >
              <label htmlFor={`${id}-${k}`} className="truncate text-sm">
                {t}
              </label>
              <div className="grid gap-1">
                <Input
                  id={`${id}-${k}`}
                  value={labels[k] ?? ""}
                  maxLength={maxLength}
                  disabled={!canManage}
                  placeholder={scope ? (labels[t] ?? t) : t}
                  aria-invalid={errors[k] ? true : undefined}
                  onChange={(e) => setLabels({ ...labels, [k]: e.target.value })}
                  className="h-9"
                />
                {errors[k] ? <p className="text-destructive text-xs">{errors[k]}</p> : null}
              </div>
            </div>
          );
        })}
        {shown.length === 0 ? (
          <p className="px-3 py-4 text-muted-foreground text-sm">No label matches “{filter}”.</p>
        ) : null}
      </div>
      {canManage ? (
        <div>
          <Button onClick={save} disabled={pending}>
            Save labels
          </Button>
        </div>
      ) : null}
    </div>
  );
}
