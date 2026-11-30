"use client";

import { Check, CreditCard, Eye, Send } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { SAMPLES, TEMPLATES, type TemplateId } from "@/content/invoicing";
import { sampleDocument } from "@/lib/invoice";
import { renderPaperHtml } from "@/lib/invoice-render";
import { cn } from "@/lib/site";
import { InvoiceFrame } from "./invoice-frame";

const STAGES = [
  { label: "Draft", status: "draft", icon: null },
  { label: "Sent", status: "sent", icon: Send },
  { label: "Viewed", status: "viewed", icon: Eye },
  { label: "Paid", status: "paid", icon: Check },
] as const;

const ORDER = { id: "406-2281943-7710326", marketplace: "Amazon.ae" };

/**
 * The landing page's live invoice: pick a template and a country and the same invoice redraws,
 * with the country's tax and currency, while it goes from draft to paid. It's drawn by the app's
 * own renderer (core `renderDocumentHtml`), with core's exact maths. Before script runs it shows
 * the UAE tax invoice in Classic, paid.
 */
export function InvoiceLive({ compact }: { compact?: boolean }) {
  const [template, setTemplate] = useState<TemplateId>("classic");
  const [sampleId, setSampleId] = useState("uae");
  const [stage, setStage] = useState(STAGES.length - 1);
  const sample = SAMPLES.find((s) => s.id === sampleId) ?? SAMPLES[0];

  // Draft → Sent → Viewed → Paid, then again, unless the visitor prefers less motion.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setStage(0);
    const id = setInterval(() => setStage((s) => (s + 1) % STAGES.length), 1800);
    return () => clearInterval(id);
  }, []);

  const current = STAGES[stage] ?? STAGES[3];
  const html = useMemo(
    () =>
      sample
        ? renderPaperHtml(sampleDocument(sample), {
            template,
            status: current.status,
            order: template === "amazon" ? ORDER : undefined,
          })
        : "",
    [sample, template, current.status],
  );
  if (!sample) return null;
  const doc = sampleDocument(sample);
  const pick = (t: TemplateId) => {
    // Bilingual is for Arabic: show it on the UAE invoice.
    if (t === "bilingual") setSampleId("uae");
    setTemplate(t);
  };

  return (
    <div className="grid gap-4">
      <div className="relative">
        <div className="overflow-hidden rounded-2xl bg-card shadow-2xl shadow-primary/15 ring-1 ring-border">
          <div className="flex items-center gap-3 bg-sidebar px-4 py-2.5 text-xs">
            <span className="font-medium">{doc.number}</span>
            <span className="text-muted-foreground">
              {sample.title} · {sample.currency}
            </span>
            <ol className="ms-auto flex items-center gap-1" aria-label="Status">
              {STAGES.map((s, i) => (
                <li
                  key={s.label}
                  aria-current={i === stage ? "step" : undefined}
                  className={cn(
                    "rounded-full px-2 py-0.5 font-medium transition-colors duration-300",
                    i === stage
                      ? s.label === "Paid"
                        ? "bg-success/15 text-success"
                        : "bg-primary/12 text-primary"
                      : "text-muted-foreground/70 max-sm:hidden",
                  )}
                >
                  {s.label}
                </li>
              ))}
            </ol>
          </div>
          <div className="bg-muted/60 p-3 sm:p-5">
            <InvoiceFrame
              html={html}
              title={`${sample.title} ${doc.number}`}
              className="rounded-lg shadow-sm"
            />
          </div>
        </div>
        <PayNowCard paid={current.label === "Paid"} />
      </div>

      {compact ? null : (
        <div className="grid gap-3">
          <fieldset className="flex flex-wrap items-center gap-1.5">
            <legend className="sr-only">Template</legend>
            <span className="me-1 text-muted-foreground text-sm">Template</span>
            {TEMPLATES.map((t) => (
              <Chip
                key={t.id}
                name="live-template"
                checked={template === t.id}
                onChange={() => pick(t.id)}
              >
                {t.name}
              </Chip>
            ))}
          </fieldset>
          <fieldset className="flex flex-wrap items-center gap-1.5">
            <legend className="sr-only">Country</legend>
            <span className="me-1 text-muted-foreground text-sm">Country</span>
            {SAMPLES.map((s) => (
              <Chip
                key={s.id}
                name="live-country"
                checked={sampleId === s.id}
                onChange={() => {
                  setSampleId(s.id);
                  if (s.id !== "uae" && template === "bilingual") setTemplate("classic");
                }}
              >
                {s.label}
              </Chip>
            ))}
          </fieldset>
        </div>
      )}
    </div>
  );
}

/** A radio button that looks like a chip. */
export function Chip({
  name,
  checked,
  onChange,
  children,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  children: React.ReactNode;
}) {
  return (
    <label
      className={cn(
        "cursor-pointer select-none rounded-full px-3 py-1.5 font-medium text-sm transition-[background-color,color,transform] active:scale-95 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-primary/30",
        checked
          ? "bg-foreground text-background"
          : "bg-muted text-muted-foreground hover:bg-accent hover:text-accent-foreground",
      )}
    >
      <input type="radio" name={name} checked={checked} onChange={onChange} className="sr-only" />
      {children}
    </label>
  );
}

/** The customer's side: the hosted page's Pay now, floating beside the invoice. */
function PayNowCard({ paid }: { paid: boolean }) {
  return (
    <div
      aria-hidden="true"
      className="absolute -start-10 bottom-12 hidden w-56 rounded-xl bg-card p-3.5 shadow-xl ring-1 ring-border xl:block"
    >
      <p className="text-muted-foreground text-xs">What your customer sees</p>
      <div className="mt-2 grid [&>*]:col-start-1 [&>*]:row-start-1">
        <span
          className={cn(
            "flex items-center justify-center gap-2 rounded-lg bg-primary px-3 py-2 font-medium text-primary-foreground text-sm transition-opacity duration-300",
            paid && "opacity-0",
          )}
        >
          <CreditCard className="size-4" />
          Pay now
        </span>
        <span
          className={cn(
            "flex items-center justify-center gap-2 rounded-lg bg-success/15 px-3 py-2 font-medium text-sm text-success transition-opacity duration-300",
            !paid && "opacity-0",
          )}
        >
          <Check className="size-4" />
          Paid, thank you
        </span>
      </div>
    </div>
  );
}
