"use client";

import { ArrowRight, Download, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { type InvoiceSample, SAMPLES, TEMPLATES, type TemplateId } from "@/content/invoicing";
import type { PaperDocument, PaperLine } from "@/lib/invoice";
import { cn, INVOICING_SIGN_UP_URL } from "@/lib/site";
import { buttonClass } from "./button";
import { Chip } from "./invoice-live";
import { InvoicePaper } from "./invoice-paper";

/**
 * The free invoice generator (/tools/invoice-generator): fill in the form and the invoice redraws
 * as you type, with core's exact totals. "Download PDF" prints just the invoice (the browser's
 * Save as PDF). Nothing is sent anywhere: a draft is kept in this browser only.
 */

const CURRENCIES = [
  "USD",
  "CAD",
  "GBP",
  "EUR",
  "AED",
  "SAR",
  "AUD",
  "INR",
  "PKR",
  "EGP",
  "MXN",
  "KWD",
  "JPY",
] as const;

/** The built-in templates the generator offers: the Amazon order one needs an order. */
const GENERATOR_TEMPLATES = TEMPLATES.filter((t) => t.id !== "amazon");

const ACCENTS = [
  { name: "Indigo", value: "oklch(0.51 0.18 275)" },
  { name: "Teal", value: "oklch(0.45 0.09 200)" },
  { name: "Green", value: "oklch(0.45 0.1 160)" },
  { name: "Coral", value: "oklch(0.55 0.17 30)" },
  { name: "Charcoal", value: "oklch(0.3 0.02 280)" },
] as const;

type Draft = {
  template: TemplateId;
  accent: string;
  title: string;
  number: string;
  issueDate: string;
  dueDate: string;
  currency: string;
  fromName: string;
  fromAddress: string;
  fromTaxId: string;
  toName: string;
  toAddress: string;
  toTaxId: string;
  taxName: string;
  taxRate: string;
  lines: PaperLine[];
  notes: string;
};

function draftFrom(sample: InvoiceSample, template: TemplateId): Draft {
  return {
    template,
    accent: ACCENTS[0].value,
    title: sample.title,
    number: "INV-0001",
    issueDate: "",
    dueDate: "",
    currency: sample.currency,
    fromName: sample.from.name,
    fromAddress: sample.from.lines.join("\n"),
    fromTaxId: sample.from.taxId ?? "",
    toName: sample.to.name,
    toAddress: sample.to.lines.join("\n"),
    toTaxId: sample.to.taxId ?? "",
    taxName: sample.tax.name,
    taxRate: sample.tax.rate,
    lines: sample.lines.map((l) => ({ ...l })),
    notes: sample.notes ?? "",
  };
}

const today = () => new Date().toISOString().slice(0, 10);
const plusDays = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

function load(key: string): Draft | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}

function save(key: string, draft: Draft) {
  try {
    window.localStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // Private windows and blocked storage: the generator still works, it just won't remember.
  }
}

export function InvoiceGenerator({
  sampleId = "us",
  template: initialTemplate = "classic",
  storageKey = "bookalyze-invoice-generator",
}: {
  /** Which sample fills the form first (content/invoicing.ts `SAMPLES`). */
  sampleId?: string;
  template?: TemplateId;
  /** Each template page keeps its own draft. */
  storageKey?: string;
}) {
  const sample = SAMPLES.find((s) => s.id === sampleId) ?? SAMPLES[0];
  if (!sample) throw new Error("No invoice samples");
  const [draft, setDraft] = useState<Draft>(() => draftFrom(sample, initialTemplate));
  const [ready, setReady] = useState(false);
  const id = useId();
  // Set when a line is added, so its description gets the focus once it exists.
  const focusNewLine = useRef(false);

  // After the first render (so the server and the browser agree): the saved draft, or today.
  useEffect(() => {
    const saved = load(storageKey);
    setDraft((d) => {
      if (saved) return { ...d, ...saved };
      const issue = today();
      return { ...d, issueDate: issue, dueDate: plusDays(issue, 30) };
    });
    setReady(true);
  }, [storageKey]);

  useEffect(() => {
    if (ready) save(storageKey, draft);
  }, [draft, ready, storageKey]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const setLine = (i: number, patch: Partial<PaperLine>) =>
    setDraft((d) => ({ ...d, lines: d.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));

  const doc: PaperDocument = {
    title: draft.title || "Invoice",
    arabicTitle: /tax/i.test(draft.title) ? "فاتورة ضريبية" : "فاتورة",
    number: draft.number,
    issueDate: draft.issueDate,
    dueDate: draft.dueDate || undefined,
    currency: draft.currency,
    from: {
      name: draft.fromName,
      lines: draft.fromAddress.split("\n"),
      taxId: draft.fromTaxId || undefined,
    },
    to: {
      name: draft.toName,
      lines: draft.toAddress.split("\n"),
      taxId: draft.toTaxId || undefined,
    },
    tax: draft.taxRate.trim() ? { name: draft.taxName || "Tax", rate: draft.taxRate } : null,
    lines: draft.lines,
    notes: draft.notes,
  };

  const field = (name: string) => `${id}-${name}`;

  const lineCount = draft.lines.length;
  useEffect(() => {
    if (!focusNewLine.current) return;
    focusNewLine.current = false;
    document.getElementById(`${id}-d${lineCount - 1}`)?.focus();
  }, [lineCount, id]);

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:items-start">
      <form
        className="grid gap-8"
        onSubmit={(e) => e.preventDefault()}
        aria-label="Your invoice's details"
      >
        <Group title="Design">
          <fieldset className="flex flex-wrap gap-1.5">
            <legend className="sr-only">Template</legend>
            {GENERATOR_TEMPLATES.map((t) => (
              <Chip
                key={t.id}
                name={field("template")}
                checked={draft.template === t.id}
                onChange={() => set("template", t.id)}
              >
                {t.name}
              </Chip>
            ))}
          </fieldset>
          <fieldset className="flex flex-wrap items-center gap-2">
            <legend className="sr-only">Accent colour</legend>
            <span className="me-1 text-muted-foreground text-sm">Colour</span>
            {ACCENTS.map((a) => (
              <label
                key={a.value}
                title={a.name}
                className={cn(
                  "size-8 cursor-pointer rounded-full ring-offset-2 ring-offset-background transition-transform active:scale-90 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-primary/40",
                  draft.accent === a.value && "ring-2 ring-foreground",
                )}
                style={{ background: a.value }}
              >
                <input
                  type="radio"
                  name={field("accent")}
                  checked={draft.accent === a.value}
                  onChange={() => set("accent", a.value)}
                  className="sr-only"
                  aria-label={a.name}
                />
              </label>
            ))}
          </fieldset>
        </Group>

        <Group title="Invoice">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Title" htmlFor={field("title")}>
              <input
                id={field("title")}
                value={draft.title}
                onChange={(e) => set("title", e.target.value)}
                className={INPUT}
              />
            </Field>
            <Field label="Number" htmlFor={field("number")}>
              <input
                id={field("number")}
                value={draft.number}
                onChange={(e) => set("number", e.target.value)}
                className={INPUT}
              />
            </Field>
            <Field label="Date" htmlFor={field("issue")}>
              <input
                id={field("issue")}
                type="date"
                value={draft.issueDate}
                onChange={(e) => set("issueDate", e.target.value)}
                className={INPUT}
              />
            </Field>
            <Field label="Due" htmlFor={field("due")}>
              <input
                id={field("due")}
                type="date"
                value={draft.dueDate}
                onChange={(e) => set("dueDate", e.target.value)}
                className={INPUT}
              />
            </Field>
            <Field label="Currency" htmlFor={field("currency")}>
              <select
                id={field("currency")}
                value={draft.currency}
                onChange={(e) => set("currency", e.target.value)}
                className={INPUT}
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
              <Field label="Tax name" htmlFor={field("taxname")}>
                <input
                  id={field("taxname")}
                  value={draft.taxName}
                  onChange={(e) => set("taxName", e.target.value)}
                  className={INPUT}
                  placeholder="VAT"
                />
              </Field>
              <Field label="Rate %" htmlFor={field("taxrate")}>
                <input
                  id={field("taxrate")}
                  inputMode="decimal"
                  value={draft.taxRate}
                  onChange={(e) => set("taxRate", e.target.value)}
                  className={cn(INPUT, "text-end tabular-nums")}
                  placeholder="0"
                />
              </Field>
            </div>
          </div>
        </Group>

        <div className="grid gap-8 sm:grid-cols-2">
          <Group title="From">
            <Party
              ids={{
                name: field("from-name"),
                address: field("from-address"),
                tax: field("from-tax"),
              }}
              name={draft.fromName}
              address={draft.fromAddress}
              taxId={draft.fromTaxId}
              onName={(v) => set("fromName", v)}
              onAddress={(v) => set("fromAddress", v)}
              onTaxId={(v) => set("fromTaxId", v)}
              who="Your business"
            />
          </Group>
          <Group title="Bill to">
            <Party
              ids={{ name: field("to-name"), address: field("to-address"), tax: field("to-tax") }}
              name={draft.toName}
              address={draft.toAddress}
              taxId={draft.toTaxId}
              onName={(v) => set("toName", v)}
              onAddress={(v) => set("toAddress", v)}
              onTaxId={(v) => set("toTaxId", v)}
              who="Your customer"
            />
          </Group>
        </div>

        <Group title="Lines">
          <ul className="grid gap-3">
            {draft.lines.map((line, i) => (
              <li
                // biome-ignore lint/suspicious/noArrayIndexKey: lines are edited in place
                key={i}
                className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_2.5rem] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_4.5rem_6.5rem_2.5rem] [&>:first-child]:col-span-full sm:[&>:first-child]:col-span-1"
              >
                <Field label="Description" htmlFor={field(`d${i}`)} hideLabel={i > 0}>
                  <input
                    id={field(`d${i}`)}
                    value={line.description}
                    onChange={(e) => setLine(i, { description: e.target.value })}
                    className={INPUT}
                  />
                </Field>
                <Field label="Qty" htmlFor={field(`q${i}`)} hideLabel={i > 0}>
                  <input
                    id={field(`q${i}`)}
                    inputMode="decimal"
                    value={line.quantity}
                    onChange={(e) => setLine(i, { quantity: e.target.value })}
                    className={cn(INPUT, "text-end tabular-nums")}
                  />
                </Field>
                <Field label="Price" htmlFor={field(`p${i}`)} hideLabel={i > 0}>
                  <input
                    id={field(`p${i}`)}
                    inputMode="decimal"
                    value={line.unitPrice}
                    onChange={(e) => setLine(i, { unitPrice: e.target.value })}
                    className={cn(INPUT, "text-end tabular-nums")}
                  />
                </Field>
                <button
                  type="button"
                  aria-label={`Remove line ${i + 1}`}
                  disabled={draft.lines.length === 1}
                  onClick={() =>
                    setDraft((d) => ({ ...d, lines: d.lines.filter((_, j) => j !== i) }))
                  }
                  className="inline-flex size-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-destructive disabled:opacity-40"
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => {
              focusNewLine.current = true;
              setDraft((d) => ({
                ...d,
                lines: [...d.lines, { description: "", quantity: "1", unitPrice: "" }],
              }));
            }}
            className={buttonClass({
              variant: "ghost",
              size: "sm",
              className: "justify-self-start",
            })}
          >
            <Plus />
            Add a line
          </button>
        </Group>

        <Group title="Notes">
          <Field label="Payment details or a thank-you" htmlFor={field("notes")}>
            <textarea
              id={field("notes")}
              rows={2}
              value={draft.notes}
              onChange={(e) => set("notes", e.target.value)}
              className={cn(INPUT, "h-auto py-2")}
            />
          </Field>
        </Group>

        <button
          type="button"
          onClick={() => {
            const fresh = draftFrom(sample, initialTemplate);
            const issue = today();
            setDraft({ ...fresh, issueDate: issue, dueDate: plusDays(issue, 30) });
          }}
          className={buttonClass({ variant: "ghost", size: "sm", className: "justify-self-start" })}
        >
          <RotateCcw />
          Start again with the example
        </button>
      </form>

      <div className="grid gap-5 lg:sticky lg:top-24">
        <div className="print-area overflow-hidden rounded-2xl bg-muted p-3 sm:p-5">
          <InvoicePaper
            doc={doc}
            template={draft.template}
            accent={draft.accent}
            className="rounded-md shadow-sm"
            style={{ fontSize: "clamp(8px, 2.3vw, 12px)" }}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => window.print()}
            className={buttonClass({ size: "lg", className: "w-full" })}
          >
            <Download />
            Download PDF
          </button>
          <a
            href={INVOICING_SIGN_UP_URL}
            className={buttonClass({ variant: "outline", size: "lg", className: "w-full" })}
          >
            Save and send it
            <ArrowRight className="rtl:rotate-180" />
          </a>
        </div>
        <p className="text-muted-foreground text-sm leading-6">
          Download PDF opens your browser's print window: choose “Save as PDF”. To email it with a
          Pay now link, send reminders and keep it in your books,{" "}
          <a href={INVOICING_SIGN_UP_URL} className="font-medium text-primary hover:underline">
            create a free account
          </a>
          . No card needed. Your draft stays in this browser only.
        </p>
      </div>
    </div>
  );
}

const INPUT =
  "h-10 w-full rounded-lg border border-input bg-card px-3 text-sm shadow-xs outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30";

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid content-start gap-4">
      <h2 className="font-semibold text-lg tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

function Field({
  label,
  htmlFor,
  hideLabel,
  children,
}: {
  label: string;
  htmlFor: string;
  hideLabel?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={htmlFor} className={cn("font-medium text-sm", hideLabel && "sr-only")}>
        {label}
      </label>
      {children}
    </div>
  );
}

function Party({
  ids,
  name,
  address,
  taxId,
  onName,
  onAddress,
  onTaxId,
  who,
}: {
  ids: { name: string; address: string; tax: string };
  name: string;
  address: string;
  taxId: string;
  onName: (v: string) => void;
  onAddress: (v: string) => void;
  onTaxId: (v: string) => void;
  who: string;
}) {
  return (
    <div className="grid gap-3">
      <Field label="Name" htmlFor={ids.name}>
        <input
          id={ids.name}
          value={name}
          placeholder={who}
          onChange={(e) => onName(e.target.value)}
          className={INPUT}
        />
      </Field>
      <Field label="Address" htmlFor={ids.address}>
        <textarea
          id={ids.address}
          rows={2}
          value={address}
          onChange={(e) => onAddress(e.target.value)}
          className={cn(INPUT, "h-auto py-2")}
        />
      </Field>
      <Field label="Tax number (optional)" htmlFor={ids.tax}>
        <input
          id={ids.tax}
          value={taxId}
          onChange={(e) => onTaxId(e.target.value)}
          className={INPUT}
        />
      </Field>
    </div>
  );
}
