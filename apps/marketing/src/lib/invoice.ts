import { computeTotals, type DocumentTotals, isDecimal, minorUnits } from "@bookalyze/core";
import type { InvoiceSample, TemplateId } from "../content/invoicing";

/**
 * A document as the site draws it: the landing page's samples and the free generator. Totals come
 * from core's `computeTotals`, the same exact maths the app uses, so the numbers always add up.
 * The generator and the /invoicing hero draw it with the app's renderer (`invoice-render.ts`);
 * the template gallery's thumbnails still use `components/invoice-paper.tsx`.
 */
export type PaperLine = { description: string; quantity: string; unitPrice: string };

export type PaperDocument = {
  title: string;
  arabicTitle?: string;
  number: string;
  issueDate: string;
  dueDate?: string;
  currency: string;
  from: { name: string; lines: readonly string[]; taxId?: string };
  to: { name: string; lines: readonly string[]; taxId?: string };
  tax: { name: string; rate: string } | null;
  lines: readonly PaperLine[];
  notes?: string;
  /** "Paid", "Sent"…: a stamp on the page, when there's one to show. */
  status?: string;
};

/** A number typed by a person, or "0" when it isn't one yet (an empty field, "1.2.3"). */
export function cleanNumber(value: string, maxDecimals = 4): string {
  const v = value.trim().replace(/,/g, "");
  if (!v || !isDecimal(v)) return "0";
  const [whole, fraction = ""] = v.split(".");
  return fraction ? `${whole || "0"}.${fraction.slice(0, maxDecimals)}` : whole || "0";
}

export function paperTotals(doc: PaperDocument): DocumentTotals {
  const taxes =
    doc.tax && cleanNumber(doc.tax.rate) !== "0"
      ? [{ id: "tax", name: doc.tax.name, rate: cleanNumber(doc.tax.rate) }]
      : [];
  return computeTotals({
    currency: doc.currency,
    taxMode: "exclusive",
    lines: doc.lines.map((l) => ({
      type: "item" as const,
      quantity: cleanNumber(l.quantity),
      unitPrice: cleanNumber(l.unitPrice),
      taxes,
    })),
  });
}

const SYMBOLS: Record<string, string> = { USD: "$", CAD: "CA$", GBP: "£", EUR: "€", AUD: "A$" };

/**
 * An exact decimal string as money: "AED 4,452.75", "$1,250.00". String work only, never Number,
 * so nothing is rounded twice.
 */
export function formatMoney(amount: string, currency: string): string {
  const decimals = minorUnits(currency);
  const negative = amount.startsWith("-");
  const [whole = "0", fraction = ""] = amount.replace(/^-/, "").split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const digits = decimals > 0 ? `.${fraction.padEnd(decimals, "0").slice(0, decimals)}` : "";
  const symbol = SYMBOLS[currency];
  const body = symbol ? `${symbol}${grouped}${digits}` : `${currency} ${grouped}${digits}`;
  return negative ? `−${body}` : body;
}

/** "2026-11-29" → "29 Nov 2026", without time zones getting involved. */
export function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
  return `${Number(m[3])} ${months[Number(m[2]) - 1] ?? ""} ${m[1]}`;
}

/** One sample as a document, numbered and dated like a real one. */
export function sampleDocument(sample: InvoiceSample, status?: string): PaperDocument {
  return {
    title: sample.title,
    arabicTitle: sample.arabicTitle,
    number: "INV-2026-0142",
    issueDate: "2026-11-29",
    dueDate: "2026-12-29",
    currency: sample.currency,
    from: sample.from,
    to: sample.to,
    tax: sample.tax,
    lines: sample.lines,
    notes: sample.notes,
    status,
  };
}

/** The generator's accent colours, as hex: the renderer takes the company's accent that way. */
export const GENERATOR_ACCENTS = [
  { name: "Indigo", value: "#4F46E5" },
  { name: "Teal", value: "#0E6670" },
  { name: "Green", value: "#19694C" },
  { name: "Coral", value: "#C8432F" },
  { name: "Charcoal", value: "#2B2A35" },
] as const;

/** The free generator's form, as kept in the browser. */
export type GeneratorDraft = {
  template: TemplateId;
  accent: string;
  /** Leave "Made with Bookalyze" off the invoice. Optional: drafts saved before it show the line. */
  hideBadge?: boolean;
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

/** The generator's form filled in from a sample, undated (the browser dates it). */
export function draftFrom(sample: InvoiceSample, template: TemplateId): GeneratorDraft {
  return {
    template,
    accent: GENERATOR_ACCENTS[0].value,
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

/**
 * A draft saved by an earlier version, made safe: accents were oklch() colours before the
 * generator drew with the app's renderer, which only takes hex.
 */
export function upgradeDraft(draft: GeneratorDraft): GeneratorDraft {
  return GENERATOR_ACCENTS.some((a) => a.value === draft.accent)
    ? draft
    : { ...draft, accent: GENERATOR_ACCENTS[0].value };
}

/** The generator's form as a document. */
export function draftDocument(draft: GeneratorDraft): PaperDocument {
  return {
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
}
