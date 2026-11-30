import "server-only";
import {
  BUILTIN_TEMPLATE_INFO,
  BUILTIN_TEMPLATE_NAMES,
  customFieldsFor,
  DOCUMENT_STATUSES,
  guessBulkMapping,
  INVOICE_DOCUMENT_KINDS,
  INVOICING_PRO_FEATURES,
  parseCustomFieldDefs,
  readCsvTable,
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
import { createBulkDocuments } from "@/app/o/[slug]/invoicing/bulk/actions";
import { saveInvoiceTemplateAction } from "@/app/o/[slug]/invoicing/templates/actions";
import { nowIn } from "@/lib/dates";
import { inOrg } from "@/server/accounting";
import {
  getInvoicingContext,
  hasInvoicingPro,
  invoicingUpgradeUrl,
  needsPro,
} from "@/server/invoicing";
import {
  createRecurringForAgent,
  customerStatement,
  defaultStatementPeriod,
  sendCustomerStatement,
  sendDocumentForAgent,
} from "@/server/invoicing-send";
import { payNowOpen, payNowUrl } from "@/server/stripe-connect";
import { ApiError, defineOperation, notFoundError, unwrap } from "../core";
import { amount, boolish, company, id, isoDate, page } from "./shared";

const kind = z.enum(INVOICE_DOCUMENT_KINDS);
const rate = z
  .string()
  .trim()
  .regex(/^\d{1,10}(\.\d{1,10})?$/, "Use a rate like 1.3650.");

const emails = z.array(z.email()).max(10);

const statementPdfUrl = (
  origin: string,
  slug: string,
  customerId: string,
  q: { from: string; to: string; currency: string },
) =>
  `${origin}/api/o/${encodeURIComponent(slug)}/invoicing/customers/${customerId}/statement?${new URLSearchParams(q)}`;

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
      "One document with its lines, totals, payments, history and related documents (the quote an invoice came from, credit notes against it), plus `pdfUrl`: GET it with the same API key to download the PDF. Issued documents print exactly as they were issued. `payNowUrl` is the customer's card-payment link (Stripe) when the company takes card payments and the document is open with something owed; otherwise null.",
    access: "read",
    http: "GET /companies/{company}/invoicing/documents/{documentId}",
    input: z.object({ company, documentId: id("document") }),
    run: async ({ input, origin }) => {
      const ctx = await getInvoicingContext(input.company);
      const result = await inOrg(ctx, async (tx) => {
        const doc = await getDocument(tx, input.documentId);
        if (!doc) return null;
        const related = await relatedDocuments(tx, doc.id);
        const settings = await getInvoicingSettings(tx);
        const { shareToken, storageKey: _key, data: _data, ...rest } = doc;
        const payNow = shareToken && payNowOpen(doc, settings) ? payNowUrl(shareToken) : null;
        return { ...rest, related, payNow };
      });
      if (!result) throw notFoundError("document");
      const { payNow, ...doc } = result;
      return { ...doc, pdfUrl: pdfUrl(origin, input.company, doc.id), payNowUrl: payNow };
    },
  }),

  defineOperation({
    name: "create_invoice",
    title: "Create an invoice, quote or other document",
    description: [
      "Creates a document from names, the way you'd describe it: the customer by `name` or `email` (found, or added as a new customer), lines from saved items by `item` name (price, tax and account fill in) or as free text with `description`, `quantity` and `unitPrice`, tax rates by name in `taxes` (see list_tax_rates), and optionally a `preset` or `template` by name (list_invoice_presets, list_invoice_templates).",
      "Dates default to today and the company's payment terms; the currency to the customer's or the main currency.",
      "Saved as a draft unless `issue: true`, which numbers it and posts it to the books (give `fxRate` for a foreign currency if you know it; otherwise the day's published rate is used). A sales receipt issued at once also needs `paidIntoAccountId`.",
      '`customFields` fills in the company\'s custom fields (Invoicing Pro) by key or name, e.g. `{ "Project code": "PRJ-118" }`.',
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
      customFields: z
        .record(z.string().max(80), z.string().max(500))
        .optional()
        .describe("Custom field values by key or name (Invoicing Pro)."),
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
        custom: custom
          .filter((t) => !t.isArchived)
          .map((t) => ({
            id: t.id,
            name: t.name,
            engine: t.engine,
            basedOn: t.basedOn,
            usable: pro,
          })),
        defaults: settings?.defaultTemplates ?? {},
        customTemplatesIncluded: pro,
        upgradeUrl: pro ? null : invoicingUpgradeUrl(input.company),
      };
    },
  }),

  defineOperation({
    name: "save_invoice_template",
    title: "Create or change a document template",
    description: [
      'Saves one of the company\'s own templates (Invoicing Pro). `engine: "html"` takes `html` (and optional `css`) with {{placeholders}} such as {{invoice.number}}, {{customer.name}}, {{#lines}}…{{/lines}}, {{totals.total}} and {{invoice.fields.<key>}}; scripts, forms and outside links are removed when printing.',
      '`engine: "design"` takes a `design` object from the template designer (start from a built-in with `basedOn`).',
      "Give `templateId` to change an existing one. Returns its id and `problems`: notes on what was tidied or will be removed. Use its name as `template` in create_invoice.",
    ].join(" "),
    access: "write",
    module: "invoicing",
    http: "POST /companies/{company}/invoicing/templates",
    input: z.object({
      company,
      templateId: z.uuid().optional(),
      name: z.string().min(1).max(120),
      engine: z.enum(["design", "html"]),
      html: z.string().max(200_000).optional(),
      css: z.string().max(100_000).optional(),
      design: z.record(z.string(), z.unknown()).optional(),
      basedOn: z.enum(BUILTIN_TEMPLATE_NAMES).optional(),
    }),
    run: async ({ input: { company: slug, templateId, ...value } }) =>
      unwrap(await saveInvoiceTemplateAction(slug, { ...value, id: templateId ?? null })),
  }),

  defineOperation({
    name: "bulk_create_invoices",
    title: "Create many invoices at once",
    description: [
      "Makes up to 50 invoices in one call (Invoicing Pro), either from `invoices` (each shaped like create_invoice, without `company`) or from a `csv` with a header row: Invoice (rows with the same value become one invoice), Customer, Email, Address, Currency, Date, Due date, Terms, Reference, PO number, Notes, Item, Description, Quantity, Unit price, Taxes, Discount %, and one column per custom field. Columns are matched by name.",
      "`issue: true` numbers and posts each one; `send: true` also emails it with the saved message. Each invoice stands alone: one failing doesn't stop the others.",
      "Returns a result per invoice; for a CSV, `skipped` lists invoices with problems by file line and `remaining` the ready ones not made in this call (call again with them as `keys`).",
    ].join(" "),
    access: "write",
    module: "invoicing",
    http: "POST /companies/{company}/invoicing/documents/bulk",
    input: z.object({
      company,
      invoices: z.array(z.record(z.string(), z.unknown())).max(50).optional(),
      csv: z.string().max(2_000_000).optional(),
      keys: z.array(z.string().max(200)).max(50).optional(),
      issue: z.boolean().default(false),
      send: z.boolean().default(false),
    }),
    run: async ({ input: { company: slug, invoices, csv, keys, issue, send }, origin }) => {
      const ctx = await getInvoicingContext(slug);
      if (!hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.bulk)) {
        unwrap(needsPro(ctx, "Bulk invoicing", "invoices"));
      }
      if (csv) {
        const settings = await inOrg(ctx, (tx) => getInvoicingSettings(tx));
        const table = readCsvTable(csv);
        const mapping = guessBulkMapping(
          table.headers,
          customFieldsFor(parseCustomFieldDefs(settings?.customFields), "document"),
        );
        return unwrap(await createBulkDocuments(slug, { csv, mapping, keys, issue, send }));
      }
      if (!invoices?.length) {
        throw new ApiError(422, "invalid_request", "Give `invoices` or a `csv`.");
      }
      const results = [];
      for (const [index, invoice] of invoices.entries()) {
        const made = await createInvoiceAction(slug, { ...invoice, issue: issue || send });
        if (!made.ok) {
          results.push({ index, ok: false, message: made.message, errors: made.errors ?? {} });
          continue;
        }
        let sent = false;
        let warning: string | undefined;
        if (send && made.status !== "draft") {
          const r = await sendDocumentForAgent(ctx, made.id, {});
          if (r.ok) sent = true;
          else warning = `Issued but not sent: ${r.message}`;
        }
        results.push({
          index,
          ok: true,
          id: made.id,
          status: made.status,
          numberText: made.numberText,
          sent,
          pdfUrl: pdfUrl(origin, slug, made.id),
          ...(warning ? { warning } : {}),
        });
      }
      return { results };
    },
  }),

  defineOperation({
    name: "send_document",
    title: "Email a document to the customer",
    description:
      "Emails an issued document (invoice, quote, credit note, receipt…) with its PDF attached and a link to its page, where the customer can view it, download it and (for a quote) accept or decline it. Goes to the customer's email unless `to` is given; `subject` and `message` default to the company's words for that kind. Replies go to the company's billing email. Marks an issued document as sent and records who it went to. Issue a draft first with issue_document.",
    access: "write",
    module: "invoicing",
    http: "POST /companies/{company}/invoicing/documents/{documentId}/send",
    input: z.object({
      company,
      documentId: id("document"),
      to: emails.optional().describe("Who it goes to (default: the customer's email)."),
      cc: emails.optional(),
      subject: z.string().max(200).optional(),
      message: z.string().max(5000).optional(),
      attachPdf: boolish.optional().describe("Attach the PDF (default true)."),
    }),
    run: async ({ input: { company: slug, documentId, ...value } }) => {
      const ctx = await getInvoicingContext(slug);
      return unwrap(await sendDocumentForAgent(ctx, documentId, value));
    },
  }),

  defineOperation({
    name: "create_recurring_invoice",
    title: "Repeat an invoice on a schedule",
    description:
      "Sets up a recurring schedule from an invoice: each run makes a new invoice for the same customer with the same lines, terms and notes, dated that day, issues it, posts it to the books and (unless `autoSend` is false) emails it. `frequency` is week, month, quarter or year, `every` 2 for every other one. Starts on `startsOn` (default today; later runs keep the same day of the month, or the month's last day). Ends after `endAfter` invoices, on `endsOn`, or never. Runs in the company's morning. Returns the schedule's id and its next run dates.",
    access: "write",
    module: "invoicing",
    http: "POST /companies/{company}/invoicing/recurring",
    input: z.object({
      company,
      documentId: id("invoice to repeat"),
      name: z.string().max(120).optional(),
      frequency: z.enum(["week", "month", "quarter", "year"]),
      every: z.coerce.number().int().min(1).max(52).optional(),
      startsOn: isoDate("The first invoice's date (default today).").optional(),
      endAfter: z.coerce.number().int().min(1).max(500).optional(),
      endsOn: isoDate("The last day it may run.").optional(),
      autoSend: boolish.optional().describe("Email each invoice as it's made (default true)."),
    }),
    run: async ({ input: { company: slug, ...value } }) => {
      const ctx = await getInvoicingContext(slug);
      return unwrap(await createRecurringForAgent(ctx, value));
    },
  }),

  defineOperation({
    name: "customer_statement",
    title: "A customer's statement of account",
    description:
      "A customer's statement for a period in one currency: what they owed at the start, each invoice, credit and payment in the period with a running balance, what they owe at the end, and how late it is (not yet due, 1–30, 31–60, 61–90 and over 90 days). Defaults to the start of last month until today, in the customer's first currency (`currencies` lists the others). `pdfUrl` prints it; send_customer_statement emails it.",
    access: "read",
    http: "GET /companies/{company}/invoicing/customers/{customerId}/statement",
    input: z.object({
      company,
      customerId: id("customer"),
      from: isoDate("The first day of the period.").optional(),
      to: isoDate("The last day of the period.").optional(),
      currency: z
        .string()
        .regex(/^[A-Z]{3}$/)
        .optional(),
    }),
    run: async ({ input, origin }) => {
      const ctx = await getInvoicingContext(input.company);
      const result = unwrap(await customerStatement(ctx, statementQuery(ctx, input)));
      const { lines, ...totals } = result.statement;
      return {
        customer: result.customer,
        ...totals,
        lines,
        currencies: result.currencies,
        pdfUrl: statementPdfUrl(origin, input.company, input.customerId, {
          from: result.statement.from,
          to: result.statement.to,
          currency: result.statement.currency,
        }),
      };
    },
  }),

  defineOperation({
    name: "send_customer_statement",
    title: "Email a customer their statement",
    description:
      "Emails a customer's statement of account (see customer_statement) as a PDF, to the customer's email unless `to` is given. Same period and currency defaults as customer_statement.",
    access: "write",
    module: "invoicing",
    http: "POST /companies/{company}/invoicing/customers/{customerId}/statement/send",
    input: z.object({
      company,
      customerId: id("customer"),
      from: isoDate("The first day of the period.").optional(),
      to: isoDate("The last day of the period.").optional(),
      currency: z
        .string()
        .regex(/^[A-Z]{3}$/)
        .optional(),
      sendTo: emails.optional().describe("Who to email it to (default: the customer's email)."),
      message: z.string().max(5000).optional(),
    }),
    run: async ({ input }) => {
      const ctx = await getInvoicingContext(input.company);
      const query = statementQuery(ctx, input);
      let to = input.sendTo ?? [];
      if (to.length === 0) {
        const found = unwrap(await customerStatement(ctx, query));
        if (!found.customer.email) {
          throw new ApiError(
            422,
            "invalid_request",
            "The customer has no email address. Pass `sendTo` with the address to send it to.",
            { fields: { sendTo: "The customer has no email address." } },
          );
        }
        to = [found.customer.email];
      }
      return unwrap(
        await sendCustomerStatement(ctx, query, { to, message: input.message ?? null }),
      );
    },
  }),
];

function statementQuery(
  ctx: Awaited<ReturnType<typeof getInvoicingContext>>,
  input: { customerId: string; from?: string; to?: string; currency?: string },
) {
  const period = defaultStatementPeriod(nowIn(ctx.profile.timezone).date);
  return {
    contactId: input.customerId,
    from: input.from ?? period.from,
    to: input.to ?? period.to,
    currency: input.currency ?? null,
  };
}
