import { BUILTIN_TEMPLATE_NAMES, INVOICE_DOCUMENT_KINDS, LINE_TYPES } from "@bookalyze/core";
import { z } from "zod";

/**
 * An unsaved document, as the editor sends it for a preview or a draft PDF. Nothing here is saved;
 * the server only fills in the company, customer, tax rates and template and renders it.
 */

const decimal = z
  .string()
  .trim()
  .regex(/^-?\d{1,16}(\.\d{1,4})?$/, "Use a number with up to 4 decimals.");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date as YYYY-MM-DD.");
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);
const uuid = z.uuid();
const discount = z
  .object({ kind: z.enum(["percent", "amount"]), value: decimal })
  .nullish()
  .transform((v) => v ?? null);

export const previewLineSchema = z.object({
  type: z.enum(LINE_TYPES),
  description: z.string().max(4000).default(""),
  quantity: decimal.default("1"),
  unit: text(40),
  unitPrice: decimal.default("0"),
  discount,
  taxRateIds: z.array(uuid).max(5).default([]),
  data: z
    .object({
      sku: text(80),
      hsCode: text(40),
      origin: text(80),
      weight: text(40),
    })
    .partial()
    .nullish(),
});

export const previewDocumentSchema = z.object({
  kind: z.enum(INVOICE_DOCUMENT_KINDS),
  currency: z.string().regex(/^[A-Z]{3}$/, "Use a 3-letter currency code."),
  issueDate: isoDate,
  dueDate: isoDate.nullish().transform((v) => v ?? null),
  expiryDate: isoDate.nullish().transform((v) => v ?? null),
  terms: text(40),
  taxMode: z.enum(["exclusive", "inclusive"]).default("exclusive"),
  title: text(120),
  reference: text(200),
  poNumber: text(100),
  notes: text(4000),
  footer: text(2000),
  discount,
  shipping: decimal.nullish().transform((v) => v ?? null),
  shippingTaxRateIds: z.array(uuid).max(5).default([]),
  contactId: uuid.nullish().transform((v) => v ?? null),
  shipTo: z
    .object({ name: z.string().trim().min(1).max(200), address: text(1000) })
    .nullish()
    .transform((v) => v ?? null),
  builtinTemplate: z
    .enum(BUILTIN_TEMPLATE_NAMES)
    .nullish()
    .transform((v) => v ?? null),
  templateId: uuid.nullish().transform((v) => v ?? null),
  lines: z.array(previewLineSchema).max(500),
  /** "html" for the live preview, "pdf" for a draft PDF. */
  format: z.enum(["html", "pdf"]).default("html"),
});

export type PreviewDocument = z.infer<typeof previewDocumentSchema>;
