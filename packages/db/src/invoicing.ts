import {
  type DocumentStatus,
  defaultSeries,
  type InvoiceDocumentKind,
  isOpen,
} from "@bookalyze/core";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import type { Database, Transaction } from "./client";
import { contacts } from "./schema/accounting";
import { orderInvoices } from "./schema/commerce";
import { organizationBranding } from "./schema/entity";
import {
  documentEvents,
  documentLines,
  documentPayments,
  documentPresets,
  documentSeries,
  documents,
  invoiceItems,
  invoiceTemplates,
  invoicingSettings,
  type PaymentMethod,
  recurringProfiles,
} from "./schema/invoicing";

/**
 * Invoicing (docs/INVOICING.md): settings, number series, saved items, presets, documents with
 * their lines, payments and timeline. Run inside `withOrg()` unless noted. Totals are worked out by
 * the caller with core's `computeTotals` and stored as given; posting to the books is done by the
 * server, which links the entry here.
 */

export class InvoicingError extends Error {
  constructor(
    message: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = "InvoicingError";
  }
}

// ---------------------------------------------------------------------------------------------
// Settings

export type InvoicingSettingsRow = typeof invoicingSettings.$inferSelect;

export async function getInvoicingSettings(tx: Transaction): Promise<InvoicingSettingsRow | null> {
  const [row] = await tx.select().from(invoicingSettings).limit(1);
  return row ?? null;
}

export type InvoicingSettingsPatch = Partial<
  Omit<InvoicingSettingsRow, "organizationId" | "updatedAt" | "updatedBy">
>;

export async function saveInvoicingSettings(
  tx: Transaction,
  input: { orgId: string; userId: string | null; patch: InvoicingSettingsPatch },
): Promise<InvoicingSettingsRow> {
  const [row] = await tx
    .insert(invoicingSettings)
    .values({ organizationId: input.orgId, updatedBy: input.userId, ...input.patch })
    .onConflictDoUpdate({
      target: invoicingSettings.organizationId,
      set: { ...input.patch, updatedBy: input.userId, updatedAt: new Date() },
    })
    .returning();
  if (!row) throw new InvoicingError("The invoicing settings weren't saved.");
  return row;
}

// ---------------------------------------------------------------------------------------------
// Number series

export type SeriesRow = typeof documentSeries.$inferSelect;

export async function listSeries(tx: Transaction): Promise<SeriesRow[]> {
  return tx.select().from(documentSeries).orderBy(asc(documentSeries.kind));
}

/** The prefix and suffix a kind starts with: invoices take the Brand page's invoice numbering. */
async function startingSeries(tx: Transaction, kind: InvoiceDocumentKind) {
  const fallback = defaultSeries(kind);
  if (kind !== "invoice") return fallback;
  const [brand] = await tx
    .select({
      prefix: organizationBranding.invoicePrefix,
      suffix: organizationBranding.invoiceSuffix,
    })
    .from(organizationBranding)
    .limit(1);
  return { kind, prefix: brand?.prefix ?? fallback.prefix, suffix: brand?.suffix ?? "" };
}

export async function getSeries(
  tx: Transaction,
  kind: InvoiceDocumentKind,
): Promise<{ prefix: string; suffix: string; nextNumber: number }> {
  const [row] = await tx.select().from(documentSeries).where(eq(documentSeries.kind, kind));
  if (row) return row;
  const start = await startingSeries(tx, kind);
  return { prefix: start.prefix, suffix: start.suffix, nextNumber: 1 };
}

export async function saveSeries(
  tx: Transaction,
  input: { orgId: string; kind: InvoiceDocumentKind; prefix: string; suffix: string },
): Promise<void> {
  await tx
    .insert(documentSeries)
    .values({
      organizationId: input.orgId,
      kind: input.kind,
      prefix: input.prefix,
      suffix: input.suffix,
    })
    .onConflictDoUpdate({
      target: [documentSeries.organizationId, documentSeries.kind],
      set: { prefix: input.prefix, suffix: input.suffix, updatedAt: new Date() },
    });
  if (input.kind === "invoice") {
    // One line of invoice numbers: order invoices print with the same prefix and suffix.
    await tx
      .update(organizationBranding)
      .set({ invoicePrefix: input.prefix, invoiceSuffix: input.suffix });
  }
}

/** Advisory lock key for a kind's series. Invoices share the order invoices' lock. */
function seriesLock(orgId: string, kind: InvoiceDocumentKind): string {
  return kind === "invoice" ? `invoice:${orgId}` : `document:${kind}:${orgId}`;
}

/**
 * Hands out the next number in a kind's series and moves the counter on, under a lock, so two
 * people issuing at once never get the same number. Invoices continue after the highest number
 * any invoice has used, order invoices included.
 */
export async function nextDocumentNumber(
  tx: Transaction,
  orgId: string,
  kind: InvoiceDocumentKind,
): Promise<{ number: number; prefix: string; suffix: string }> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${seriesLock(orgId, kind)}))`);
  const start = await startingSeries(tx, kind);
  await tx
    .insert(documentSeries)
    .values({ organizationId: orgId, kind, prefix: start.prefix, suffix: start.suffix })
    .onConflictDoNothing();
  const [series] = await tx.select().from(documentSeries).where(eq(documentSeries.kind, kind));
  if (!series) throw new InvoicingError("The number series wasn't found.");

  const [used] = await tx
    .select({ n: sql<number>`coalesce(max(${documents.number}), 0)` })
    .from(documents)
    .where(eq(documents.kind, kind));
  let floor = Number(used?.n ?? 0) + 1;
  if (kind === "invoice") {
    const [orders] = await tx
      .select({ n: sql<number>`coalesce(max(${orderInvoices.invoiceNumber}), 0)` })
      .from(orderInvoices);
    floor = Math.max(floor, Number(orders?.n ?? 0) + 1);
  }
  const number = Math.max(series.nextNumber, floor);
  await tx
    .update(documentSeries)
    .set({ nextNumber: number + 1, updatedAt: new Date() })
    .where(eq(documentSeries.kind, kind));
  return { number, prefix: series.prefix, suffix: series.suffix };
}

/**
 * Moves a series' next number on (say, to continue from another app). Numbers never go back: the
 * next number can't be at or below one already handed out.
 */
export async function setSeriesNextNumber(
  tx: Transaction,
  input: { orgId: string; kind: InvoiceDocumentKind; nextNumber: number },
): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${seriesLock(input.orgId, input.kind)}))`,
  );
  const current = await getSeries(tx, input.kind);
  const [used] = await tx
    .select({ n: sql<number>`coalesce(max(${documents.number}), 0)` })
    .from(documents)
    .where(eq(documents.kind, input.kind));
  let floor = Math.max(current.nextNumber, Number(used?.n ?? 0) + 1);
  if (input.kind === "invoice") {
    const [orders] = await tx
      .select({ n: sql<number>`coalesce(max(${orderInvoices.invoiceNumber}), 0)` })
      .from(orderInvoices);
    floor = Math.max(floor, Number(orders?.n ?? 0) + 1);
  }
  if (input.nextNumber < floor) {
    throw new InvoicingError(
      `Numbers never go back: the next one can't be below ${floor}.`,
      "nextNumber",
    );
  }
  await tx
    .insert(documentSeries)
    .values({
      organizationId: input.orgId,
      kind: input.kind,
      prefix: current.prefix,
      suffix: current.suffix,
      nextNumber: input.nextNumber,
    })
    .onConflictDoUpdate({
      target: [documentSeries.organizationId, documentSeries.kind],
      set: { nextNumber: input.nextNumber, updatedAt: new Date() },
    });
}

// ---------------------------------------------------------------------------------------------
// Saved items

export type InvoiceItemRow = typeof invoiceItems.$inferSelect;

export async function listInvoiceItems(
  tx: Transaction,
  options: { search?: string; includeArchived?: boolean } = {},
): Promise<InvoiceItemRow[]> {
  const where: SQL[] = [];
  if (!options.includeArchived) where.push(eq(invoiceItems.isArchived, false));
  if (options.search?.trim()) {
    const q = `%${options.search.trim()}%`;
    const match = or(ilike(invoiceItems.name, q), ilike(invoiceItems.sku, q));
    if (match) where.push(match);
  }
  return tx
    .select()
    .from(invoiceItems)
    .where(where.length ? and(...where) : undefined)
    .orderBy(asc(sql`lower(${invoiceItems.name})`));
}

export type InvoiceItemInput = {
  name: string;
  description?: string | null;
  kind: "product" | "service";
  sku?: string | null;
  unit?: string | null;
  unitPrice: string;
  currency?: string | null;
  taxRateIds?: string[];
  incomeAccountId?: string | null;
  productId?: string | null;
};

export async function saveInvoiceItem(
  tx: Transaction,
  input: { orgId: string; userId: string | null; id?: string | null; item: InvoiceItemInput },
): Promise<InvoiceItemRow> {
  const values = {
    name: input.item.name.trim(),
    description: input.item.description ?? null,
    kind: input.item.kind,
    sku: input.item.sku ?? null,
    unit: input.item.unit ?? null,
    unitPrice: input.item.unitPrice,
    currency: input.item.currency ?? null,
    taxRateIds: input.item.taxRateIds ?? [],
    incomeAccountId: input.item.incomeAccountId ?? null,
    productId: input.item.productId ?? null,
  };
  try {
    if (input.id) {
      const [row] = await tx
        .update(invoiceItems)
        .set(values)
        .where(eq(invoiceItems.id, input.id))
        .returning();
      if (!row) throw new InvoicingError("That item wasn't found.");
      return row;
    }
    const [row] = await tx
      .insert(invoiceItems)
      .values({ ...values, organizationId: input.orgId, createdBy: input.userId })
      .returning();
    if (!row) throw new InvoicingError("The item wasn't saved.");
    return row;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new InvoicingError(`There's already an item called "${values.name}".`, "name");
    }
    throw error;
  }
}

export async function setInvoiceItemArchived(tx: Transaction, id: string, archived: boolean) {
  await tx.update(invoiceItems).set({ isArchived: archived }).where(eq(invoiceItems.id, id));
}

/** Saved items by name (any case), for agents that name items instead of picking them. */
export async function findInvoiceItemsByName(
  tx: Transaction,
  names: readonly string[],
): Promise<Map<string, InvoiceItemRow>> {
  if (names.length === 0) return new Map();
  const lowered = [...new Set(names.map((n) => n.trim().toLowerCase()))];
  const rows = await tx
    .select()
    .from(invoiceItems)
    .where(
      and(
        eq(invoiceItems.isArchived, false),
        inArray(sql<string>`lower(${invoiceItems.name})`, lowered),
      ),
    );
  return new Map(rows.map((r) => [r.name.toLowerCase(), r]));
}

// ---------------------------------------------------------------------------------------------
// Presets

export type PresetRow = typeof documentPresets.$inferSelect;

export async function listPresets(
  tx: Transaction,
  kind?: InvoiceDocumentKind,
): Promise<PresetRow[]> {
  return tx
    .select()
    .from(documentPresets)
    .where(kind ? eq(documentPresets.kind, kind) : undefined)
    .orderBy(asc(sql`lower(${documentPresets.name})`));
}

export async function countPresets(tx: Transaction): Promise<number> {
  const [row] = await tx.select({ n: count() }).from(documentPresets);
  return Number(row?.n ?? 0);
}

export async function savePreset(
  tx: Transaction,
  input: {
    orgId: string;
    userId: string | null;
    id?: string | null;
    name: string;
    kind: InvoiceDocumentKind;
    data: Record<string, unknown>;
  },
): Promise<PresetRow> {
  try {
    if (input.id) {
      const [row] = await tx
        .update(documentPresets)
        .set({ name: input.name.trim(), kind: input.kind, data: input.data })
        .where(eq(documentPresets.id, input.id))
        .returning();
      if (!row) throw new InvoicingError("That preset wasn't found.");
      return row;
    }
    const [row] = await tx
      .insert(documentPresets)
      .values({
        organizationId: input.orgId,
        createdBy: input.userId,
        name: input.name.trim(),
        kind: input.kind,
        data: input.data,
      })
      .returning();
    if (!row) throw new InvoicingError("The preset wasn't saved.");
    return row;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new InvoicingError(`There's already a preset called "${input.name.trim()}".`, "name");
    }
    throw error;
  }
}

export async function deletePreset(tx: Transaction, id: string): Promise<void> {
  await tx.delete(documentPresets).where(eq(documentPresets.id, id));
}

// ---------------------------------------------------------------------------------------------
// Templates (Invoicing Pro)

export type TemplateRow = typeof invoiceTemplates.$inferSelect;

export async function listTemplates(
  tx: Transaction,
  options: { includeArchived?: boolean } = {},
): Promise<TemplateRow[]> {
  return tx
    .select()
    .from(invoiceTemplates)
    .where(options.includeArchived ? undefined : eq(invoiceTemplates.isArchived, false))
    .orderBy(asc(sql`lower(${invoiceTemplates.name})`));
}

export async function getTemplate(tx: Transaction, id: string): Promise<TemplateRow | null> {
  const [row] = await tx.select().from(invoiceTemplates).where(eq(invoiceTemplates.id, id));
  return row ?? null;
}

export async function saveTemplate(
  tx: Transaction,
  input: {
    orgId: string;
    userId: string | null;
    id?: string | null;
    name: string;
    engine: "design" | "html";
    basedOn?: string | null;
    design?: Record<string, unknown> | null;
    html?: string | null;
    css?: string | null;
  },
): Promise<TemplateRow> {
  const values = {
    name: input.name.trim(),
    engine: input.engine,
    basedOn: input.basedOn ?? null,
    design: input.engine === "design" ? (input.design ?? null) : null,
    html: input.engine === "html" ? (input.html ?? null) : null,
    css: input.engine === "html" ? (input.css ?? null) : null,
  };
  if (input.id) {
    const [row] = await tx
      .update(invoiceTemplates)
      .set(values)
      .where(eq(invoiceTemplates.id, input.id))
      .returning();
    if (!row) throw new InvoicingError("That template wasn't found.");
    return row;
  }
  const [row] = await tx
    .insert(invoiceTemplates)
    .values({ ...values, organizationId: input.orgId, createdBy: input.userId })
    .returning();
  if (!row) throw new InvoicingError("The template wasn't saved.");
  return row;
}

export async function setTemplateArchived(tx: Transaction, id: string, archived: boolean) {
  await tx
    .update(invoiceTemplates)
    .set({ isArchived: archived })
    .where(eq(invoiceTemplates.id, id));
}

// ---------------------------------------------------------------------------------------------
// Documents

export type DocumentRow = typeof documents.$inferSelect;
export type DocumentLineRow = typeof documentLines.$inferSelect;
export type DocumentPaymentRow = typeof documentPayments.$inferSelect;
export type DocumentEventRow = typeof documentEvents.$inferSelect;

export type DocumentLineWrite = Omit<
  typeof documentLines.$inferInsert,
  "id" | "organizationId" | "documentId" | "position"
>;

/** Everything about a document a draft can change, with its totals already worked out. */
export type DocumentWrite = Omit<
  typeof documents.$inferInsert,
  | "id"
  | "organizationId"
  | "number"
  | "numberText"
  | "status"
  | "amountPaid"
  | "journalEntryId"
  | "storageKey"
  | "fileName"
  | "shareToken"
  | "issuedAt"
  | "sentAt"
  | "viewedAt"
  | "paidAt"
  | "voidedAt"
  | "lastRemindedAt"
  | "createdBy"
  | "updatedBy"
  | "createdAt"
  | "updatedAt"
> & { lines: DocumentLineWrite[] };

async function writeLines(
  tx: Transaction,
  orgId: string,
  documentId: string,
  lines: DocumentLineWrite[],
) {
  await tx.delete(documentLines).where(eq(documentLines.documentId, documentId));
  if (lines.length === 0) return;
  await tx
    .insert(documentLines)
    .values(lines.map((l, position) => ({ ...l, organizationId: orgId, documentId, position })));
}

export async function createDocument(
  tx: Transaction,
  input: { orgId: string; userId: string | null; document: DocumentWrite },
): Promise<DocumentRow> {
  const { lines, ...doc } = input.document;
  const [row] = await tx
    .insert(documents)
    .values({
      ...doc,
      organizationId: input.orgId,
      status: "draft",
      createdBy: input.userId,
      updatedBy: input.userId,
    })
    .returning();
  if (!row) throw new InvoicingError("The document wasn't saved.");
  await writeLines(tx, input.orgId, row.id, lines);
  await addDocumentEvent(tx, {
    orgId: input.orgId,
    documentId: row.id,
    type: "created",
    userId: input.userId,
    data: { source: doc.source ?? "manual" },
  });
  return row;
}

/** Replaces a draft's details and lines. Issued documents can't change this way. */
export async function updateDraftDocument(
  tx: Transaction,
  input: { orgId: string; userId: string | null; id: string; document: DocumentWrite },
): Promise<DocumentRow> {
  // Locked for the rest of the transaction, so issuing it at the same moment waits, and then
  // finds it changed or finds it issued and refuses; the lines below are only rewritten while it
  // is still a draft.
  const [current] = await tx
    .select()
    .from(documents)
    .where(eq(documents.id, input.id))
    .for("update");
  if (!current) throw new InvoicingError("That document wasn't found.");
  const notDraft = "Only drafts can be edited. Make a credit note to correct it.";
  if (current.status !== "draft") throw new InvoicingError(notDraft);
  const { lines, ...doc } = input.document;
  const [row] = await tx
    .update(documents)
    .set({ ...doc, updatedBy: input.userId })
    .where(and(eq(documents.id, input.id), eq(documents.status, "draft")))
    .returning();
  if (!row) throw new InvoicingError(notDraft);
  await writeLines(tx, input.orgId, row.id, lines);
  return row;
}

export async function deleteDraftDocument(tx: Transaction, id: string): Promise<void> {
  const deleted = await tx
    .delete(documents)
    .where(and(eq(documents.id, id), eq(documents.status, "draft")))
    .returning({ id: documents.id });
  if (deleted.length === 0)
    throw new InvoicingError("Only drafts can be deleted. Void it instead.");
}

export async function getDocumentRow(tx: Transaction, id: string): Promise<DocumentRow | null> {
  const [row] = await tx.select().from(documents).where(eq(documents.id, id));
  return row ?? null;
}

/** A document by its printed number ("INV-0012") or running number within a kind. */
export async function findDocumentByNumber(
  tx: Transaction,
  numberText: string,
): Promise<DocumentRow | null> {
  const [row] = await tx
    .select()
    .from(documents)
    .where(sql`lower(${documents.numberText}) = ${numberText.trim().toLowerCase()}`)
    .limit(1);
  return row ?? null;
}

export type DocumentDetail = DocumentRow & {
  lines: DocumentLineRow[];
  payments: DocumentPaymentRow[];
  events: DocumentEventRow[];
  contact: { id: string; name: string; contactName: string | null; email: string | null } | null;
};

export async function getDocument(tx: Transaction, id: string): Promise<DocumentDetail | null> {
  const doc = await getDocumentRow(tx, id);
  if (!doc) return null;
  const [lines, payments, events, contact] = await Promise.all([
    tx
      .select()
      .from(documentLines)
      .where(eq(documentLines.documentId, id))
      .orderBy(asc(documentLines.position)),
    tx
      .select()
      .from(documentPayments)
      .where(eq(documentPayments.documentId, id))
      .orderBy(asc(documentPayments.paidOn), asc(documentPayments.createdAt)),
    tx
      .select()
      .from(documentEvents)
      .where(eq(documentEvents.documentId, id))
      .orderBy(asc(documentEvents.at)),
    doc.contactId
      ? tx
          .select({
            id: contacts.id,
            name: contacts.name,
            contactName: contacts.contactName,
            email: contacts.email,
          })
          .from(contacts)
          .where(eq(contacts.id, doc.contactId))
      : Promise.resolve([]),
  ]);
  return { ...doc, lines, payments, events, contact: contact[0] ?? null };
}

export type DocumentListFilter = {
  kinds?: InvoiceDocumentKind[];
  statuses?: DocumentStatus[];
  /** Open and past due on `today`. */
  overdueOn?: string;
  /** Quotes still open but past their valid-until date on `today`. */
  expiredOn?: string;
  /** Leave out quotes past their valid-until date on `today` (the "open" tab). */
  notExpiredOn?: string;
  contactId?: string;
  search?: string;
  from?: string;
  to?: string;
  /**
   * Archived (void documents put away): left out by default; `true` lists only them, `"any"`
   * both.
   */
  archived?: boolean | "any";
  limit?: number;
  offset?: number;
};

export type DocumentListRow = Pick<
  DocumentRow,
  | "id"
  | "kind"
  | "number"
  | "numberText"
  | "status"
  | "contactId"
  | "currency"
  | "issueDate"
  | "dueDate"
  | "expiryDate"
  | "total"
  | "amountPaid"
  | "sentAt"
  | "viewedAt"
  | "createdAt"
  | "source"
  | "archivedAt"
> & {
  contactName: string | null;
  /** Marketplace order invoices: where it was paid ("Amazon.ae"). */
  marketplace: string | null;
};

/** The customer's name, or a marketplace buyer's (marketplace documents have no contact). */
const listContactName = sql<
  string | null
>`coalesce(${contacts.name}, nullif(${documents.data}->'orderInvoice'->'buyer'->>'name', ''), nullif(${documents.data}->'orderInvoice'->'buyer'->>'company', ''))`;
const listMarketplace = sql<
  string | null
>`case when ${documents.source} = 'marketplace_order' then ${documents.data}->'order'->>'marketplace' end`;

function listWhere(filter: DocumentListFilter): SQL | undefined {
  const where: SQL[] = [];
  if (filter.archived === true) where.push(isNotNull(documents.archivedAt));
  else if (filter.archived !== "any") where.push(isNull(documents.archivedAt));
  if (filter.kinds?.length) where.push(inArray(documents.kind, filter.kinds));
  if (filter.statuses?.length) where.push(inArray(documents.status, filter.statuses));
  if (filter.overdueOn) {
    where.push(inArray(documents.status, ["issued", "sent", "viewed", "partly_paid"]));
    where.push(lt(documents.dueDate, filter.overdueOn));
  }
  if (filter.expiredOn) {
    where.push(inArray(documents.status, ["issued", "sent", "viewed"]));
    where.push(lt(documents.expiryDate, filter.expiredOn));
  }
  if (filter.notExpiredOn) {
    const fresh = or(isNull(documents.expiryDate), gte(documents.expiryDate, filter.notExpiredOn));
    if (fresh) where.push(fresh);
  }
  if (filter.contactId) where.push(eq(documents.contactId, filter.contactId));
  if (filter.from) where.push(gte(documents.issueDate, filter.from));
  if (filter.to) where.push(lte(documents.issueDate, filter.to));
  if (filter.search?.trim()) {
    const q = `%${filter.search.trim()}%`;
    const match = or(
      ilike(documents.numberText, q),
      ilike(documents.reference, q),
      ilike(documents.poNumber, q),
      ilike(contacts.name, q),
      sql`${documents.data}->'orderInvoice'->'buyer'->>'name' ilike ${q}`,
    );
    if (match) where.push(match);
  }
  return where.length ? and(...where) : undefined;
}

export async function listDocuments(
  tx: Transaction,
  filter: DocumentListFilter = {},
): Promise<{ rows: DocumentListRow[]; total: number }> {
  const where = listWhere(filter);
  const [rows, totals] = await Promise.all([
    tx
      .select({
        id: documents.id,
        kind: documents.kind,
        number: documents.number,
        numberText: documents.numberText,
        status: documents.status,
        contactId: documents.contactId,
        contactName: listContactName,
        currency: documents.currency,
        issueDate: documents.issueDate,
        dueDate: documents.dueDate,
        expiryDate: documents.expiryDate,
        total: documents.total,
        amountPaid: documents.amountPaid,
        sentAt: documents.sentAt,
        viewedAt: documents.viewedAt,
        createdAt: documents.createdAt,
        source: documents.source,
        archivedAt: documents.archivedAt,
        marketplace: listMarketplace,
      })
      .from(documents)
      .leftJoin(contacts, eq(contacts.id, documents.contactId))
      .where(where)
      .orderBy(desc(documents.issueDate), desc(documents.createdAt))
      .limit(filter.limit ?? 50)
      .offset(filter.offset ?? 0),
    tx
      .select({ n: count() })
      .from(documents)
      .leftJoin(contacts, eq(contacts.id, documents.contactId))
      .where(where),
  ]);
  return { rows, total: Number(totals[0]?.n ?? 0) };
}

/**
 * The customer-link tokens of issued documents among `ids`, by id (drafts have none). Kept out
 * of `listDocuments`, whose rows the public API returns as they are.
 */
export async function documentShareTokens(
  tx: Transaction,
  ids: string[],
): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = await tx
    .select({ id: documents.id, shareToken: documents.shareToken })
    .from(documents)
    .where(and(inArray(documents.id, ids), ne(documents.status, "draft")));
  return new Map(rows.flatMap((r) => (r.shareToken ? [[r.id, r.shareToken] as const] : [])));
}

/**
 * Counts per status for a set of kinds, for list tabs. Archived documents count only as
 * `archived`.
 */
export async function documentStatusCounts(
  tx: Transaction,
  kinds: InvoiceDocumentKind[],
  today: string,
): Promise<Record<string, number>> {
  const archived = sql<boolean>`${documents.archivedAt} is not null`;
  const rows = await tx
    .select({ status: documents.status, archived, n: count() })
    .from(documents)
    .where(inArray(documents.kind, kinds))
    .groupBy(documents.status, archived);
  const out: Record<string, number> = { archived: 0 };
  for (const r of rows) {
    if (r.archived) out.archived = (out.archived ?? 0) + Number(r.n);
    else out[r.status] = (out[r.status] ?? 0) + Number(r.n);
  }
  const [overdue] = await tx
    .select({ n: count() })
    .from(documents)
    .where(listWhere({ kinds, overdueOn: today }));
  out.overdue = Number(overdue?.n ?? 0);
  const [expired] = await tx
    .select({ n: count() })
    .from(documents)
    .where(listWhere({ kinds, expiredOn: today }));
  out.expired = Number(expired?.n ?? 0);
  return out;
}

/** Marks a draft issued with its number, printed snapshot and file. */
export async function markDocumentIssued(
  tx: Transaction,
  input: {
    id: string;
    userId: string | null;
    number: number;
    numberText: string;
    data: Record<string, unknown>;
    fxRate: string | null;
    shareToken: string;
    journalEntryId?: string | null;
    storageKey?: string | null;
    fileName?: string | null;
    status?: DocumentStatus;
  },
): Promise<DocumentRow> {
  const [row] = await tx
    .update(documents)
    .set({
      status: input.status ?? "issued",
      number: input.number,
      numberText: input.numberText,
      data: input.data,
      fxRate: input.fxRate,
      shareToken: input.shareToken,
      journalEntryId: input.journalEntryId ?? null,
      storageKey: input.storageKey ?? null,
      fileName: input.fileName ?? null,
      issuedAt: new Date(),
      updatedBy: input.userId,
    })
    .where(and(eq(documents.id, input.id), eq(documents.status, "draft")))
    .returning();
  if (!row) throw new InvoicingError("Only a draft can be issued.");
  return row;
}

/** Changes the status (and any of its timestamps) of an issued document. */
export async function setDocumentStatus(
  tx: Transaction,
  id: string,
  patch: Partial<
    Pick<
      DocumentRow,
      | "status"
      | "sentAt"
      | "viewedAt"
      | "paidAt"
      | "voidedAt"
      | "lastRemindedAt"
      | "amountPaid"
      | "storageKey"
      | "fileName"
      | "shareToken"
      | "journalEntryId"
      | "updatedBy"
    >
  >,
): Promise<void> {
  await tx.update(documents).set(patch).where(eq(documents.id, id));
}

export async function addDocumentEvent(
  tx: Transaction,
  input: {
    orgId: string;
    documentId: string;
    type: string;
    userId?: string | null;
    data?: Record<string, unknown>;
  },
): Promise<void> {
  await tx.insert(documentEvents).values({
    organizationId: input.orgId,
    documentId: input.documentId,
    type: input.type,
    userId: input.userId ?? null,
    data: input.data ?? {},
  });
}

/**
 * Puts a void document away, or brings it back. Archiving changes nothing else: it keeps its
 * number, its entries (and their reversal) and its timeline, and opens as before from its link;
 * it only leaves the document lists. Returns false when it was already that way.
 */
export async function setDocumentArchived(
  tx: Transaction,
  input: { orgId: string; userId: string | null; id: string; archived: boolean },
): Promise<boolean> {
  const [doc] = await tx
    .select({ status: documents.status, archivedAt: documents.archivedAt })
    .from(documents)
    .where(eq(documents.id, input.id))
    .for("update");
  if (!doc) throw new InvoicingError("That document wasn't found.");
  if (input.archived && doc.status !== "void") {
    throw new InvoicingError(
      doc.status === "draft"
        ? "Delete a draft you don't need instead."
        : "Only void documents can be archived. Void it first.",
    );
  }
  if (Boolean(doc.archivedAt) === input.archived) return false;
  await tx
    .update(documents)
    .set({ archivedAt: input.archived ? new Date() : null, updatedBy: input.userId })
    .where(eq(documents.id, input.id));
  await addDocumentEvent(tx, {
    orgId: input.orgId,
    documentId: input.id,
    type: input.archived ? "archived" : "unarchived",
    userId: input.userId,
  });
  return true;
}

/** Archives every void document of these kinds that's still listed. Returns their ids. */
export async function archiveVoidDocuments(
  tx: Transaction,
  input: { orgId: string; userId: string | null; kinds: InvoiceDocumentKind[] },
): Promise<string[]> {
  if (input.kinds.length === 0) return [];
  const rows = await tx
    .update(documents)
    .set({ archivedAt: new Date(), updatedBy: input.userId })
    .where(
      and(
        inArray(documents.kind, input.kinds),
        eq(documents.status, "void"),
        isNull(documents.archivedAt),
      ),
    )
    .returning({ id: documents.id });
  if (rows.length) {
    await tx.insert(documentEvents).values(
      rows.map((r) => ({
        organizationId: input.orgId,
        documentId: r.id,
        type: "archived",
        userId: input.userId,
        data: { all: true },
      })),
    );
  }
  return rows.map((r) => r.id);
}

/** Documents made from this one (an invoice from a quote, credit notes on an invoice). */
export async function relatedDocuments(tx: Transaction, id: string): Promise<DocumentListRow[]> {
  return tx
    .select({
      id: documents.id,
      kind: documents.kind,
      number: documents.number,
      numberText: documents.numberText,
      status: documents.status,
      contactId: documents.contactId,
      contactName: listContactName,
      currency: documents.currency,
      issueDate: documents.issueDate,
      dueDate: documents.dueDate,
      expiryDate: documents.expiryDate,
      total: documents.total,
      amountPaid: documents.amountPaid,
      sentAt: documents.sentAt,
      viewedAt: documents.viewedAt,
      createdAt: documents.createdAt,
      source: documents.source,
      archivedAt: documents.archivedAt,
      marketplace: listMarketplace,
    })
    .from(documents)
    .leftJoin(contacts, eq(contacts.id, documents.contactId))
    .where(eq(documents.relatedDocumentId, id))
    .orderBy(asc(documents.createdAt));
}

// ---------------------------------------------------------------------------------------------
// Payments

export async function insertDocumentPayment(
  tx: Transaction,
  input: {
    orgId: string;
    userId: string | null;
    documentId: string;
    amount: string;
    paidOn: string;
    method: PaymentMethod;
    accountId?: string | null;
    fxRate?: string | null;
    reference?: string | null;
    notes?: string | null;
    creditDocumentId?: string | null;
    journalEntryId?: string | null;
    stripePaymentIntentId?: string | null;
    fee?: string | null;
  },
): Promise<DocumentPaymentRow> {
  const [row] = await tx
    .insert(documentPayments)
    .values({
      organizationId: input.orgId,
      createdBy: input.userId,
      documentId: input.documentId,
      amount: input.amount,
      paidOn: input.paidOn,
      method: input.method,
      accountId: input.accountId ?? null,
      fxRate: input.fxRate ?? null,
      reference: input.reference ?? null,
      notes: input.notes ?? null,
      creditDocumentId: input.creditDocumentId ?? null,
      journalEntryId: input.journalEntryId ?? null,
      stripePaymentIntentId: input.stripePaymentIntentId ?? null,
      fee: input.fee ?? null,
    })
    .returning();
  if (!row) throw new InvoicingError("The payment wasn't saved.");
  return row;
}

export async function voidDocumentPayment(
  tx: Transaction,
  id: string,
): Promise<DocumentPaymentRow> {
  const [row] = await tx
    .update(documentPayments)
    .set({ voidedAt: new Date() })
    .where(and(eq(documentPayments.id, id), isNull(documentPayments.voidedAt)))
    .returning();
  if (!row) throw new InvoicingError("That payment wasn't found or is already removed.");
  return row;
}

/** What has been paid on a document so far (payments not removed), in its currency. */
export async function documentPaidTotal(tx: Transaction, documentId: string): Promise<string> {
  const [row] = await tx
    .select({ total: sql<string>`coalesce(sum(${documentPayments.amount}), 0)::text` })
    .from(documentPayments)
    .where(and(eq(documentPayments.documentId, documentId), isNull(documentPayments.voidedAt)));
  return row?.total ?? "0";
}

// ---------------------------------------------------------------------------------------------
// Recurring

export type RecurringProfileRow = typeof recurringProfiles.$inferSelect;

export async function listRecurringProfiles(tx: Transaction): Promise<RecurringProfileRow[]> {
  return tx.select().from(recurringProfiles).orderBy(asc(recurringProfiles.nextOn));
}

/** Active profiles due on or before `today`. */
export async function dueRecurringProfiles(
  tx: Transaction,
  today: string,
): Promise<RecurringProfileRow[]> {
  return tx
    .select()
    .from(recurringProfiles)
    .where(and(eq(recurringProfiles.status, "active"), lte(recurringProfiles.nextOn, today)));
}

// ---------------------------------------------------------------------------------------------
// Outside any tenant

/**
 * The company and document behind a customer's link, or null (drafts and unknown tokens). Outside
 * any tenant: the hosted page has only the token. Goes through `document_by_token`.
 */
export async function documentByToken(
  db: Database,
  token: string,
): Promise<{ orgId: string; documentId: string } | null> {
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(token)) return null;
  const result = await db.execute<{ organization_id: string; document_id: string }>(
    sql`select organization_id, document_id from document_by_token(${token})`,
  );
  const row = result.rows[0];
  return row ? { orgId: row.organization_id, documentId: row.document_id } : null;
}

/** Companies the invoicing job has work for (recurring due, reminders near). */
export async function invoicingDueOrgs(db: Database): Promise<string[]> {
  const result = await db.execute<{ organization_id: string }>(
    sql`select organization_id from invoicing_due_orgs()`,
  );
  return result.rows.map((r) => r.organization_id);
}

/** Whether a document is still waiting on the customer (for reminders and the overview). */
export function documentIsOpen(doc: Pick<DocumentRow, "status">): boolean {
  return isOpen(doc.status as DocumentStatus);
}

/** Drizzle wraps driver errors, so the Postgres code can be on the error or on its cause. */
function isUniqueViolation(error: unknown): boolean {
  const cause = (error as { cause?: { code?: string } }).cause;
  return cause?.code === "23505" || (error as { code?: string }).code === "23505";
}
