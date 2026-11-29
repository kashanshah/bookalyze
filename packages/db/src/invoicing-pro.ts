import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type { Database, Transaction } from "./client";
import { InvoicingError } from "./invoicing";
import { contacts } from "./schema/accounting";
import { documentLines, documents, invoicingCustomers } from "./schema/invoicing";

/**
 * Invoicing Pro per customer (docs/INVOICING.md §3, PR 5): the template, labels and custom field
 * values a customer's documents print with, and the customer portal link. Run inside `withOrg()`,
 * except `customerPortalByToken`, which only has the token.
 */

export type InvoicingCustomerRow = typeof invoicingCustomers.$inferSelect;

export async function getInvoicingCustomer(
  tx: Transaction,
  contactId: string,
): Promise<InvoicingCustomerRow | null> {
  const [row] = await tx
    .select()
    .from(invoicingCustomers)
    .where(eq(invoicingCustomers.contactId, contactId));
  return row ?? null;
}

/** Rows for several customers at once (bulk invoicing, lists). */
export async function getInvoicingCustomers(
  tx: Transaction,
  contactIds: string[],
): Promise<Map<string, InvoicingCustomerRow>> {
  if (contactIds.length === 0) return new Map();
  const rows = await tx
    .select()
    .from(invoicingCustomers)
    .where(inArray(invoicingCustomers.contactId, contactIds));
  return new Map(rows.map((r) => [r.contactId, r]));
}

export type InvoicingCustomerPatch = Partial<
  Pick<InvoicingCustomerRow, "builtinTemplate" | "templateId" | "labels" | "customFields">
>;

/** Creates the customer's row or changes it. The customer must exist in this company. */
export async function saveInvoicingCustomer(
  tx: Transaction,
  input: { orgId: string; userId: string | null; contactId: string; patch: InvoicingCustomerPatch },
): Promise<InvoicingCustomerRow> {
  const [contact] = await tx
    .select({ id: contacts.id })
    .from(contacts)
    .where(eq(contacts.id, input.contactId));
  if (!contact) throw new InvoicingError("That customer wasn't found.", "contactId");
  const patch = { ...input.patch };
  if (patch.templateId) patch.builtinTemplate = null;
  if (patch.builtinTemplate) patch.templateId = null;
  const [row] = await tx
    .insert(invoicingCustomers)
    .values({
      organizationId: input.orgId,
      contactId: input.contactId,
      updatedBy: input.userId,
      ...patch,
    })
    .onConflictDoUpdate({
      target: [invoicingCustomers.organizationId, invoicingCustomers.contactId],
      set: { ...patch, updatedBy: input.userId },
    })
    .returning();
  if (!row) throw new InvoicingError("The customer's settings weren't saved.");
  return row;
}

/**
 * Sets the customer's portal token (a new link), or removes it (`null`) so the old link stops
 * working. The token is made by the caller (long and random).
 */
export async function setPortalToken(
  tx: Transaction,
  input: { orgId: string; userId: string | null; contactId: string; token: string | null },
): Promise<InvoicingCustomerRow> {
  if (input.token !== null && !/^[A-Za-z0-9_-]{32,64}$/.test(input.token)) {
    throw new InvoicingError("That link isn't valid.");
  }
  const row = await saveInvoicingCustomer(tx, {
    orgId: input.orgId,
    userId: input.userId,
    contactId: input.contactId,
    patch: {},
  });
  const [updated] = await tx
    .update(invoicingCustomers)
    .set({
      portalToken: input.token,
      portalTokenCreatedAt: input.token ? new Date() : null,
      updatedBy: input.userId,
    })
    .where(eq(invoicingCustomers.contactId, row.contactId))
    .returning();
  if (!updated) throw new InvoicingError("The link wasn't saved.");
  return updated;
}

export type PortalDocumentRow = {
  id: string;
  kind: string;
  numberText: string | null;
  status: string;
  currency: string;
  issueDate: string;
  dueDate: string | null;
  expiryDate: string | null;
  total: string;
  amountPaid: string;
  shareToken: string | null;
};

/** Every issued document for a customer, newest first (drafts never show). */
export async function listCustomerDocuments(
  tx: Transaction,
  contactId: string,
  limit = 200,
): Promise<PortalDocumentRow[]> {
  return tx
    .select({
      id: documents.id,
      kind: documents.kind,
      numberText: documents.numberText,
      status: documents.status,
      currency: documents.currency,
      issueDate: documents.issueDate,
      dueDate: documents.dueDate,
      expiryDate: documents.expiryDate,
      total: documents.total,
      amountPaid: documents.amountPaid,
      shareToken: documents.shareToken,
    })
    .from(documents)
    .where(and(eq(documents.contactId, contactId), ne(documents.status, "draft")))
    .orderBy(desc(documents.issueDate), desc(documents.createdAt))
    .limit(limit);
}

/**
 * The company and customer behind a portal link, or null. Outside any tenant: the portal has
 * only the token. Goes through `customer_portal_by_token`.
 */
export async function customerPortalByToken(
  db: Database,
  token: string,
): Promise<{ orgId: string; contactId: string } | null> {
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(token)) return null;
  const result = await db.execute<{ organization_id: string; contact_id: string }>(
    sql`select organization_id, contact_id from customer_portal_by_token(${token})`,
  );
  const row = result.rows[0];
  return row ? { orgId: row.organization_id, contactId: row.contact_id } : null;
}

/** A document's lines (id and data), in order: for freezing line custom fields at issue. */
export async function listDocumentLines(
  tx: Transaction,
  documentId: string,
): Promise<{ id: string; data: Record<string, unknown> }[]> {
  return tx
    .select({ id: documentLines.id, data: documentLines.data })
    .from(documentLines)
    .where(eq(documentLines.documentId, documentId))
    .orderBy(documentLines.position);
}

/** Replaces one draft line's data (custom field snapshot at issue). */
export async function setDocumentLineData(
  tx: Transaction,
  lineId: string,
  data: Record<string, unknown>,
): Promise<void> {
  await tx.update(documentLines).set({ data }).where(eq(documentLines.id, lineId));
}
