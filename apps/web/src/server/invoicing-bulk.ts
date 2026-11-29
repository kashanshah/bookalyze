import "server-only";
import {
  type BulkDocument,
  type BulkMapping,
  type BulkPlan,
  type CustomFieldDef,
  customFieldsFor,
  INVOICING_PRO_FEATURES,
  parseCustomFieldDefs,
  planBulkDocuments,
} from "@bookalyze/core";
import { getInvoicingSettings, listInvoiceItems, listTaxRates } from "@bookalyze/db";
import { z } from "zod";
import { inOrg } from "./accounting";
import {
  createDocumentForAgent,
  fail,
  hasInvoicingPro,
  type InvoicingContext,
  type InvoicingResult,
  invalid,
  needsPro,
  today,
} from "./invoicing";
import { sendDocumentForAgent } from "./invoicing-send";

/**
 * Bulk invoicing (Invoicing Pro, `invoicing.bulk`): drafts (or issued and sent invoices) made
 * from a CSV. The screen reads the file and shows the plan; every call here plans the CSV again
 * on the server and makes only the documents it's asked for, so a client can't slip in documents
 * the plan didn't approve. The screen calls it in batches of about ten.
 */

/** 2 MB, the limit the screen enforces too. */
export const BULK_MAX_CSV_LENGTH = 2 * 1024 * 1024;
/** Documents made in one call; the screen loops over batches. */
export const BULK_BATCH_SIZE = 10;
/** The most one call (or one agent request) may make. */
export const BULK_MAX_PER_CALL = 50;

/** What the screen and the planner need: names to check rows against, and the defaults. */
export type BulkPlanContext = {
  baseCurrency: string;
  today: string;
  defaultTerms: string | null;
  itemNames: string[];
  taxNames: string[];
  customFields: CustomFieldDef[];
};

export async function bulkPlanContext(ctx: InvoicingContext): Promise<BulkPlanContext> {
  const { settings, items, rates } = await inOrg(ctx, async (tx) => {
    const [settings, items, rates] = await Promise.all([
      getInvoicingSettings(tx),
      listInvoiceItems(tx),
      listTaxRates(tx),
    ]);
    return { settings, items, rates };
  });
  return {
    baseCurrency: ctx.profile.baseCurrency,
    today: today(ctx),
    defaultTerms: settings?.defaultTerms ?? null,
    itemNames: items.map((i) => i.name),
    taxNames: rates.map((r) => r.name),
    customFields: customFieldsFor(parseCustomFieldDefs(settings?.customFields), "document"),
  };
}

const columnSchema = z.number().int().min(0).max(500).nullable().optional();

const mappingSchema = z
  .object({
    group: columnSchema,
    customerName: columnSchema,
    customerEmail: columnSchema,
    customerAddress: columnSchema,
    currency: columnSchema,
    issueDate: columnSchema,
    dueDate: columnSchema,
    terms: columnSchema,
    reference: columnSchema,
    poNumber: columnSchema,
    notes: columnSchema,
    item: columnSchema,
    description: columnSchema,
    quantity: columnSchema,
    unitPrice: columnSchema,
    taxes: columnSchema,
    discountPercent: columnSchema,
    customFields: z
      .record(z.string().max(40), z.number().int().min(0).max(500).nullable())
      .optional(),
  })
  .strict();

export const bulkCreateSchema = z.object({
  csv: z
    .string()
    .min(1, "Choose a file.")
    .max(BULK_MAX_CSV_LENGTH, "The file is larger than 2 MB. Split it."),
  mapping: mappingSchema,
  /** Which documents to make (their `key`); all ready ones when left out. */
  keys: z.array(z.string().max(200)).max(BULK_MAX_PER_CALL).optional(),
  /** Issue each one (gives it a number and posts it to the books). */
  issue: z.boolean().default(false),
  /** Email each one to the customer with your saved message (issues it first). */
  send: z.boolean().default(false),
});

export type BulkCreateInput = z.input<typeof bulkCreateSchema>;

export type BulkDocumentResult = {
  key: string;
  rows: number[];
  customer: string;
} & (
  | {
      ok: true;
      id: string;
      status: string;
      numberText: string | null;
      /** Emailed to the customer. */
      sent: boolean;
      /** Why it was made but not emailed. */
      warning?: string;
    }
  | { ok: false; message: string }
);

export type BulkCreateResult = {
  results: BulkDocumentResult[];
  /** Ready documents not in this call (an agent can call again with their keys). */
  remaining: string[];
  /** Documents with problems, which are never made. */
  skipped: { key: string; rows: number[]; problems: string[] }[];
};

/** Plans the CSV with the company's names and defaults: the same check the screen shows. */
export async function planBulk(
  ctx: InvoicingContext,
  csv: string,
  mapping: BulkMapping,
): Promise<BulkPlan> {
  const context = await bulkPlanContext(ctx);
  return planBulkDocuments({ csv, mapping, ...context });
}

/** One planned document as the agent-create input. */
function toAgentInput(doc: BulkDocument, issue: boolean) {
  return {
    kind: "invoice" as const,
    customer: {
      ...(doc.customer.name ? { name: doc.customer.name } : {}),
      ...(doc.customer.email ? { email: doc.customer.email } : {}),
      ...(doc.customer.address ? { address: doc.customer.address } : {}),
    },
    currency: doc.currency,
    issueDate: doc.issueDate,
    ...(doc.terms ? { terms: doc.terms } : {}),
    ...(doc.dueDate ? { dueDate: doc.dueDate } : {}),
    ...(doc.reference ? { reference: doc.reference } : {}),
    ...(doc.poNumber ? { poNumber: doc.poNumber } : {}),
    ...(doc.notes ? { notes: doc.notes } : {}),
    customFields: doc.customFields,
    lines: doc.lines.map((l) => ({
      ...(l.item ? { item: l.item } : {}),
      ...(l.description ? { description: l.description } : {}),
      quantity: l.quantity,
      ...(l.unitPrice ? { unitPrice: l.unitPrice } : {}),
      ...(l.taxes.length ? { taxes: l.taxes } : {}),
      ...(l.discountPercent ? { discountPercent: l.discountPercent } : {}),
    })),
    issue,
  };
}

const customerOf = (doc: BulkDocument) => doc.customer.name ?? doc.customer.email ?? "";

/**
 * Makes documents from a CSV: drafts, issued invoices, or issued and emailed ones (`send`, with
 * your saved subject and message). The CSV is checked again here; documents with problems are
 * skipped and listed. Each document stands alone: one failing doesn't stop the others. At most
 * 50 per call; `remaining` lists the ready ones left for the next call.
 */
export async function bulkCreateDocuments(
  ctx: InvoicingContext,
  input: unknown,
): Promise<InvoicingResult<BulkCreateResult>> {
  if (!hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.bulk)) {
    return needsPro(ctx, "Bulk invoicing", "csv");
  }
  const parsed = bulkCreateSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;
  const plan = await planBulk(ctx, v.csv, v.mapping);
  const fileProblem = plan.problems.find((p) => p.field === "file");
  if (fileProblem && plan.documents.length === 0) return fail(fileProblem.message, "csv");

  const ready = new Set(plan.ready);
  const byKey = new Map(plan.documents.map((d) => [d.key, d]));
  const skipped = plan.documents
    .filter((d) => !ready.has(d.key))
    .map((d) => {
      const rows = new Set(d.rows);
      return {
        key: d.key,
        rows: d.rows,
        problems: plan.problems
          .filter((p) => rows.has(p.row))
          .map((p) => `Line ${p.row}: ${p.message}`),
      };
    });

  const wanted = v.keys ?? plan.ready.slice(0, BULK_MAX_PER_CALL);
  const remaining = v.keys ? [] : plan.ready.slice(BULK_MAX_PER_CALL);
  const issue = v.issue || v.send;
  const results: BulkDocumentResult[] = [];

  for (const key of [...new Set(wanted)]) {
    const doc = byKey.get(key);
    if (!doc) {
      results.push({
        key,
        rows: [],
        customer: "",
        ok: false,
        message: "This invoice isn't in the file any more.",
      });
      continue;
    }
    const base = { key, rows: doc.rows, customer: customerOf(doc) };
    if (!ready.has(key)) {
      results.push({ ...base, ok: false, message: "Fix the problems in its rows first." });
      continue;
    }
    let made: Awaited<ReturnType<typeof createDocumentForAgent>>;
    try {
      made = await createDocumentForAgent(ctx, toAgentInput(doc, issue), { source: "bulk" });
    } catch {
      made = fail("Something went wrong making this one. Try it again.");
    }
    if (!made.ok) {
      results.push({ ...base, ok: false, message: made.message });
      continue;
    }
    let sent = false;
    let warning: string | undefined;
    if (v.send) {
      if (made.status === "draft") {
        warning = "Saved as a draft, so it wasn't sent.";
      } else {
        try {
          const result = await sendDocumentForAgent(ctx, made.id, {});
          if (result.ok) sent = true;
          else warning = `Issued but not sent: ${result.message}`;
        } catch {
          warning = "Issued but not sent. Send it from the invoice.";
        }
      }
    }
    results.push({
      ...base,
      ok: true,
      id: made.id,
      status: made.status,
      numberText: made.numberText,
      sent,
      ...(warning ? { warning } : {}),
    });
  }
  return { ok: true, results, remaining, skipped };
}
