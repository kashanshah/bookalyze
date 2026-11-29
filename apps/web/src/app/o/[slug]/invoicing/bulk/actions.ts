"use server";

import { type BulkMapping, type BulkPlan, INVOICING_PRO_FEATURES } from "@bookalyze/core";
import { revalidatePath } from "next/cache";
import {
  getInvoicingContext,
  hasInvoicingPro,
  type InvoicingResult,
  needsPro,
} from "@/server/invoicing";
import {
  BULK_MAX_CSV_LENGTH,
  type BulkCreateInput,
  type BulkCreateResult,
  bulkCreateDocuments,
  planBulk,
} from "@/server/invoicing-bulk";

/**
 * Checks a bulk-invoicing CSV against the company's saved items, tax rates, custom fields and
 * defaults, and returns the documents it would make and every problem by file line. Changes
 * nothing.
 */
export async function checkBulkCsv(
  slug: string,
  csv: string,
  mapping: BulkMapping,
): Promise<InvoicingResult<{ plan: BulkPlan }>> {
  const ctx = await getInvoicingContext(slug);
  if (!hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.bulk))
    return needsPro(ctx, "Bulk invoicing", "csv");
  if (typeof csv !== "string" || csv.length > BULK_MAX_CSV_LENGTH) {
    return { ok: false, message: "The file is larger than 2 MB. Split it." };
  }
  const plan = await planBulk(ctx, csv, mapping ?? {});
  return { ok: true, plan };
}

/**
 * Makes some of a bulk-invoicing CSV's documents (by `keys`, about ten at a time): drafts, or
 * issued invoices, or issued and emailed with the saved message. Invoicing Pro. The CSV is checked
 * again on the server; documents with problems are never made.
 */
export async function createBulkDocuments(
  slug: string,
  input: BulkCreateInput,
): Promise<InvoicingResult<BulkCreateResult>> {
  const ctx = await getInvoicingContext(slug);
  const result = await bulkCreateDocuments(ctx, input);
  if (result.ok && result.results.some((r) => r.ok)) {
    revalidatePath(`/o/${slug}/invoicing`, "layout");
  }
  return result;
}
