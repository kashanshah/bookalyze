import {
  type AmazonOrder,
  marketplaceDocumentFields,
  prepareOrderInvoice,
  readOrderInvoiceSnapshot,
} from "@bookalyze/core";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createConnection } from "../banking";
import { createDb, type Transaction, withOrg } from "../client";
import { saveAmazonChannels, upsertOrders } from "../commerce";
import { listInvoiceRequests, recordInvoiceRequest } from "../invoice-requests";
import {
  adoptLegacyOrderInvoice,
  getMarketplaceDocument,
  insertOrderInvoice,
  markMarketplaceDocumentSent,
  nextMarketplaceNumber,
  saveMarketplaceDocument,
} from "../invoices";
import { listDocuments } from "../invoicing";
import { recordDocumentPayment, voidDocument } from "../invoicing-books";
import * as schema from "../schema";

/**
 * Invoicing PR 8: order invoices are documents (`source = "marketplace_order"`). The data
 * migration moves `order_invoices` rows across with their ids, numbers and files, safely again
 * and again; marketplace documents never post to the books.
 */

const ownerUrl =
  process.env.TEST_DATABASE_URL_MIGRATOR ??
  "postgres://bookalyze_owner:bookalyze_owner@localhost:5432/bookalyze_test";
const appUrl =
  process.env.TEST_DATABASE_URL ??
  "postgres://bookalyze_app:bookalyze_app@localhost:5432/bookalyze_test";
const owner = createDb(ownerUrl, { max: 1 });
const app = createDb(appUrl, { max: 2 });

let orgId: string;
let otherOrgId: string;
let channelId: string;
const orderIds: Record<string, string> = {};
const scoped = <T>(fn: (tx: Transaction) => Promise<T>, org = orgId) =>
  withOrg(app.db, { orgId: org }, fn);

const ORDERS = ["903-0000000-0000001", "903-0000000-0000002", "903-0000000-0000003"];

const order = (id: string): AmazonOrder => ({
  orderId: id,
  marketplaceId: "A2VIGQ35RCS4UG",
  purchasedAt: "2026-09-24T10:00:00Z",
  lastUpdatedAt: "2026-09-24T10:00:00Z",
  status: "Shipped",
  fulfillment: "amazon",
  currency: "AED",
  total: "105.0000",
  itemsShipped: 1,
  itemsUnshipped: 0,
  shipCountry: "AE",
  shipRegion: "Dubai",
  isBusiness: false,
  isPrime: false,
  isReplacement: false,
  earliestDelivery: null,
  latestDelivery: null,
});

const snapshot = (number: string, orderNumber: string, buyer = "Sample Buyer") =>
  prepareOrderInvoice({
    number,
    seller: {
      legalName: "Marketplace Org LLC",
      tradeName: null,
      address: "Dubai",
      tradeLicense: null,
      taxNumber: "100000000000003",
      taxName: "VAT",
      registered: true,
    },
    buyer: { name: buyer, company: null, taxNumber: null, address: null },
    orderNumber,
    marketplace: "Amazon.ae",
    currency: "AED",
    purchasedOn: "2026-09-24",
    invoiceDate: "2026-10-02",
    total: "105.0000",
    refunded: null,
    items: [
      {
        title: "Sample product",
        sku: "SKU-1",
        quantity: 1,
        itemPrice: "100.0000",
        itemTax: "5.0000",
        shippingPrice: null,
        shippingTax: null,
        promotionDiscount: null,
        shippingDiscount: null,
      },
    ],
  });

beforeAll(async () => {
  const orgs = await owner.db
    .insert(schema.organization)
    .values([
      { name: "Marketplace Docs Org", slug: "marketplace-docs-org", createdAt: new Date() },
      { name: "Other Marketplace Org", slug: "other-marketplace-org", createdAt: new Date() },
    ])
    .returning({ id: schema.organization.id });
  orgId = orgs[0]?.id ?? "";
  otherOrgId = orgs[1]?.id ?? "";
  await scoped(async (tx) => {
    const connection = await createConnection(tx, {
      orgId,
      userId: null,
      provider: "amazon_sp",
      name: "Amazon Seller Central · Europe",
      settings: { region: "eu" },
    });
    await saveAmazonChannels(tx, {
      orgId,
      connectionId: connection.id,
      marketplaces: [
        {
          marketplaceId: "A2VIGQ35RCS4UG",
          name: "Amazon.ae",
          country: "AE",
          currency: "AED",
          participating: true,
          hasSuspendedListings: false,
          storeName: null,
        },
      ],
    });
    const [channel] = await tx.select().from(schema.salesChannels);
    channelId = channel?.id ?? "";
    await upsertOrders(tx, { orgId, channelId, from: "2026-09-01", orders: ORDERS.map(order) });
    const rows = await tx
      .select({ id: schema.orders.id, externalId: schema.orders.externalId })
      .from(schema.orders)
      .where(inArray(schema.orders.externalId, ORDERS));
    for (const row of rows) orderIds[row.externalId] = row.id;
  });
});

afterAll(async () => {
  await owner.pool.end();
  await app.pool.end();
});

/** An order invoice saved the old way, as before PR 8. */
async function legacy(externalId: string, number: number, sentAt: Date | null = null) {
  const id = crypto.randomUUID();
  const orderId = orderIds[externalId] ?? "";
  const snap = snapshot(`INV-${String(number).padStart(4, "0")}`, externalId);
  await scoped(async (tx) => {
    await insertOrderInvoice(tx, {
      id,
      orgId,
      orderId,
      invoiceNumber: number,
      snapshot: snap,
      storageKey: `org/${orgId}/invoices/2026/10/${id}/INV-${number}.pdf`,
      fileName: `${snap.number}.pdf`,
      userId: null,
    });
    if (sentAt) {
      await tx.update(schema.orderInvoices).set({ sentAt }).where(eq(schema.orderInvoices.id, id));
    }
  });
  return { id, orderId, snapshot: snap };
}

describe("moving order invoices into documents", () => {
  it("keeps the id, number, file and sent date, and maps the figures like core does", async () => {
    const sentAt = new Date("2026-10-03T08:00:00Z");
    const first = await legacy(ORDERS[0] ?? "", 1, sentAt);
    const second = await legacy(ORDERS[1] ?? "", 2);

    // The deploy's migration: the owner runs it for every company.
    const moved = await owner.db.execute<{ n: number }>(
      sql`select move_order_invoices_to_documents() as n`,
    );
    expect(Number(moved.rows[0]?.n)).toBeGreaterThanOrEqual(2);

    const doc = await scoped((tx) => getMarketplaceDocument(tx, first.orderId));
    expect(doc).not.toBeNull();
    const expected = marketplaceDocumentFields(first.snapshot, first.orderId);
    expect(doc).toMatchObject({
      id: first.id,
      kind: "invoice",
      status: "paid",
      number: 1,
      numberText: "INV-0001",
      title: expected.title,
      currency: "AED",
      issueDate: expected.issueDate,
      reference: ORDERS[0],
      source: "marketplace_order",
      sourceId: first.orderId,
      builtinTemplate: "amazon_order",
      journalEntryId: null,
      storageKey: `org/${orgId}/invoices/2026/10/${first.id}/INV-1.pdf`,
      fileName: "INV-0001.pdf",
      contactId: null,
    });
    expect(Number(doc?.total)).toBe(Number(expected.total));
    expect(Number(doc?.amountPaid)).toBe(Number(expected.amountPaid));
    expect(Number(doc?.subtotal)).toBe(Number(expected.subtotal));
    expect(Number(doc?.taxTotal)).toBe(Number(expected.taxTotal));
    expect(doc?.sentAt?.toISOString()).toBe(sentAt.toISOString());
    expect(readOrderInvoiceSnapshot(doc?.data)).toMatchObject({
      number: "INV-0001",
      orderNumber: ORDERS[0],
      buyer: { name: "Sample Buyer" },
    });
    expect(doc?.data).toMatchObject({
      orderId: first.orderId,
      order: { marketplace: "Amazon.ae" },
    });

    const events = await scoped((tx) =>
      tx
        .select({ type: schema.documentEvents.type })
        .from(schema.documentEvents)
        .where(eq(schema.documentEvents.documentId, first.id)),
    );
    expect(events.map((e) => e.type).sort()).toEqual(["issued", "sent"]);
    expect((await scoped((tx) => getMarketplaceDocument(tx, second.orderId)))?.number).toBe(2);
  });

  it("is safe to run again, and leaves order_invoices as it was", async () => {
    const mine = () =>
      scoped((tx) => tx.select({ id: schema.documents.id }).from(schema.documents));
    const before = await mine();
    // Other test files may add order invoices of their own meanwhile: count this company's.
    await owner.db.execute(sql`select move_order_invoices_to_documents()`);
    expect((await mine()).length).toBe(before.length);
    const kept = await scoped((tx) => tx.select().from(schema.orderInvoices));
    expect(kept).toHaveLength(2);
  });

  it("picks up an invoice an older app version saved after the deploy, for one order only", async () => {
    const late = await legacy(ORDERS[2] ?? "", 3);
    // Another company can't move it.
    expect(await scoped((tx) => adoptLegacyOrderInvoice(tx, late.orderId), otherOrgId)).toBe(0);
    const doc = await scoped((tx) => getMarketplaceDocument(tx, late.orderId));
    expect(doc?.id).toBe(late.id);
    expect(doc?.number).toBe(3);
    expect(await scoped((tx) => adoptLegacyOrderInvoice(tx, late.orderId))).toBe(0);
  });

  it("continues the shared invoice series after the highest moved number", async () => {
    const next = await scoped((tx) => nextMarketplaceNumber(tx, orgId, "2026-11-01"));
    expect(next.number).toBe(4);
  });
});

describe("marketplace documents", () => {
  it("are corrected in place: same id, number and date; the stored PDF is cleared", async () => {
    const orderId = orderIds[ORDERS[0] ?? ""] ?? "";
    const existing = await scoped((tx) => getMarketplaceDocument(tx, orderId));
    const corrected = await scoped((tx) =>
      saveMarketplaceDocument(tx, {
        orgId,
        orderId,
        existing,
        id: crypto.randomUUID(),
        number: 999,
        snapshot: snapshot("INV-0001", ORDERS[0] ?? "", "Corrected Buyer"),
        template: { builtinTemplate: "classic", templateId: null },
        userId: null,
      }),
    );
    expect(corrected.id).toBe(existing?.id);
    expect(corrected.number).toBe(1);
    expect(corrected.issueDate).toBe(existing?.issueDate);
    expect(corrected.builtinTemplate).toBe("classic");
    expect(corrected.storageKey).toBeNull();
    expect(readOrderInvoiceSnapshot(corrected.data)?.buyer.name).toBe("Corrected Buyer");
  });

  it("never post: no payment, no void, and the database refuses a journal entry", async () => {
    const orderId = orderIds[ORDERS[1] ?? ""] ?? "";
    const doc = await scoped((tx) => getMarketplaceDocument(tx, orderId));
    const ctx = { orgId, userId: null, baseCurrency: "AED" };
    await expect(
      scoped((tx) =>
        recordDocumentPayment(tx, {
          ...ctx,
          documentId: doc?.id ?? "",
          amount: "1",
          paidOn: "2026-10-05",
          method: "bank_transfer",
          accountId: crypto.randomUUID(),
        }),
      ),
    ).rejects.toThrow(/marketplace order/);
    await expect(
      scoped((tx) => voidDocument(tx, { ...ctx, documentId: doc?.id ?? "", reason: null })),
    ).rejects.toThrow(/marketplace order/);

    const [check] = await owner.db
      .execute<{ def: string }>(sql`
      select pg_get_constraintdef(oid) as def from pg_constraint
      where conname = 'documents_marketplace_never_posts'`)
      .then((r) => r.rows);
    expect(check?.def).toContain("marketplace_order");
    await expect(
      owner.db
        .update(schema.documents)
        .set({ journalEntryId: crypto.randomUUID() })
        .where(eq(schema.documents.id, doc?.id ?? "")),
    ).rejects.toThrow();
  });

  it("allow one invoice per order", async () => {
    const orderId = orderIds[ORDERS[1] ?? ""] ?? "";
    await expect(
      scoped((tx) =>
        saveMarketplaceDocument(tx, {
          orgId,
          orderId,
          existing: null,
          id: crypto.randomUUID(),
          number: 50,
          snapshot: snapshot("INV-0050", ORDERS[1] ?? ""),
          template: { builtinTemplate: null, templateId: null },
          userId: null,
        }),
      ),
    ).rejects.toThrow();
  });

  it("show in lists with the buyer and where they were paid, and in invoice requests", async () => {
    const orderId = orderIds[ORDERS[1] ?? ""] ?? "";
    const doc = await scoped((tx) => getMarketplaceDocument(tx, orderId));
    await scoped(async (tx) => {
      await markMarketplaceDocumentSent(tx, { orgId, id: doc?.id ?? "", userId: null });
      await recordInvoiceRequest(tx, {
        orgId,
        externalOrderId: ORDERS[1] ?? "",
        buyerName: "Sample Buyer",
        requestedAt: new Date("2026-10-01T09:00:00Z"),
      });
    });
    const { rows } = await scoped((tx) => listDocuments(tx, { kinds: ["invoice"] }));
    const listed = rows.find((r) => r.id === doc?.id);
    expect(listed).toMatchObject({
      source: "marketplace_order",
      marketplace: "Amazon.ae",
      contactName: "Sample Buyer",
    });
    const requests = await scoped((tx) => listInvoiceRequests(tx));
    const request = requests.find((r) => r.externalOrderId === ORDERS[1]);
    expect(request?.invoiceId).toBe(doc?.id);
    expect(request?.invoiceNumber).toBe("INV-0002");
    expect(request?.sentAt).not.toBeNull();
    const sent = await scoped((tx) =>
      tx
        .select({ type: schema.documentEvents.type })
        .from(schema.documentEvents)
        .where(
          and(
            eq(schema.documentEvents.documentId, doc?.id ?? ""),
            eq(schema.documentEvents.type, "sent"),
          ),
        ),
    );
    expect(sent).toHaveLength(1);
  });

  it("can't be read by another company", async () => {
    const orderId = orderIds[ORDERS[0] ?? ""] ?? "";
    expect(await scoped((tx) => getMarketplaceDocument(tx, orderId), otherOrgId)).toBeNull();
  });
});
