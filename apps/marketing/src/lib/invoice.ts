import { computeTotals, type DocumentTotals, isDecimal, minorUnits } from "@bookalyze/core";
import type { InvoiceSample } from "../content/invoicing";

/**
 * A document as the site draws it: the landing page's samples and the free generator. Totals come
 * from core's `computeTotals`, the same exact maths the app uses, so the numbers always add up.
 * When the app's renderer (core `renderDocumentHtml`, Invoicing PR 2) lands, the generator should
 * draw with it instead of `components/invoice-paper.tsx`.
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
