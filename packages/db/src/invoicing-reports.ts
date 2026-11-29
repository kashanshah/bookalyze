import {
  type AgingDocumentInput,
  computeTotals,
  formatDecimal,
  type InvoiceDocumentKind,
  isMarketplaceSource,
  type LineType,
  MARKETPLACE_DOCUMENT_SOURCE,
  parseDecimal,
  RECEIVABLE_DOCUMENT_KINDS,
  SALES_DOCUMENT_KINDS,
  type SalesDocumentInput,
  type SalesLineInput,
  type TaxDocumentInput,
} from "@bookalyze/core";
import {
  and,
  asc,
  eq,
  gte,
  inArray,
  isNull,
  lte,
  ne,
  notInArray,
  type SQL,
  sql,
} from "drizzle-orm";
import type { Transaction } from "./client";
import { taxRefsById } from "./invoicing-books";
import { contacts } from "./schema/accounting";
import { documentLines, documentPayments, documents, invoiceItems } from "./schema/invoicing";

/**
 * The rows behind Invoicing → Reports (docs/INVOICING.md §2), read from documents, lines and
 * payments rather than the ledger, so they work for a free company too. Core's `arAging`,
 * `salesByCustomer`, `salesByItem` and `invoiceTaxSummary` shape them. Run inside `withOrg()`.
 *
 * Drafts and void documents never count. Documents made from marketplace orders
 * (`source = marketplace_order`) are left out unless `includeMarketplace`: their sales are
 * already in the books through the marketplace's settlements.
 */

export type InvoicingReportFilter = {
  /** Count documents made from marketplace orders too. */
  includeMarketplace?: boolean;
  /** Only this customer. */
  contactId?: string;
};

function common(filter: InvoicingReportFilter): SQL[] {
  const where: SQL[] = [notInArray(documents.status, ["draft", "void"])];
  if (!filter.includeMarketplace) where.push(ne(documents.source, MARKETPLACE_DOCUMENT_SOURCE));
  if (filter.contactId) where.push(eq(documents.contactId, filter.contactId));
  return where;
}

/** Whether any issued document came from a marketplace order (to offer the toggle at all). */
export async function hasMarketplaceDocuments(tx: Transaction): Promise<boolean> {
  const rows = await tx
    .select({ id: documents.id })
    .from(documents)
    .where(
      and(
        eq(documents.source, MARKETPLACE_DOCUMENT_SOURCE),
        notInArray(documents.status, ["draft", "void"]),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/**
 * Every receivable and credit note issued on or before `asOf`, with what had come off it by then
 * (payments and credits dated on or before `asOf`, not removed). Sales receipts are paid on the
 * spot and never owed; marketplace order invoices (with `includeMarketplace`) were paid on the
 * marketplace and count as settled.
 */
export async function agingDocuments(
  tx: Transaction,
  input: InvoicingReportFilter & { asOf: string },
): Promise<AgingDocumentInput[]> {
  const kinds = [...RECEIVABLE_DOCUMENT_KINDS, "credit_note"];
  const paidOnDoc = tx
    .select({
      documentId: documentPayments.documentId,
      amount: sql<string>`sum(${documentPayments.amount})`.as("paid_amount"),
    })
    .from(documentPayments)
    .where(and(isNull(documentPayments.voidedAt), lte(documentPayments.paidOn, input.asOf)))
    .groupBy(documentPayments.documentId)
    .as("paid_on_doc");
  const creditUsed = tx
    .select({
      documentId: sql<string>`${documentPayments.creditDocumentId}`.as("credit_document_id"),
      amount: sql<string>`sum(${documentPayments.amount})`.as("used_amount"),
    })
    .from(documentPayments)
    .where(
      and(
        isNull(documentPayments.voidedAt),
        lte(documentPayments.paidOn, input.asOf),
        sql`${documentPayments.creditDocumentId} is not null`,
      ),
    )
    .groupBy(documentPayments.creditDocumentId)
    .as("credit_used");
  const rows = await tx
    .select({
      id: documents.id,
      kind: documents.kind,
      numberText: documents.numberText,
      contactId: documents.contactId,
      contactName: contacts.name,
      currency: documents.currency,
      fxRate: documents.fxRate,
      issueDate: documents.issueDate,
      dueDate: documents.dueDate,
      total: documents.total,
      source: documents.source,
      paid: paidOnDoc.amount,
      used: creditUsed.amount,
    })
    .from(documents)
    .leftJoin(contacts, eq(contacts.id, documents.contactId))
    .leftJoin(paidOnDoc, eq(paidOnDoc.documentId, documents.id))
    .leftJoin(creditUsed, eq(creditUsed.documentId, documents.id))
    .where(
      and(...common(input), inArray(documents.kind, kinds), lte(documents.issueDate, input.asOf)),
    )
    .orderBy(asc(documents.dueDate), asc(documents.issueDate));
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind as InvoiceDocumentKind,
    numberText: r.numberText,
    contactId: r.contactId,
    contactName: r.contactName,
    currency: r.currency,
    fxRate: r.fxRate,
    issueDate: r.issueDate,
    dueDate: r.dueDate,
    total: r.total,
    // A marketplace order invoice was paid on the marketplace (it never takes payments here),
    // so it's settled in full and never shows as owed. A credit note's credit is used up by
    // invoices it paid and by refunds (stored negative).
    settled: isMarketplaceSource(r.source)
      ? r.total
      : r.kind === "credit_note"
        ? formatDecimal(parseDecimal(r.used ?? "0") - parseDecimal(r.paid ?? "0"))
        : (r.paid ?? "0"),
  }));
}

type Period = { from: string; to: string };

function salesWhere(input: InvoicingReportFilter & Period): SQL | undefined {
  return and(
    ...common(input),
    inArray(documents.kind, [...SALES_DOCUMENT_KINDS]),
    gte(documents.issueDate, input.from),
    lte(documents.issueDate, input.to),
  );
}

/** Sales documents (and credit notes) issued in the period, with their customer. */
export async function salesDocuments(
  tx: Transaction,
  input: InvoicingReportFilter & Period,
): Promise<SalesDocumentInput[]> {
  const rows = await tx
    .select({
      id: documents.id,
      kind: documents.kind,
      contactId: documents.contactId,
      contactName: contacts.name,
      currency: documents.currency,
      fxRate: documents.fxRate,
      total: documents.total,
      taxTotal: documents.taxTotal,
    })
    .from(documents)
    .leftJoin(contacts, eq(contacts.id, documents.contactId))
    .where(salesWhere(input))
    .orderBy(asc(documents.issueDate));
  return rows.map((r) => ({ ...r, kind: r.kind as InvoiceDocumentKind }));
}

/** The priced lines of the period's sales documents, with their saved item's name. */
export async function salesLines(
  tx: Transaction,
  input: InvoicingReportFilter & Period,
): Promise<SalesLineInput[]> {
  const rows = await tx
    .select({
      documentId: documentLines.documentId,
      type: documentLines.type,
      itemId: documentLines.itemId,
      itemName: invoiceItems.name,
      description: documentLines.description,
      quantity: documentLines.quantity,
      net: documentLines.net,
    })
    .from(documentLines)
    .innerJoin(documents, eq(documents.id, documentLines.documentId))
    .leftJoin(invoiceItems, eq(invoiceItems.id, documentLines.itemId))
    .where(
      and(salesWhere(input), inArray(documentLines.type, ["item", "service", "hours", "discount"])),
    )
    .orderBy(asc(documentLines.documentId), asc(documentLines.position));
  return rows.map((r) => ({ ...r, type: r.type as LineType }));
}

/**
 * The period's sales documents with their tax per rate, worked out again with core's
 * `computeTotals` from the stored lines. Tax rates are fixed once created, so this is exactly the
 * tax each document was issued with.
 */
export async function taxDocuments(
  tx: Transaction,
  input: InvoicingReportFilter & Period,
): Promise<TaxDocumentInput[]> {
  const where = salesWhere(input);
  const [docs, lines, rates] = await Promise.all([
    tx
      .select({
        id: documents.id,
        kind: documents.kind,
        currency: documents.currency,
        fxRate: documents.fxRate,
        taxMode: documents.taxMode,
        discount: documents.discount,
        shipping: documents.shipping,
        shippingTaxRateIds: documents.shippingTaxRateIds,
        taxTotal: documents.taxTotal,
      })
      .from(documents)
      .where(where)
      .orderBy(asc(documents.issueDate)),
    tx
      .select({
        documentId: documentLines.documentId,
        type: documentLines.type,
        quantity: documentLines.quantity,
        unitPrice: documentLines.unitPrice,
        discount: documentLines.discount,
        taxRateIds: documentLines.taxRateIds,
      })
      .from(documentLines)
      .innerJoin(documents, eq(documents.id, documentLines.documentId))
      .where(where)
      .orderBy(asc(documentLines.documentId), asc(documentLines.position)),
    taxRefsById(tx),
  ]);
  const byDoc = new Map<string, typeof lines>();
  for (const l of lines) {
    const list = byDoc.get(l.documentId) ?? [];
    list.push(l);
    byDoc.set(l.documentId, list);
  }
  const refs = (ids: readonly string[]) =>
    ids.flatMap((id) => {
      const r = rates.get(id);
      return r ? [{ id: r.id, name: r.name, rate: r.rate }] : [];
    });
  return docs.map((d) => {
    const totals = computeTotals({
      currency: d.currency,
      taxMode: d.taxMode === "inclusive" ? "inclusive" : "exclusive",
      discount: d.discount,
      shipping: d.shipping ? { amount: d.shipping, taxes: refs(d.shippingTaxRateIds) } : null,
      lines: (byDoc.get(d.id) ?? []).map((l) => ({
        type: l.type as LineType,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        discount: l.discount,
        taxes: refs(l.taxRateIds),
      })),
    });
    return {
      id: d.id,
      kind: d.kind as InvoiceDocumentKind,
      currency: d.currency,
      fxRate: d.fxRate,
      taxTotal: d.taxTotal,
      taxes: totals.taxes.map((t) => ({
        id: t.id,
        name: t.name,
        rate: t.rate,
        taxable: t.taxable,
        amount: t.amount,
      })),
    };
  });
}
