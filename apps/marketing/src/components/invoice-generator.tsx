"use client";

import { track } from "@vercel/analytics";
import { ArrowRight, Download, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { SAMPLES, TEMPLATES, type TemplateId } from "@/content/invoicing";
import { googleEvent } from "@/lib/ga";
import {
  GENERATOR_ACCENTS as ACCENTS,
  type GeneratorDraft as Draft,
  draftDocument,
  draftFrom,
  type PaperLine,
  upgradeDraft,
} from "@/lib/invoice";
import { renderPaperHtml } from "@/lib/invoice-render";
import { siteEvent } from "@/lib/posthog";
import { cn, INVOICING_SIGN_UP_URL } from "@/lib/site";
import { buttonClass } from "./button";
import { InvoiceFrame, type InvoiceFrameHandle } from "./invoice-frame";
import { Chip } from "./invoice-live";

/**
 * The free invoice generator (/tools/invoice-generator): fill in the form and the invoice redraws
 * as you type, drawn by the app's own renderer (core `renderDocumentHtml`) with core's exact
 * totals, "Made with Bookalyze" on unless the visitor turns it off. "Download PDF" prints just the invoice's frame (the
 * browser's Save as PDF). Nothing is sent anywhere: a draft is kept in this browser only.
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
      if (saved) return upgradeDraft({ ...d, ...saved });
      const issue = today();
      return { ...d, issueDate: issue, dueDate: plusDays(issue, 30) };
    });
    setReady(true);
  }, [storageKey]);

  useEffect(() => {
    if (ready) save(storageKey, draft);
  }, [draft, ready, storageKey]);

  // "Started" once per visit, at the first change after the draft (or a fresh one) is loaded.
  const baseline = useRef<Draft | "counted" | null>(null);
  useEffect(() => {
    if (!ready || baseline.current === "counted") return;
    if (baseline.current === null) {
      baseline.current = draft;
      return;
    }
    if (baseline.current !== draft) {
      baseline.current = "counted";
      generatorEvent("invoice_generator_started", { template: draft.template });
    }
  }, [draft, ready]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const setLine = (i: number, patch: Partial<PaperLine>) =>
    setDraft((d) => ({ ...d, lines: d.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));

  const html = useMemo(
    () =>
      renderPaperHtml(draftDocument(draft), {
        template: draft.template,
        accent: draft.accent,
        badge: !draft.hideBadge,
      }),
    [draft],
  );
  const paper = useRef<InvoiceFrameHandle>(null);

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
          <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={!draft.hideBadge}
              onChange={(e) => set("hideBadge", !e.target.checked)}
              className="size-4 cursor-pointer rounded accent-primary"
            />
            Show “Made with Bookalyze” at the bottom
          </label>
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
        <div className="overflow-hidden rounded-2xl bg-muted p-3 sm:p-5">
          <InvoiceFrame
            ref={paper}
            html={html}
            title="Your invoice"
            className="rounded-md shadow-sm"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              generatorEvent("invoice_generator_downloaded", {
                template: draft.template,
                lines: String(draft.lines.length),
              });
              paper.current?.print();
            }}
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
          . No card required. Your draft stays in this browser only.
        </p>
      </div>
    </div>
  );
}

const INPUT =
  "h-10 w-full rounded-lg border border-input bg-card px-3 text-sm shadow-xs outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30";

/**
 * Counted in PostHog, Google Analytics and Vercel Analytics, like "Start free" (growth.tsx).
 * What kind of invoice only: never what's typed into it.
 */
function generatorEvent(name: string, properties: Record<string, string>) {
  const props = { ...properties, page: window.location.pathname };
  track(name, props);
  siteEvent(name, props);
  googleEvent(name, props);
}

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
