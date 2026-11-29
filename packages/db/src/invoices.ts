import {
  formatDocumentNumber,
  type InvoiceNumbering,
  MARKETPLACE_DEFAULT_TEMPLATE,
  marketplaceDocumentFields,
  type OrderInvoice,
} from "@bookalyze/core";
import { and, eq, sql } from "drizzle-orm";
import type { Transaction } from "./client";
import { addDocumentEvent, type DocumentRow, nextDocumentNumber } from "./invoicing";
import { orderInvoices } from "./schema/commerce";
import { documents } from "./schema/invoicing";

/**
 * Customer invoices for marketplace orders. Run inside `withOrg()`. Nothing here posts to the
 * books: the sale is already there through the marketplace's settlements.
 *
 * Since Invoicing PR 8 an order's invoice is a `documents` row (`source = "marketplace_order"`,
 * `source_id` = the order's id). `order_invoices` is deprecated: kept, read-only, so a rollback
 * still finds every invoice, and moved across by `move_order_invoices_to_documents()`
 * (migration 0107).
 */

/**
 * The next invoice number for an order invoice. Order invoices and Invoicing's invoices share one
 * series (`document_series`, kind "invoice"), so a company has one line of invoice numbers.
 */
export async function nextInvoiceNumber(tx: Transaction, orgId: string): Promise<number> {
  const { number } = await nextDocumentNumber(tx, orgId, "invoice");
  return number;
}

// ---------------------------------------------------------------------------------------------
// Marketplace documents

const marketplaceOf = (orderId: string) =>
  and(eq(documents.source, "marketplace_order"), eq(documents.sourceId, orderId));

/**
 * Moves an order invoice an older app version saved into `documents` (normally the deploy's
 * migration did it already). Runs as the caller, so it only sees the caller's company.
 */
export async function adoptLegacyOrderInvoice(tx: Transaction, orderId: string): Promise<number> {
  const rows = await tx.execute<{ moved: number }>(
    sql`select move_order_invoices_to_documents(${orderId}::uuid) as moved`,
  );
  return Number(rows.rows?.[0]?.moved ?? 0);
}

/** The order's invoice, if it has one. Picks up one an older app version left behind. */
export async function getMarketplaceDocument(
  tx: Transaction,
  orderId: string,
): Promise<DocumentRow | null> {
  const [row] = await tx.select().from(documents).where(marketplaceOf(orderId));
  if (row) return row;
  if (!(await adoptLegacyOrderInvoice(tx, orderId))) return null;
  const [moved] = await tx.select().from(documents).where(marketplaceOf(orderId));
  return moved ?? null;
}

/** A marketplace document by its id (also the old order invoice's id). */
export async function getMarketplaceDocumentById(
  tx: Transaction,
  id: string,
): Promise<DocumentRow | null> {
  const [row] = await tx
    .select()
    .from(documents)
    .where(and(eq(documents.id, id), eq(documents.source, "marketplace_order")));
  return row ?? null;
}

/**
 * A number for a new order invoice, from the shared invoice series, as printed with the series'
 * prefix and suffix on the invoice date.
 */
export async function nextMarketplaceNumber(
  tx: Transaction,
  orgId: string,
  invoiceDate: string,
): Promise<{ number: number; numberText: string }> {
  const { number, prefix, suffix } = await nextDocumentNumber(tx, orgId, "invoice");
  const numbering: InvoiceNumbering = { prefix, suffix };
  return { number, numberText: formatDocumentNumber(number, numbering, invoiceDate) };
}

export type MarketplaceTemplate = { builtinTemplate: string | null; templateId: string | null };

/**
 * Saves an order's invoice: a new document issued already paid, or a correction of the one it
 * has (same id, number and date; the stored PDF is cleared so it's printed again). Never posts.
 */
export async function saveMarketplaceDocument(
  tx: Transaction,
  input: {
    orgId: string;
    orderId: string;
    /** Set when correcting. */
    existing: DocumentRow | null;
    /** The new document's id; ignored when correcting. */
    id: string;
    /** The new document's running number; ignored when correcting. */
    number: number;
    snapshot: OrderInvoice;
    template: MarketplaceTemplate;
    userId: string | null;
  },
): Promise<DocumentRow> {
  const fields = marketplaceDocumentFields(input.snapshot, input.orderId);
  const template =
    input.template.templateId || input.template.builtinTemplate
      ? input.template
      : { builtinTemplate: MARKETPLACE_DEFAULT_TEMPLATE, templateId: null };
  const values = {
    title: fields.title,
    currency: fields.currency,
    reference: fields.reference,
    notes: fields.notes,
    shipping: fields.shipping,
    subtotal: fields.subtotal,
    discountTotal: fields.discountTotal,
    taxTotal: fields.taxTotal,
    total: fields.total,
    amountPaid: fields.amountPaid,
    data: fields.data,
    builtinTemplate: template.builtinTemplate,
    templateId: template.templateId,
    storageKey: null,
    fileName: null,
    updatedBy: input.userId,
  };
  if (input.existing) {
    const [row] = await tx
      .update(documents)
      .set(values)
      .where(and(eq(documents.id, input.existing.id), marketplaceOf(input.orderId)))
      .returning();
    if (!row) throw new Error("This invoice is no longer here.");
    await addDocumentEvent(tx, {
      orgId: input.orgId,
      documentId: row.id,
      type: "edited",
      userId: input.userId,
      data: { source: "marketplace_order" },
    });
    return row;
  }
  const now = new Date();
  const [row] = await tx
    .insert(documents)
    .values({
      ...values,
      id: input.id,
      organizationId: input.orgId,
      kind: fields.kind,
      status: fields.status,
      number: input.number,
      numberText: fields.numberText,
      issueDate: fields.issueDate,
      source: "marketplace_order",
      sourceId: input.orderId,
      issuedAt: now,
      paidAt: now,
      createdBy: input.userId,
    })
    .returning();
  if (!row) throw new Error("The invoice couldn't be saved.");
  await addDocumentEvent(tx, {
    orgId: input.orgId,
    documentId: row.id,
    type: "issued",
    userId: input.userId,
    data: {
      number: row.numberText,
      total: row.total,
      journalEntryId: null,
      source: "marketplace_order",
    },
  });
  return row;
}

/** Keeps the printed PDF on an order's invoice, unless it changed since it was printed. */
export async function setMarketplaceDocumentFile(
  tx: Transaction,
  input: { id: string; storageKey: string; fileName: string; printedVersion: Date },
): Promise<boolean> {
  const rows = await tx
    .update(documents)
    .set({ storageKey: input.storageKey, fileName: input.fileName })
    .where(
      and(
        eq(documents.id, input.id),
        eq(documents.source, "marketplace_order"),
        eq(documents.updatedAt, input.printedVersion),
      ),
    )
    .returning({ id: documents.id });
  return rows.length > 0;
}

/** Records that the order's invoice went to the buyer through the marketplace. */
export async function markMarketplaceDocumentSent(
  tx: Transaction,
  input: { orgId: string; id: string; userId: string | null; at?: Date },
): Promise<void> {
  const at = input.at ?? new Date();
  await tx
    .update(documents)
    .set({ sentAt: at, updatedBy: input.userId })
    .where(and(eq(documents.id, input.id), eq(documents.source, "marketplace_order")));
  await addDocumentEvent(tx, {
    orgId: input.orgId,
    documentId: input.id,
    type: "sent",
    userId: input.userId,
    data: { how: "amazon" },
  });
}

// ---------------------------------------------------------------------------------------------
// Deprecated: order_invoices (kept for rollback and the migration's tests)

/** @deprecated Order invoices are documents now: use `getMarketplaceDocument`. */
export async function getOrderInvoice(tx: Transaction, orderId: string) {
  const [row] = await tx.select().from(orderInvoices).where(eq(orderInvoices.orderId, orderId));
  return row ?? null;
}

/** @deprecated Order invoices are documents now: use `getMarketplaceDocumentById`. */
export async function getInvoiceById(tx: Transaction, id: string) {
  const [row] = await tx.select().from(orderInvoices).where(eq(orderInvoices.id, id));
  return row ?? null;
}

/** @deprecated Order invoices are documents now: use `saveMarketplaceDocument`. */
export async function insertOrderInvoice(
  tx: Transaction,
  input: {
    id: string;
    orgId: string;
    orderId: string;
    invoiceNumber: number;
    snapshot: OrderInvoice;
    storageKey: string;
    fileName: string;
    userId: string | null;
  },
) {
  await tx.insert(orderInvoices).values({
    id: input.id,
    organizationId: input.orgId,
    orderId: input.orderId,
    invoiceNumber: input.invoiceNumber,
    title: input.snapshot.title,
    currency: input.snapshot.currency,
    snapshot: input.snapshot,
    storageKey: input.storageKey,
    fileName: input.fileName,
    createdBy: input.userId,
    updatedBy: input.userId,
  });
}

/** @deprecated Order invoices are documents now: use `saveMarketplaceDocument`. */
export async function updateOrderInvoice(
  tx: Transaction,
  input: {
    id: string;
    snapshot: OrderInvoice;
    storageKey: string;
    fileName: string;
    userId: string | null;
  },
) {
  const [row] = await tx
    .update(orderInvoices)
    .set({
      title: input.snapshot.title,
      currency: input.snapshot.currency,
      snapshot: input.snapshot,
      storageKey: input.storageKey,
      fileName: input.fileName,
      updatedBy: input.userId,
    })
    .where(eq(orderInvoices.id, input.id))
    .returning({ id: orderInvoices.id });
  if (!row) throw new Error("This invoice is no longer here.");
}
