import { Check, CreditCard, Download, Eye, Lock } from "lucide-react";
import { SAMPLES } from "@/content/invoicing";
import { formatMoney, paperTotals, sampleDocument } from "@/lib/invoice";
import { InvoiceLive } from "./invoice-live";
import { InvoicePaper } from "./invoice-paper";
import { timing } from "./previews";

/*
 * Pictures of Invoicing for the feature pages, Home and Features. Made-up companies and amounts,
 * drawn with the same invoice as the landing page. Decorative: screen readers skip them.
 */

const UAE = SAMPLES[0];
const CANADA = SAMPLES.find((s) => s.id === "canada") ?? SAMPLES[0];

/** The landing page's invoice, going from draft to paid, without the pickers. */
export function InvoiceLivePreview() {
  return (
    <div aria-hidden="true">
      <InvoiceLive compact />
    </div>
  );
}

/** Three templates fanned out: Bilingual, Modern and Bold. */
export function TemplatesPreview() {
  if (!UAE) return null;
  const doc = sampleDocument(UAE);
  const fan = [
    { template: "bold", accent: "oklch(0.55 0.17 30)", className: "-rotate-6 translate-x-[8%]" },
    { template: "modern", accent: "oklch(0.45 0.09 200)", className: "rotate-3 -translate-x-[6%]" },
    { template: "bilingual", accent: "oklch(0.51 0.18 275)", className: "" },
  ] as const;
  return (
    <div
      aria-hidden="true"
      className="grid select-none rounded-2xl bg-muted p-6 sm:p-10 [&>*]:col-start-1 [&>*]:row-start-1"
    >
      {fan.map((f) => (
        <div
          key={f.template}
          className={`mx-auto w-[78%] overflow-hidden rounded-lg shadow-xl ${f.className}`}
        >
          <InvoicePaper
            doc={doc}
            template={f.template}
            accent={f.accent}
            style={{ fontSize: "clamp(4px, 1.1vw, 7px)" }}
          />
        </div>
      ))}
    </div>
  );
}

/** The customer's side: the invoice's own page with Pay now, then paid. */
export function PayNowPreview() {
  if (!CANADA) return null;
  const doc = sampleDocument(CANADA);
  const totals = paperTotals(doc);
  const total = formatMoney(totals.total, doc.currency);
  return (
    <div
      aria-hidden="true"
      className="select-none overflow-hidden rounded-2xl bg-card text-start shadow-2xl shadow-primary/10 ring-1 ring-border"
    >
      <div className="flex items-center gap-2 bg-sidebar px-4 py-2.5 text-muted-foreground text-xs">
        <Lock className="size-3" />
        <span className="truncate">Your invoice from {doc.from.name}</span>
      </div>
      <div className="grid gap-5 p-5 sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div className="grid gap-1">
            <p className="text-muted-foreground text-xs">{doc.from.name}</p>
            <p className="font-semibold text-lg">Invoice {doc.number}</p>
            <p className="text-muted-foreground text-xs">Due 29 Dec 2026</p>
          </div>
          <p className="text-end">
            <span className="block text-muted-foreground text-xs">Amount due</span>
            <span className="font-semibold text-2xl tabular-nums tracking-tight">{total}</span>
          </p>
        </div>
        <div className="grid gap-1.5 rounded-xl bg-muted/70 p-4 text-sm">
          {doc.lines.map((l, i) => (
            <p key={l.description} className="flex justify-between gap-3">
              <span className="truncate">{l.description}</span>
              <span className="tabular-nums">
                {formatMoney(totals.lines[i]?.amount ?? "0", doc.currency)}
              </span>
            </p>
          ))}
          <p className="flex justify-between gap-3 text-muted-foreground">
            <span>HST 13%</span>
            <span className="tabular-nums">{formatMoney(totals.taxTotal, doc.currency)}</span>
          </p>
        </div>
        <div className="grid [&>*]:col-start-1 [&>*]:row-start-1">
          <span
            className="anim-swap-out flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 font-medium text-primary-foreground text-sm"
            style={timing(1, 7)}
          >
            <CreditCard className="size-4" />
            Pay {total}
          </span>
          <span
            className="anim-swap-in flex items-center justify-center gap-2 rounded-lg bg-success/12 px-4 py-2.5 font-medium text-sm text-success"
            style={timing(1, 7)}
          >
            <Check className="size-4" />
            Paid. A receipt is on its way.
          </span>
        </div>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground text-xs">
          <span className="inline-flex items-center gap-1.5">
            <Download className="size-3.5" />
            Download PDF
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Eye className="size-3.5" />
            Viewed today
          </span>
          <span className="ms-auto">Made with Bookalyze</span>
        </p>
      </div>
    </div>
  );
}
