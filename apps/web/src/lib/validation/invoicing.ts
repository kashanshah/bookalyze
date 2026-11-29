import {
  BUILTIN_TEMPLATE_NAMES,
  INVOICE_DOCUMENT_KINDS,
  LINE_TYPES,
  PAYMENT_TERMS,
} from "@bookalyze/core";
import { z } from "zod";

/**
 * What the Invoicing screens (and the API) send: a document from the editor, a payment, a saved
 * item, a preset and the settings. The server works totals out again; nothing here is trusted
 * beyond its shape.
 */

const decimal = z
  .string()
  .trim()
  .regex(/^-?\d{1,16}(\.\d{1,4})?$/, "Use a number with up to 4 decimals.");
const positive = z
  .string()
  .trim()
  .regex(/^\d{1,15}(\.\d{1,4})?$/, "Use a plain number like 1250.00.");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-11-30.");
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters.`)
    .nullish()
    .transform((v) => v || null);
const optionalUuid = z
  .union([z.uuid(), z.literal("")])
  .nullish()
  .transform((v) => v || null);
const discount = z
  .object({ kind: z.enum(["percent", "amount"]), value: decimal })
  .nullish()
  .transform((v) => (v && v.value !== "" && !/^-?0*(\.0*)?$/.test(v.value) ? v : null));

export const documentLineSchema = z.object({
  type: z.enum(LINE_TYPES),
  itemId: optionalUuid,
  description: z.string().max(4000, "Keep a line under 4,000 characters.").default(""),
  quantity: decimal.default("1"),
  unit: text(40),
  unitPrice: decimal.default("0"),
  discount,
  taxRateIds: z.array(z.uuid()).max(5, "At most 5 taxes on a line.").default([]),
  accountId: optionalUuid,
  data: z
    .object({
      sku: text(80),
      hsCode: text(40),
      origin: text(80),
      weight: text(40),
    })
    .partial()
    .nullish()
    .transform((v) => v ?? {}),
});

export type DocumentLineInput = z.input<typeof documentLineSchema>;

const partySchema = z
  .object({ name: z.string().trim().min(1).max(200), address: text(1000) })
  .nullish()
  .transform((v) => v ?? null);

export const documentInputSchema = z
  .object({
    kind: z.enum(INVOICE_DOCUMENT_KINDS),
    contactId: optionalUuid,
    currency: z.string().regex(/^[A-Z]{3}$/, "Use a 3-letter currency code."),
    issueDate: isoDate,
    terms: z
      .enum(PAYMENT_TERMS)
      .nullish()
      .transform((v) => v ?? null),
    dueDate: isoDate.nullish().transform((v) => v || null),
    expiryDate: isoDate.nullish().transform((v) => v || null),
    taxMode: z.enum(["exclusive", "inclusive"]).default("exclusive"),
    title: text(120),
    reference: text(200),
    poNumber: text(100),
    notes: text(4000),
    footer: text(2000),
    discount,
    shipping: decimal.nullish().transform((v) => (v && !/^-?0*(\.0*)?$/.test(v) ? v : null)),
    shippingTaxRateIds: z.array(z.uuid()).max(5).default([]),
    shipTo: partySchema,
    exportDetails: z
      .object({
        incoterms: text(20),
        originCountry: text(80),
        exportReason: text(200),
        grossWeight: text(40),
        packages: text(40),
      })
      .partial()
      .nullish()
      .transform((v) => v ?? null),
    builtinTemplate: z
      .enum(BUILTIN_TEMPLATE_NAMES)
      .nullish()
      .transform((v) => v ?? null),
    templateId: optionalUuid,
    lines: z.array(documentLineSchema).max(500, "At most 500 lines."),
  })
  .superRefine((value, ctx) => {
    if (value.dueDate && value.dueDate < value.issueDate) {
      ctx.addIssue({
        code: "custom",
        path: ["dueDate"],
        message: "The due date can't be before the issue date.",
      });
    }
    if (value.expiryDate && value.expiryDate < value.issueDate) {
      ctx.addIssue({
        code: "custom",
        path: ["expiryDate"],
        message: "The valid-until date can't be before the issue date.",
      });
    }
    if (value.builtinTemplate && value.templateId) {
      ctx.addIssue({ code: "custom", path: ["templateId"], message: "Choose one template." });
    }
  });

export type DocumentInput = z.input<typeof documentInputSchema>;
export type DocumentValues = z.output<typeof documentInputSchema>;

export const paymentInputSchema = z.object({
  amount: positive,
  paidOn: isoDate,
  method: z.enum(["bank_transfer", "card", "cash", "cheque", "other"]),
  accountId: z.uuid("Choose the bank or cash account it went into."),
  fxRate: z
    .string()
    .trim()
    .regex(/^\d{1,10}(\.\d{1,10})?$/, "Enter a rate like 1.3650.")
    .nullish()
    .or(z.literal(""))
    .transform((v) => v || null),
  reference: text(200),
  notes: text(1000),
});

export type PaymentInput = z.input<typeof paymentInputSchema>;

export const issueOptionsSchema = z.object({
  fxRate: z
    .string()
    .trim()
    .regex(/^\d{1,10}(\.\d{1,10})?$/, "Enter a rate like 1.3650.")
    .nullish()
    .or(z.literal(""))
    .transform((v) => v || null),
  /** Sales receipts: the account the money went into and how it was paid. */
  paidInto: z
    .object({
      accountId: z.uuid("Choose the bank or cash account it went into."),
      method: z.enum(["bank_transfer", "card", "cash", "cheque", "other"]).default("card"),
    })
    .nullish()
    .transform((v) => v ?? null),
});

export type IssueOptions = z.input<typeof issueOptionsSchema>;

export const voidInputSchema = z.object({
  reason: z.string().trim().min(3, "Say why, in a few words.").max(500),
});

export const itemInputSchema = z.object({
  name: z.string().trim().min(1, "Give it a name.").max(200),
  description: text(2000),
  kind: z.enum(["product", "service"]).default("service"),
  sku: text(80),
  unit: text(40),
  unitPrice: decimal,
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .nullish()
    .or(z.literal(""))
    .transform((v) => v || null),
  taxRateIds: z.array(z.uuid()).max(5).default([]),
  incomeAccountId: optionalUuid,
  productId: optionalUuid,
});

export type ItemInput = z.input<typeof itemInputSchema>;

export const presetInputSchema = z.object({
  name: z.string().trim().min(1, "Give the preset a name.").max(120),
  kind: z.enum(INVOICE_DOCUMENT_KINDS),
  data: z
    .object({
      contactId: optionalUuid,
      currency: z
        .string()
        .regex(/^[A-Z]{3}$/)
        .nullish(),
      terms: z.enum(PAYMENT_TERMS).nullish(),
      taxMode: z.enum(["exclusive", "inclusive"]).nullish(),
      title: text(120),
      reference: text(200),
      notes: text(4000),
      footer: text(2000),
      discount,
      shipping: decimal.nullish(),
      shippingTaxRateIds: z.array(z.uuid()).max(5).default([]),
      builtinTemplate: z.enum(BUILTIN_TEMPLATE_NAMES).nullish(),
      templateId: optionalUuid,
      lines: z.array(documentLineSchema).max(500).default([]),
    })
    .partial(),
});

export type PresetInput = z.input<typeof presetInputSchema>;
export type PresetData = z.output<typeof presetInputSchema>["data"];

export const settingsInputSchema = z.object({
  defaultTerms: z.enum(PAYMENT_TERMS),
  taxMode: z.enum(["exclusive", "inclusive"]),
  defaultNotes: text(4000),
  defaultFooter: text(2000),
  paymentInstructions: text(2000),
  incomeAccountId: optionalUuid,
  sellerEmail: z
    .union([z.email("Enter an email like billing@yourcompany.com."), z.literal("")])
    .nullish()
    .transform((v) => v || null),
  sellerPhone: text(60),
  sellerWebsite: text(200),
});

export type SettingsInput = z.input<typeof settingsInputSchema>;

export const seriesInputSchema = z.object({
  kind: z.enum(INVOICE_DOCUMENT_KINDS),
  prefix: z.string().max(30, "Keep it under 30 characters."),
  suffix: z.string().max(30, "Keep it under 30 characters.").default(""),
  nextNumber: z.coerce
    .number()
    .int("Use a whole number.")
    .min(1, "Start from 1 or more.")
    .max(99_999_999)
    .nullish(),
});

export type SeriesInput = z.input<typeof seriesInputSchema>;

export const defaultTemplateSchema = z.object({
  kind: z.enum(INVOICE_DOCUMENT_KINDS),
  template: z.union([z.enum(BUILTIN_TEMPLATE_NAMES), z.uuid()]),
});

export const quickCustomerSchema = z.object({
  name: z.string().trim().min(1, "Enter the customer's name.").max(200),
  email: z
    .union([z.email("Enter an email like name@company.com."), z.literal("")])
    .nullish()
    .transform((v) => v || null),
  address: text(1000),
  taxNumber: text(60),
});

export type QuickCustomerInput = z.input<typeof quickCustomerSchema>;

/** Field errors from a failed parse, keyed by path ("lines.2.unitPrice"). */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues)
    out[issue.path.map(String).join(".") || "form"] ??= issue.message;
  return out;
}
