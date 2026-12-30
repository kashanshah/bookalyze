import {
  applyLineNa,
  BUILTIN_TEMPLATE_NAMES,
  INVOICE_DOCUMENT_KINDS,
  LINE_NA_COLUMNS,
  LINE_TYPES,
  lineNaColumns,
  PAYMENT_TERMS,
  parseDecimal,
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

/** Custom field values by key: `{ project_code: "PRJ-118" }`. */
const customFieldValues = z
  .record(
    z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, "Unknown field."),
    z.string().max(500, "Keep it under 500 characters."),
  )
  .nullish()
  .transform((v) => v ?? {});

/** Deposits and milestones (Invoicing Pro): amounts are worked out on the server. */
export const scheduleSchema = z
  .array(
    z.object({
      label: z.string().trim().min(1, "Name each payment.").max(80),
      kind: z.enum(["percent", "amount"]),
      value: positive,
      dueDate: isoDate,
    }),
  )
  .max(12, "At most 12 payments.")
  .nullish()
  .transform((v) => v ?? []);

/**
 * The early-payment discount on one document (Invoicing Pro): the company's default, none, or
 * its own terms. Percent and days are checked on the server against the limits in core.
 */
export const earlyDiscountInputSchema = z
  .object({
    mode: z.enum(["default", "off", "custom"]),
    percent: z.string().trim().max(10).default(""),
    days: z.string().trim().max(5).default(""),
  })
  .nullish()
  .transform((v) => v ?? { mode: "default" as const, percent: "", days: "" });

/** The company's default early-payment discount (Settings, Invoicing Pro); off when not enabled. */
export const earlyDiscountSettingsSchema = z.object({
  enabled: z.boolean(),
  percent: z.string().trim().max(10).default(""),
  days: z.string().trim().max(5).default(""),
});

export const documentLineSchema = z
  .object({
    type: z.enum(LINE_TYPES),
    itemId: optionalUuid,
    description: z.string().max(4000, "Keep a line under 4,000 characters.").default(""),
    quantity: decimal.default("1"),
    unit: text(40),
    unitPrice: decimal.default("0"),
    discount,
    taxRateIds: z.array(z.uuid()).max(5, "At most 5 taxes on a line.").default([]),
    accountId: optionalUuid,
    /** Line custom field values by key (Invoicing Pro); checked against Settings on the server. */
    customFields: customFieldValues,
    data: z
      .object({
        sku: text(80),
        hsCode: text(40),
        origin: text(80),
        weight: text(40),
        /** Columns that don't apply and print "N/A" (core `line-na.ts`). */
        na: z.array(z.enum(LINE_NA_COLUMNS)).max(LINE_NA_COLUMNS.length),
        /** On a repeating invoice: only on the schedule's first invoice (a setup fee, say). */
        firstOnly: z.boolean(),
      })
      .partial()
      .nullish()
      .transform((v) => v ?? {}),
  })
  // N/A columns set the numbers they stand for (quantity 1, price 0, no discount, no tax).
  .transform((line) => {
    const na = lineNaColumns(line.data);
    return applyLineNa({ ...line, data: { ...line.data, na } }, na);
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
    customFields: customFieldValues,
    schedule: scheduleSchema,
    earlyDiscount: earlyDiscountInputSchema,
    /**
     * Invoices: repeat it on a schedule when it's issued, as a recurring invoice or a
     * subscription, with this invoice as the first one.
     */
    repeat: z
      .object({
        collection: z.enum(["invoice", "subscription"]),
        frequency: z.enum(["week", "month", "quarter", "year"]),
        every: z.coerce.number().int().min(1, "At least 1.").max(52, "At most 52."),
        end: z.enum(["never", "after", "on"]).default("never"),
        count: z.coerce
          .number()
          .int()
          .min(1)
          .max(500)
          .nullish()
          .transform((v) => v ?? null),
        endsOn: isoDate.nullish().transform((v) => v ?? null),
        cancelPolicy: z.enum(["anytime", "end_of_term"]).default("anytime"),
      })
      .nullish()
      .transform((v) => v ?? null),
    /** Pay now on this document (on unless turned off; only shows once Stripe is connected). */
    payNow: z
      .boolean()
      .nullish()
      .transform((v) => v ?? true),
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
    const r = value.repeat;
    if (r) {
      if (r.end === "after" && !r.count) {
        ctx.addIssue({ code: "custom", path: ["repeat", "count"], message: "How many invoices?" });
      }
      if (r.end === "on" && (!r.endsOn || r.endsOn < value.issueDate)) {
        ctx.addIssue({
          code: "custom",
          path: ["repeat", "endsOn"],
          message: "Choose an end date on or after this invoice's date.",
        });
      }
      if (r.collection === "subscription" && r.end === "after" && r.count === 1) {
        ctx.addIssue({
          code: "custom",
          path: ["repeat", "count"],
          message: "A subscription needs at least 2 invoices.",
        });
      }
      if (
        r.collection === "subscription" &&
        r.cancelPolicy === "end_of_term" &&
        r.end === "never"
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["repeat", "end"],
          message: "A subscription that can't be cancelled needs an end.",
        });
      }
      if (r.collection === "subscription" && !value.payNow) {
        ctx.addIssue({
          code: "custom",
          path: ["repeat", "collection"],
          message: "Subscriptions are paid by card: turn Pay now on.",
        });
      }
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

/** Money paid back outside Stripe: a payment refunded, or a credit note's unused credit. */
export const refundInputSchema = z.object({
  /** The payment refunded (invoices); left out for a credit note's credit. */
  paymentId: optionalUuid,
  amount: positive,
  paidOn: isoDate,
  method: z.enum(["bank_transfer", "card", "cash", "cheque", "other"]),
  accountId: z.uuid("Choose the bank or cash account the money left."),
  reference: text(200),
  notes: text(1000),
});

export type RefundInput = z.input<typeof refundInputSchema>;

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

export const quickCustomerSchema = z
  .object({
    name: z.string().trim().min(1, "Enter the customer's name.").max(200),
    /** Person or business; a business can have a contact person, printed "Attn: …". */
    kind: z.enum(["person", "business"]).nullish(),
    contactName: text(200),
    email: z
      .union([z.email("Enter an email like name@company.com."), z.literal("")])
      .nullish()
      .transform((v) => v || null),
    address: text(1000),
    taxNumber: text(60),
  })
  .transform((v) => ({
    ...v,
    kind: v.kind ?? null,
    contactName: v.kind === "business" ? v.contactName : null,
  }));

export type QuickCustomerInput = z.input<typeof quickCustomerSchema>;

/** Field errors from a failed parse, keyed by path ("lines.2.unitPrice"). */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues)
    out[issue.path.map(String).join(".") || "form"] ??= issue.message;
  return out;
}

// ---------------------------------------------------------------------------------------------
// Sending (PR 4)

const emailList = (max: number, what: string) =>
  z
    .array(z.string().trim().toLowerCase().pipe(z.email("Enter an email like name@company.com.")))
    .max(max, `At most ${max} ${what}.`);

/** Emailing a document: who to, what it says, and whether the PDF goes with it. */
export const sendDocumentSchema = z.object({
  to: emailList(10, "recipients").min(1, "Add who it goes to."),
  cc: emailList(10, "copies").default([]),
  subject: z.string().trim().min(1, "Write a subject.").max(200, "Keep it under 200 characters."),
  message: z
    .string()
    .trim()
    .min(1, "Write a short message.")
    .max(5000, "Keep it under 5,000 characters."),
  attachPdf: z.boolean().default(true),
  /** Files on the document to attach as well (its attachments). */
  attachmentIds: z.array(z.uuid()).max(10).default([]),
  copyMe: z.boolean().default(false),
});
export type SendDocumentInput = z.input<typeof sendDocumentSchema>;

export const RECURRING_FREQUENCY_VALUES = ["week", "month", "quarter", "year"] as const;

/** A recurring schedule: what it bills (a document or a preset), how often and until when. */
export const recurringInputSchema = z
  .object({
    name: z.string().trim().min(1, "Give the schedule a name.").max(120),
    contactId: z.uuid("Choose the customer."),
    /** Copy this document's lines, terms and notes (new schedules, or to change what it bills). */
    sourceDocumentId: optionalUuid,
    presetId: optionalUuid,
    frequency: z.enum(RECURRING_FREQUENCY_VALUES),
    every: z.coerce.number().int().min(1, "At least 1.").max(52, "At most 52.").default(1),
    startsOn: isoDate,
    end: z.enum(["never", "after", "on"]).default("never"),
    count: z.coerce.number().int().min(1, "At least 1.").max(500, "At most 500.").nullish(),
    endsOn: isoDate.nullish().or(z.literal("").transform(() => null)),
    autoSend: z.boolean().default(true),
    /** `subscription`: the customer subscribes once and each invoice is paid with their card. */
    collection: z.enum(["invoice", "subscription"]).default("invoice"),
    /** A subscription's terms: cancel any time, or not before it ends. */
    cancelPolicy: z.enum(["anytime", "end_of_term"]).default("anytime"),
    /**
     * A new subscription from an open invoice: that invoice is its first one (the customer
     * subscribes on its page) and the schedule carries on from the next date.
     */
    firstInvoice: z.boolean().default(false),
  })
  .superRefine((v, ctx) => {
    if (v.firstInvoice && !v.sourceDocumentId) {
      ctx.addIssue({
        code: "custom",
        path: ["sourceDocumentId"],
        message: "Only a schedule made from an invoice can start with that invoice.",
      });
    }
    if (v.collection === "subscription" && v.cancelPolicy === "end_of_term" && v.end === "never") {
      ctx.addIssue({
        code: "custom",
        path: ["end"],
        message:
          "A subscription that can't be cancelled needs an end: a number of invoices or a date.",
      });
    }
    if (v.collection === "subscription" && v.end === "after" && v.count === 1) {
      ctx.addIssue({
        code: "custom",
        path: ["count"],
        message: "A subscription needs at least 2 invoices. For one, send a single invoice.",
      });
    }
    if (v.end === "after" && !v.count) {
      ctx.addIssue({ code: "custom", path: ["count"], message: "How many invoices?" });
    }
    if (v.end === "on") {
      if (!v.endsOn)
        ctx.addIssue({ code: "custom", path: ["endsOn"], message: "Choose the last day." });
      else if (v.endsOn < v.startsOn) {
        ctx.addIssue({ code: "custom", path: ["endsOn"], message: "End after the start date." });
      }
    }
  });
export type RecurringInput = z.input<typeof recurringInputSchema>;

/** A customer statement: who, which period and currency. */
export const statementInputSchema = z
  .object({
    contactId: z.uuid("Choose the customer."),
    from: isoDate,
    to: isoDate,
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/, "Use a currency code like CAD.")
      .nullish()
      .transform((v) => v || null),
  })
  .refine((v) => v.from <= v.to, { path: ["to"], message: "End on or after the start date." });
export type StatementInput = z.input<typeof statementInputSchema>;

export const sendStatementSchema = z.object({
  to: emailList(10, "recipients").min(1, "Add who it goes to."),
  message: text(5000),
});

const reminderDay = z.coerce
  .number()
  .int()
  .min(-7, "At most 7 days before.")
  .max(90, "At most 90 days after.");

/** Reminders, late fees, saved emails and "send me a copy" (Settings → Sending). */
export const sendingSettingsSchema = z.object({
  remindersEnabled: z.boolean(),
  reminderDays: z.array(reminderDay).max(8, "At most 8 reminders.").default([-3, 1, 7, 14]),
  /** After the last reminder, keep reminding every so many days until it's paid (Pro). */
  reminderRepeatDays: z.coerce
    .number()
    .int()
    .min(3, "At least every 3 days.")
    .max(90, "At most every 90 days.")
    .nullish()
    .transform((v) => v ?? null),
  copyMe: z.boolean().default(false),
  lateFee: z
    .object({
      kind: z.enum(["percent", "amount"]),
      value: positive.refine((v) => parseDecimal(v) > 0n, "More than 0."),
      afterDays: z.coerce.number().int().min(0).max(365),
      repeat: z.enum(["once", "monthly"]),
    })
    .refine((v) => v.kind !== "percent" || parseDecimal(v.value) <= parseDecimal("100"), {
      path: ["value"],
      message: "At most 100%.",
    })
    .nullish()
    .transform((v) => v ?? null),
  emailTemplates: z
    .record(
      z.string().max(40),
      z.object({
        subject: z.string().trim().max(200, "Keep it under 200 characters."),
        body: z.string().trim().max(5000, "Keep it under 5,000 characters."),
      }),
    )
    .default({}),
});
export type SendingSettingsInput = z.input<typeof sendingSettingsSchema>;
