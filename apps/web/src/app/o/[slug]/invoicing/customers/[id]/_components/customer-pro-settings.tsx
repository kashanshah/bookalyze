"use client";

import type { CustomFieldDef } from "@bookalyze/core";
import { Check, Copy, ExternalLink } from "lucide-react";
import { useId, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { copyText } from "@/lib/clipboard";
import { cn } from "@/lib/utils";
import {
  saveCustomerFieldValues,
  saveCustomerLabels,
  saveCustomerTemplate,
  setCustomerPortalLink,
} from "../actions";

const SELECT =
  "h-10 w-full min-w-0 rounded-lg border border-input bg-card px-3 text-base shadow-xs sm:text-sm";

function Card({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="grid gap-4 rounded-2xl border bg-card p-5">
      <div className="grid gap-1">
        <h3 className="font-semibold text-sm">{title}</h3>
        <p className="max-w-prose text-muted-foreground text-sm">{description}</p>
      </div>
      {children}
    </section>
  );
}

/** The customer's portal link: make one, copy it, replace it, or turn it off. */
export function PortalLinkCard({
  slug,
  contactId,
  origin,
  initialPath,
  createdOn,
  customerName,
}: {
  slug: string;
  contactId: string;
  origin: string;
  initialPath: string | null;
  createdOn: string | null;
  customerName: string;
}) {
  const [path, setPath] = useState(initialPath);
  const [made, setMade] = useState(createdOn);
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState<"replace" | "remove" | null>(null);
  const [pending, start] = useTransition();
  const url = path ? `${origin}${path}` : null;

  const act = (action: "create" | "remove") =>
    start(async () => {
      const result = await setCustomerPortalLink(slug, { contactId, action });
      setConfirm(null);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setPath(result.path);
      setMade(result.path ? "today" : null);
      toast.success(
        action === "remove"
          ? "Portal link turned off"
          : path
            ? "New link made. The old one no longer works."
            : "Portal link made",
      );
    });

  const copy = async () => {
    if (!url) return;
    if (await copyText(url)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } else {
      toast.error("Couldn't copy. Select the link and copy it.");
    }
  };

  return (
    <Card
      title="Portal link"
      description={`One private link where ${customerName} sees every document you've sent them, what they owe and their statement. No sign-in needed, so share it only with them.`}
    >
      {url ? (
        <div className="grid gap-3">
          <div className="flex min-w-0 gap-2">
            <Input
              readOnly
              value={url}
              aria-label="Portal link"
              onFocus={(e) => e.target.select()}
            />
            <Button variant="outline" onClick={copy} className="shrink-0">
              {copied ? <Check /> : <Copy />}
              <span className="max-sm:sr-only">{copied ? "Copied" : "Copy"}</span>
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 font-medium underline-offset-4 hover:underline"
            >
              <ExternalLink className="size-3.5" aria-hidden />
              Open
            </a>
            {made ? <span className="text-muted-foreground">Made {made}</span> : null}
          </div>
          {confirm ? (
            <div className="fade-in-0 grid animate-in gap-3 rounded-xl border bg-muted/40 p-3 text-sm">
              <p>
                {confirm === "replace"
                  ? "The current link will stop working. Anyone you shared it with will need the new one."
                  : "The link will stop working straight away. You can make a new one later."}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant={confirm === "remove" ? "destructive" : "default"}
                  disabled={pending}
                  onClick={() => act(confirm === "replace" ? "create" : "remove")}
                >
                  {confirm === "replace" ? "Make a new link" : "Turn it off"}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>
                  Keep it
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="ghost" onClick={() => setConfirm("replace")}>
                Make a new link
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirm("remove")}>
                Turn off
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div>
          <Button variant="outline" disabled={pending} onClick={() => act("create")}>
            Make a portal link
          </Button>
        </div>
      )}
    </Card>
  );
}

/** The template this customer's new documents print with. */
export function CustomerTemplateCard({
  slug,
  contactId,
  current,
  builtins,
  saved,
  defaultName,
}: {
  slug: string;
  contactId: string;
  /** "" for the company default, a built-in name, or a saved template's id. */
  current: string;
  builtins: { value: string; label: string }[];
  saved: { value: string; label: string }[];
  defaultName: string;
}) {
  const id = useId();
  const [value, setValue] = useState(current);
  const [savedValue, setSavedValue] = useState(current);
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const result = await saveCustomerTemplate(slug, { contactId, template: value });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setSavedValue(value);
      toast.success("Template saved for this customer");
    });
  return (
    <Card
      title="Template"
      description="The look of new invoices and quotes for this customer. Documents already issued keep theirs."
    >
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Print with" htmlFor={`${id}-t`} className="min-w-0 flex-1 sm:max-w-xs">
          <select
            id={`${id}-t`}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className={SELECT}
          >
            <option value="">Your default ({defaultName})</option>
            <optgroup label="Built-in">
              {builtins.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label}
                </option>
              ))}
            </optgroup>
            {saved.length ? (
              <optgroup label="Your templates">
                {saved.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </optgroup>
            ) : null}
          </select>
        </Field>
        <Button variant="outline" onClick={save} disabled={pending || value === savedValue}>
          Save
        </Button>
      </div>
    </Card>
  );
}

/** Printed labels renamed or translated for this customer. */
export function CustomerLabelsCard({
  slug,
  contactId,
  texts,
  initial,
  companyLabels,
  maxLength,
}: {
  slug: string;
  contactId: string;
  /** Every printed label, in English. */
  texts: string[];
  initial: Record<string, string>;
  /** The company's own renames, shown as the placeholder. */
  companyLabels: Record<string, string>;
  maxLength: number;
}) {
  const id = useId();
  const [labels, setLabels] = useState<Record<string, string>>(initial);
  const [filter, setFilter] = useState("");
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const changed = Object.entries(labels).filter(([, v]) => v.trim()).length;
  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const list = q
      ? texts.filter(
          (t) => t.toLowerCase().includes(q) || (labels[t] ?? "").toLowerCase().includes(q),
        )
      : texts;
    // Renamed ones first, so what's changed is easy to find.
    return [...list].sort(
      (a, b) => Number(Boolean(labels[b]?.trim())) - Number(Boolean(labels[a]?.trim())),
    );
  }, [filter, texts, labels]);

  const save = () =>
    start(async () => {
      const result = await saveCustomerLabels(slug, { contactId, labels });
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
      toast.success("Labels saved for this customer");
    });

  return (
    <Card
      title="Labels"
      description="Rename or translate what prints on this customer's documents, like “Bill to” → “Facturer à”. Leave a label blank to use your own."
    >
      <div className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Find a label"
            aria-label="Find a label"
            className="sm:max-w-xs"
          />
          <span className="text-muted-foreground text-sm tabular-nums">
            {changed ? `${changed} renamed` : "None renamed"}
          </span>
        </div>
        <div className="max-h-96 divide-y overflow-y-auto rounded-xl border">
          {shown.map((t) => (
            <div
              key={t}
              className="grid gap-1.5 px-3 py-2.5 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)] sm:items-center sm:gap-4"
            >
              <label htmlFor={`${id}-${t}`} className="truncate text-sm">
                {t}
              </label>
              <div className="grid gap-1">
                <Input
                  id={`${id}-${t}`}
                  value={labels[t] ?? ""}
                  maxLength={maxLength}
                  placeholder={companyLabels[t] ?? t}
                  aria-invalid={errors[t] ? true : undefined}
                  onChange={(e) => setLabels({ ...labels, [t]: e.target.value })}
                  className="h-9"
                />
                {errors[t] ? <p className="text-destructive text-xs">{errors[t]}</p> : null}
              </div>
            </div>
          ))}
          {shown.length === 0 ? (
            <p className="px-3 py-4 text-muted-foreground text-sm">No label matches “{filter}”.</p>
          ) : null}
        </div>
        <div>
          <Button variant="outline" onClick={save} disabled={pending}>
            Save labels
          </Button>
        </div>
      </div>
    </Card>
  );
}

/** This customer's custom field values, as Settings defines them. */
export function CustomerFieldsCard({
  slug,
  contactId,
  defs,
  initial,
}: {
  slug: string;
  contactId: string;
  defs: CustomFieldDef[];
  initial: Record<string, string>;
}) {
  const id = useId();
  const [values, setValues] = useState<Record<string, string>>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const result = await saveCustomerFieldValues(slug, { contactId, values });
      if (!result.ok) {
        setErrors(
          Object.fromEntries(
            Object.entries(result.errors ?? {}).map(([k, m]) => [k.replace(/^values\./, ""), m]),
          ),
        );
        toast.error(result.message);
        return;
      }
      setErrors({});
      toast.success("Saved");
    });
  return (
    <Card
      title="Custom fields"
      description="Kept with this customer and, where you chose, printed on their documents."
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {defs.map((d) => {
          const fid = `${id}-${d.key}`;
          const value = values[d.key] ?? "";
          const set = (v: string) => setValues({ ...values, [d.key]: v });
          return (
            <Field
              key={d.key}
              label={d.label}
              htmlFor={fid}
              error={errors[d.key]}
              hint={d.showOnPdf ? "Printed on documents" : "For your records only"}
            >
              {d.type === "select" ? (
                <select
                  id={fid}
                  value={value}
                  onChange={(e) => set(e.target.value)}
                  className={SELECT}
                >
                  <option value="">Not set</option>
                  {d.options.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              ) : d.type === "textarea" ? (
                <Textarea
                  id={fid}
                  rows={3}
                  value={value}
                  maxLength={2000}
                  onChange={(e) => set(e.target.value)}
                  aria-invalid={errors[d.key] ? true : undefined}
                />
              ) : (
                <Input
                  id={fid}
                  type={d.type === "date" ? "date" : "text"}
                  inputMode={d.type === "number" ? "decimal" : undefined}
                  value={value}
                  onChange={(e) => set(e.target.value)}
                  aria-invalid={errors[d.key] ? true : undefined}
                  className={cn(d.type === "number" && "tabular")}
                />
              )}
            </Field>
          );
        })}
      </div>
      <div>
        <Button variant="outline" onClick={save} disabled={pending}>
          Save
        </Button>
      </div>
    </Card>
  );
}
