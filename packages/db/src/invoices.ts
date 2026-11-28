import type { OrderInvoice } from "@bookalyze/core";
import { eq } from "drizzle-orm";
import type { Transaction } from "./client";
import { nextDocumentNumber } from "./invoicing";
import { orderInvoices } from "./schema/commerce";

/** Customer invoices for marketplace orders. Run inside `withOrg()`. Nothing here posts to the books. */

/**
 * The next invoice number for an order invoice. Order invoices and Invoicing's invoices share one
 * series (`document_series`, kind "invoice"), so a company has one line of invoice numbers.
 */
export async function nextInvoiceNumber(tx: Transaction, orgId: string): Promise<number> {
  const { number } = await nextDocumentNumber(tx, orgId, "invoice");
  return number;
}

export async function getOrderInvoice(tx: Transaction, orderId: string) {
  const [row] = await tx.select().from(orderInvoices).where(eq(orderInvoices.orderId, orderId));
  return row ?? null;
}

export async function getInvoiceById(tx: Transaction, id: string) {
  const [row] = await tx.select().from(orderInvoices).where(eq(orderInvoices.id, id));
  return row ?? null;
}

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

/** Removes an invoice whose file never landed, so the number can be used again. */
export async function deleteOrderInvoice(tx: Transaction, id: string) {
  await tx.delete(orderInvoices).where(eq(orderInvoices.id, id));
}
