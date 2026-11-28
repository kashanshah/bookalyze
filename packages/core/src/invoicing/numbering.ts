import {
  formatInvoiceNumber,
  type InvoiceNumbering,
  isValidInvoiceAffix,
} from "../commerce/invoices";
import { documentKindInfo, type InvoiceDocumentKind } from "./kinds";

/**
 * Each kind of document has its own running number (a series), printed with a prefix and suffix
 * the company picks: "INV-0001", "QUO-2026-0007". The number comes from a counter that never goes
 * backwards (`document_series`), so a number is never used twice, even after a draft is deleted.
 *
 * Invoices share their series with the order invoices made under Commerce, so a company has one
 * line of invoice numbers.
 */

export type SeriesSettings = InvoiceNumbering & { kind: InvoiceDocumentKind };

export function defaultSeries(kind: InvoiceDocumentKind): SeriesSettings {
  return { kind, prefix: documentKindInfo(kind).prefix, suffix: "" };
}

export function formatDocumentNumber(
  n: number,
  series: Pick<SeriesSettings, "prefix" | "suffix">,
  date?: string,
): string {
  return formatInvoiceNumber(n, series, date);
}

export function seriesProblem(series: Pick<SeriesSettings, "prefix" | "suffix">): string | null {
  if (!isValidInvoiceAffix(series.prefix)) {
    return "Use letters, numbers, spaces and . _ # / - only, with {YYYY}, {YY} or {MM}.";
  }
  if (!isValidInvoiceAffix(series.suffix)) {
    return "Use letters, numbers, spaces and . _ # / - only, with {YYYY}, {YY} or {MM}.";
  }
  return null;
}
