import "server-only";
import {
  BUILTIN_TEMPLATE_INFO,
  BUILTIN_TEMPLATE_NAMES,
  DOCUMENT_STATUSES,
  INVOICE_DOCUMENT_KINDS,
  INVOICING_PRO_FEATURES,
} from "@bookalyze/core";
import {
  getDocument,
  getInvoicingSettings,
  listDocuments,
  listInvoiceItems,
  listPresets,
  listTemplates,
  relatedDocuments,
} from "@bookalyze/db";
import { z } from "zod";
import {
  archiveInvoiceItemAction,
  convertDocumentAction,
  createInvoiceAction,
  issueDocumentAction,
  recordInvoicePaymentAction,
  saveInvoiceItemAction,
  voidDocumentAction,
} from "@/app/o/[slug]/invoicing/actions";
import { nowIn } from "@/lib/dates";
import { inOrg } from "@/server/accounting";
import { getInvoicingContext, hasInvoicingPro, invoicingUpgradeUrl } from "@/server/invoicing";
import { defineOperation, notFoundError, unwrap } from "../core";
import { amount, boolish, company, id, isoDate, page } from "./shared";

const kind = z.enum(INVOICE_DOCUMENT_KINDS);
const rate = z
  .string()
  .trim()
  .regex(/^\d{1,10}(\.\d{1,10})?$/, "Use a rate like 1.3650.");

const pdfUrl = (origin: string, slug: string, documentId: string) =>
  `${origin}/api/o/${encodeURIComponent(slug)}/invoicing/documents/${documentId}/pdf`;

export const invoicingOperations = [
  defineOperation({
    name: "list_invoice_documents",
    title: "List invoices, quotes and other documents",
    description:
      "Documents made in Invoicing, newest first: invoices, quotes, credit notes, sales receipts, proformas, delivery notes and more. Each has its number (null while a draft), kind, status (draft, issued, sent, viewed, partly_paid, paid, accepted, declined, expired, converted, void), customer, currency, dates, total and amount paid. Filter by `kind`, `status`, `customerId`, issue dates, or `search` (number, reference, PO number or customer name); `overdue: true` lists unpaid invoices past their due date.",
    access: "read",
    http: "GET /companies/{company}/invoicing/documents",
    input: z.object({
      company,
      kind: kind.optional(),
      status: z.enum(DOCUMENT_STATUSES).optional(),
      overdue: boolish.optional(),
      customerId: z.uuid().optional(),
      search: z.string().max(100).optional(),
      from: isoDate("Issued on or after this day.").optional(),
      to: isoDate("Issued on or before this day.").optional(),
      ...page,
    }),
    run: async ({ input }) => {
      const ctx = await getInvoicingContext(input.company);
      const today = nowIn(ctx.profile.timezone).date;
      return inOrg(ctx, (tx) =>
        listDocuments(tx, {
          kinds: input.kind ? [input.kind] : undefined,
          statuses: input.status ? [input.status] : undefined,
          overdueOn: input.overdue ? today : undefined,
          contactId: input.customerId,
          search: input.search,
          from: input.from,
          to: input.to,
          limit: input.limit,
          offset: input.offset,
        }),
      );
    },
  }),

  defineOperation({
    name: "get_invoice_document",
    title: "Get an invoice or other document",
    description:
      "One document with its lines, totals, payments, history and related documents (the quote an invoice came from, credit notes against it), plus `pdfUrl`: GET it with the same API key to download the PDF. Issued documents print exactly as they were issued.",
    access: "read",
    http: "GET /companies/{company}/invoicing/documents/{documentId}",
    input: z.object({ company, documentId: id("document") }),
    run: async ({ input, origin }) => {
      const ctx = await getInvoicingContext(input.company);
      const result = await inOrg(ctx, async (tx) => {
        const doc = await getDocument(tx, input.documentId);
        if (!doc) return null;
        const related = await relatedDocuments(tx, doc.id);
        const { shareToken: _token, storageKey: _key, data: _data, ...rest } = doc;
        return { ...rest, related };
      });
      if (!result) throw notFoundError("document");
      return { ...result, pdfUrl: pdfUrl(origin, input.company, result.id) };
    },
  }),

  defineOperation({
    name: "create_invoice",
    title: "Create an invoice, quote or other document",
    description: [
      "Creates a document from names, the way you'd describe it: the customer by `name` or `email` (found, or added as a new customer), lines from saved items by `item` name (price, tax and account fill in) or as free text with `description`, `quantity` and `unitPrice`, tax rates by name in `taxes` (see list_tax_rates), and optionally a `preset` or `template` by name (list_invoice_presets, list_invoice_templates).",
      "Dates default to today and the company's payment terms; the currency to the customer's or the main currency.",
      "Saved as a draft unless `issue: true`, which numbers it and posts it to the books (give `fxRate` for a foreign currency if you know it; otherwise the day's published rate is used). A sales receipt issued at once also needs `paidIntoAccountId`.",
      "Returns the document's id, status and number.",
    ].join(" "),
    access: "write",
    module: "invoicing",
    http: "POST /companies/{company}/invoicing/documents",
    input: z.object({
      company,
      kind: kind.default("invoice"),
      customer: z.object({
        name: z.string().max(200).optional(),
        email: z.string().max(200).optional(),
        address: z.string().max(1000).optional().describe("For a new customer."),
      }),
      currency: z.string().length(3).optional(),
      issueDate: isoDate("The document's date (default today).").optional(),
      terms: z
        .string()
        .max(30)
        .optional()
        .describe("due_on_receipt, net_7, net_15, net_30, net_45, net_60 or net_90."),
      dueDate: isoDate("Overrides the terms.").optional(),
      expiryDate: isoDate("Quotes: valid until.").optional(),
      taxMode: z.enum(["exclusive", "inclusive"]).optional(),
      reference: z.string().max(200).optional(),
      poNumber: z.string().max(100).optional(),
      notes: z.string().max(4000).optional(),
      footer: z.string().max(2000).optional(),
      shipping: amount("Shipping charged, before tax.").optional(),
      preset: z.string().max(120).optional(),
      template: z.string().max(120).optional(),
      lines: z
        .array(
          z.object({
            item: z.string().max(200).optional().describe("A saved item's name."),
            description: z.string().max(4000).optional(),
            type: z
              .enum(["item", "service", "hours", "discount", "heading", "text", "subtotal"])
              .optional(),
            quantity: amount("Default 1.").optional(),
            unit: z.string().max(40).optional(),
            unitPrice: amount("Before tax unless taxMode is inclusive.").optional(),
            taxes: z.array(z.string().max(100)).max(5).optional().describe("Tax rate names."),
            discountPercent: amount("A line discount, e.g. 10.").optional(),
          }),
        )
        .max(500)
        .default([]),
      issue: z.boolean().default(false),
      fxRate: rate.optional(),
      paidIntoAccountId: z.uuid().optional(),
    }),
    run: async ({ input: { company: slug, ...value }, origin }) => {
      const created = unwrap(await createInvoiceAction(slug, value));
      return { ...created, pdfUrl: pdfUrl(origin, slug, created.id) };
    },
  }),

  defineOperation({
    name: "issue_document",
    title: "Issue a draft document",
    description:
      "Issues a draft: gives it the next number in its series, posts it to the books when its kind does (invoices, credit notes, sales receipts, debit notes), and freezes how it looks. `fxRate` for a foreign currency (default: the day's published rate). A sales receipt needs `paidIntoAccountId` (a bank or cash account from list_bank_accounts) and `method`. Refused, naming the field, when the books are closed for its date.",
    access: "write",
    module: "invoicing",
    http: "POST /companies/{company}/invoicing/documents/{documentId}/issue",
    input: z.object({
      company,
      documentId: id("document"),
      fxRate: rate.optional(),
      paidIntoAccountId: z.uuid().optional(),
      method: z.enum(["bank_transfer", "card", "cash", "cheque", "other"]).optional(),
    }),
    run: async ({ input }) =>
      unwrap(
        await issueDocumentAction(input.company, input.documentId, {
          fxRate: input.fxRate ?? null,
          paidInto: input.paidIntoAccountId
            ? { accountId: input.paidIntoAccountId, method: input.method ?? "card" }
            : null,
        }),
      ),
  }),

  defineOperation({
    name: "record_invoice_payment",
    title: "Record a payment on an invoice",
    description:
      "Records money received against an issued invoice: `amount` in the invoice's currency, `paidOn`, the bank or cash `accountId` it went into (list_bank_accounts) and `method`. Posts it to the books (debit the account, credit Accounts receivable) and marks the invoice partly paid or paid. `fxRate` for a foreign currency (default: that day's published rate). A payment can't be more than what's still owed.",
    access: "write",
    module: "invoicing",
    http: "POST /companies/{company}/invoicing/documents/{documentId}/payments",
    input: z.object({
      company,
      documentId: id("document"),
      amount: amount("How much was paid, in the invoice's currency."),
      paidOn: isoDate("The day it was paid."),
      accountId: id("bank or cash account"),
      method: z.enum(["bank_transfer", "card", "cash", "cheque", "other"]).default("bank_transfer"),
      fxRate: rate.optional(),
      reference: z.string().max(200).optional(),
      notes: z.string().max(1000).optional(),
    }),
    run: async ({ input: { company: slug, documentId, ...value } }) =>
      unwrap(await recordInvoicePaymentAction(slug, documentId, value)),
  }),

  defineOperation({
    name: "void_document",
    title: "Void an issued document",
    description:
      "Voids an issued document with a `reason`. Everything it posted to the books (and its payments) is reversed with dated reversing entries; the number stays used so the series has no gaps. Drafts are deleted in the app instead.",
    access: "write",
    module: "invoicing",
    destructive: true,
    http: "POST /companies/{company}/invoicing/documents/{documentId}/void",
    input: z.object({
      company,
      documentId: id("document"),
      reason: z.string().min(3).max(500).describe("Why, in a few words."),
    }),
    run: async ({ input }) =>
      unwrap(await voidDocumentAction(input.company, input.documentId, { reason: input.reason })),
  }),

  defineOperation({
    name: "convert_document",
    title: "Turn a document into another kind",
    description:
      "Makes a new draft from an issued document: a quote or proforma into an invoice, an invoice into a credit note, delivery note or receipt. Lines, customer and currency are copied and the two are linked. Returns the new draft's id; issue it with issue_document.",
    access: "write",
    module: "invoicing",
    http: "POST /companies/{company}/invoicing/documents/{documentId}/convert",
    input: z.object({ company, documentId: id("document"), to: kind }),
    run: async ({ input }) =>
      unwrap(await convertDocumentAction(input.company, input.documentId, input.to)),
  }),

  defineOperation({
    name: "list_invoice_items",
    title: "List saved items",
    description:
      "The company's catalog of things it sells: name, description, product or service, SKU, unit, price, currency, tax rate IDs, income account and linked Inventory product. Use an item's name on a create_invoice line.",
    access: "read",
    http: "GET /companies/{company}/invoicing/items",
    input: z.object({
      company,
      search: z.string().max(100).optional(),
      includeArchived: boolish.optional(),
    }),
    run: async ({ input }) => {
      const ctx = await getInvoicingContext(input.company);
      return inOrg(ctx, (tx) =>
        listInvoiceItems(tx, { search: input.search, includeArchived: input.includeArchived }),
      );
    },
  }),

  defineOperation({
    name: "save_invoice_item",
    title: "Add or change a saved item",
    description:
      "Adds an item to the catalog, or changes one when `itemId` is given (documents already made keep what they had). `archived: true` hides it from new documents; false brings it back.",
    access: "write",
    module: "invoicing",
    http: "POST /companies/{company}/invoicing/items",
    input: z.object({
      company,
      itemId: z.uuid().optional(),
      name: z.string().min(1).max(200),
      description: z.string().max(2000).optional(),
      kind: z.enum(["product", "service"]).default("service"),
      sku: z.string().max(80).optional(),
      unit: z.string().max(40).optional(),
      unitPrice: amount("The price, before tax."),
      currency: z.string().length(3).optional().describe("Default: any document's currency."),
      taxRateIds: z.array(z.uuid()).max(5).default([]),
      incomeAccountId: z.uuid().optional(),
      productId: z.uuid().optional().describe("An Inventory product to link."),
      archived: z.boolean().optional(),
    }),
    run: async ({ input: { company: slug, itemId, archived, ...value } }) => {
      const saved = unwrap(await saveInvoiceItemAction(slug, value, itemId ?? null));
      if (archived !== undefined) {
        unwrap(await archiveInvoiceItemAction(slug, saved.id, archived));
      }
      return saved;
    },
  }),

  defineOperation({
    name: "list_invoice_presets",
    title: "List document presets",
    description:
      "Saved starting points for documents (a customer, currency, terms, lines, notes and template together). Pass a preset's name as `preset` to create_invoice.",
    access: "read",
    http: "GET /companies/{company}/invoicing/presets",
    input: z.object({ company, kind: kind.optional() }),
    run: async ({ input }) => {
      const ctx = await getInvoicingContext(input.company);
      return inOrg(ctx, (tx) => listPresets(tx, input.kind));
    },
  }),

  defineOperation({
    name: "list_invoice_templates",
    title: "List document templates",
    description:
      "The looks documents can print with: the built-in templates, the company's own designs (Invoicing Pro), and which one each kind of document uses by default. Pass a template's name as `template` to create_invoice. Using the company's own designs needs Invoicing Pro; `upgradeUrl` is where to add it.",
    access: "read",
    http: "GET /companies/{company}/invoicing/templates",
    input: z.object({ company }),
    run: async ({ input }) => {
      const ctx = await getInvoicingContext(input.company);
      const pro = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customTemplates);
      const { settings, custom } = await inOrg(ctx, async (tx) => ({
        settings: await getInvoicingSettings(tx),
        custom: await listTemplates(tx),
      }));
      return {
        builtIn: BUILTIN_TEMPLATE_NAMES.map((name) => ({
          name,
          label: BUILTIN_TEMPLATE_INFO[name].label,
          description: BUILTIN_TEMPLATE_INFO[name].description,
        })),
        custom: custom.map((t) => ({ id: t.id, name: t.name, usable: pro })),
        defaults: settings?.defaultTemplates ?? {},
        customTemplatesIncluded: pro,
        upgradeUrl: pro ? null : invoicingUpgradeUrl(input.company),
      };
    },
  }),
];
