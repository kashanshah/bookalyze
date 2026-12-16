import {
  checkWebsiteOrder,
  WEBSITE_ORDER_PAID,
  WEBSITE_ORDER_REFUNDED,
  WEBSITE_ORDER_SHIPPED,
  type WebsiteOrder,
} from "@bookalyze/core";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { removeChannel } from "../channel-removal";
import { createDb, type Transaction, withOrg } from "../client";
import {
  addWebsiteChannel,
  listWebsiteConnections,
  setChannelActive,
  setWebsitePlatform,
} from "../commerce";
import * as schema from "../schema";
import {
  ChannelKeyError,
  countWebsiteOrders,
  createChannelKey,
  deleteWebsiteOrders,
  disconnectOrdersApi,
  ensureOrdersApiConnection,
  getOrdersApiConnection,
  getWebsiteOrder,
  listChannelKeys,
  listWebsiteOrders,
  MAX_CHANNEL_KEYS,
  noteOrdersApiActivity,
  resolveChannelKey,
  revokeChannelKey,
  saveWebsiteOrder,
  touchChannelKey,
  WebsiteOrderDeletionError,
} from "../website-orders";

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
let wooChannelId: string;
const scoped = <T>(fn: (tx: Transaction) => Promise<T>, org = orgId) =>
  withOrg(app.db, { orgId: org }, fn);

const NOW = new Date("2026-11-22T00:00:00Z");
function order(raw: object, orderId = "1042"): WebsiteOrder {
  const r = checkWebsiteOrder(raw, { orderId, now: NOW });
  if (!r.ok) throw new Error(JSON.stringify(r.fields));
  return r.order;
}
const save = (o: WebsiteOrder, opts: { dryRun?: boolean; ordersFrom?: string | null } = {}) =>
  scoped((tx) =>
    saveWebsiteOrder(tx, {
      orgId,
      channelId,
      ordersFrom: opts.ordersFrom ?? null,
      order: o,
      dryRun: opts.dryRun,
    }),
  );

beforeAll(async () => {
  const orgs = await owner.db
    .insert(schema.organization)
    .values([
      { name: "Orders API Org", slug: "orders-api-org", createdAt: new Date() },
      { name: "Other Orders API Org", slug: "other-orders-api-org", createdAt: new Date() },
    ])
    .returning({ id: schema.organization.id });
  orgId = orgs[0]?.id ?? "";
  otherOrgId = orgs[1]?.id ?? "";
  const site = await scoped((tx) =>
    addWebsiteChannel(tx, {
      orgId,
      host: "northside.example",
      name: "Northside Goods",
      platform: "custom",
      currency: "CAD",
      country: "CA",
    }),
  );
  channelId = site.channel.id;
  const woo = await scoped((tx) =>
    addWebsiteChannel(tx, {
      orgId,
      host: "woo.example",
      name: "Woo Shop",
      platform: "woocommerce",
      currency: "CAD",
      country: null,
    }),
  );
  wooChannelId = woo.channel.id;
});

afterAll(async () => {
  await owner.pool.end();
  await app.pool.end();
});

describe("Site keys", () => {
  it("makes keys for a custom site only, finds them by secret and notes their use", async () => {
    const made = await scoped((tx) =>
      createChannelKey(tx, { orgId, channelId, name: " Live site ", createdBy: null }),
    );
    expect(made.secret).toMatch(/^bkw_[A-Za-z0-9_-]{43}$/);
    expect(made.prefix).toBe(made.secret.slice(0, 12));
    expect(await resolveChannelKey(app.db, made.secret)).toEqual({
      ok: true,
      key: { id: made.id, orgId, channelId },
    });
    await touchChannelKey(app.db, made.id);
    const [listed] = await scoped((tx) => listChannelKeys(tx, channelId));
    expect(listed).toMatchObject({ id: made.id, name: "Live site", prefix: made.prefix });
    expect(listed?.lastUsedAt).toBeInstanceOf(Date);
    expect(listed && "keyHash" in listed).toBe(false);

    await expect(
      scoped((tx) =>
        createChannelKey(tx, { orgId, channelId: wooChannelId, name: "Woo", createdBy: null }),
      ),
    ).rejects.toThrow("Site keys are for custom-built websites.");
  });

  it("refuses unknown, malformed and revoked keys, and keys of a switched-off channel", async () => {
    expect(await resolveChannelKey(app.db, `bkw_${"x".repeat(43)}`)).toEqual({
      ok: false,
      reason: "unknown",
    });
    expect(await resolveChannelKey(app.db, "bka_nope")).toEqual({
      ok: false,
      reason: "malformed",
    });
    const made = await scoped((tx) =>
      createChannelKey(tx, { orgId, channelId, name: "Staging", createdBy: null }),
    );
    await scoped((tx) => setChannelActive(tx, channelId, false));
    expect(await resolveChannelKey(app.db, made.secret)).toEqual({
      ok: false,
      reason: "channel_inactive",
    });
    await scoped((tx) => setChannelActive(tx, channelId, true));
    expect(await scoped((tx) => revokeChannelKey(tx, channelId, made.id))).toBe(true);
    expect(await scoped((tx) => revokeChannelKey(tx, channelId, made.id))).toBe(false);
    expect(await resolveChannelKey(app.db, made.secret)).toEqual({
      ok: false,
      reason: "revoked",
    });
  });

  it("allows five live keys per site", async () => {
    const live = (await scoped((tx) => listChannelKeys(tx, channelId))).filter(
      (k) => !k.revokedAt,
    ).length;
    for (let i = live; i < MAX_CHANNEL_KEYS; i++) {
      await scoped((tx) =>
        createChannelKey(tx, { orgId, channelId, name: `Key ${i}`, createdBy: null }),
      );
    }
    await expect(
      scoped((tx) => createChannelKey(tx, { orgId, channelId, name: "One more", createdBy: null })),
    ).rejects.toThrow(ChannelKeyError);
  });

  it("keeps a company's keys from other companies", async () => {
    expect(await scoped((tx) => listChannelKeys(tx, channelId), otherOrgId)).toEqual([]);
    expect(await scoped((tx) => tx.select().from(schema.channelKeys), otherOrgId)).toEqual([]);
  });
});

describe("Saving website orders", () => {
  it("creates an order with its lines, and a resent copy changes nothing", async () => {
    const paid = order(WEBSITE_ORDER_PAID);
    const first = await save(paid);
    expect(first).toMatchObject({ result: "created", reason: null, removedRefunds: [] });
    expect(first.updatedAt).toBe("2026-11-16T14:31:12.000Z");
    const again = await save(paid);
    expect(again).toMatchObject({ result: "unchanged", id: first.id });

    const [row] = await scoped((tx) =>
      tx.select().from(schema.orders).where(eq(schema.orders.externalId, "1042")),
    );
    expect(row).toMatchObject({
      channelId,
      status: "Unshipped",
      fulfillment: "merchant",
      currency: "CAD",
      total: "121.1400",
      refunded: null,
      itemsShipped: 0,
      itemsUnshipped: 3,
      shipCountry: "CA",
    });
    expect(row?.websiteOrder).toEqual(paid);
    expect(row?.itemsSyncedAt).toBeInstanceOf(Date);
    const items = await scoped((tx) =>
      tx
        .select()
        .from(schema.orderItems)
        .where(eq(schema.orderItems.orderId, first.id ?? ""))
        .orderBy(schema.orderItems.externalId),
    );
    expect(
      items.map((i) => [i.externalId, i.sku, i.quantityOrdered, i.itemPrice, i.promotionDiscount]),
    ).toEqual([
      ["line:1", "MUG-BLUE", 2, "48.0000", "4.8000"],
      ["line:2", "BOARD-OAK", 1, "60.0000", "6.0000"],
    ]);
  });

  it("checks without saving on a dry run", async () => {
    const r = await save(order(WEBSITE_ORDER_PAID, "2001"), { dryRun: true });
    expect(r).toMatchObject({ result: "valid", id: null });
    expect(await scoped((tx) => getWebsiteOrder(tx, channelId, "2001"))).toBeNull();
  });

  it("updates to a newer copy, with its refunds", async () => {
    expect(await save(order(WEBSITE_ORDER_SHIPPED))).toMatchObject({ result: "updated" });
    const refunded = await save(order(WEBSITE_ORDER_REFUNDED));
    expect(refunded).toMatchObject({ result: "updated", updatedAt: "2026-11-21T10:15:00.000Z" });
    const [row] = await scoped((tx) =>
      tx
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, refunded.id ?? "")),
    );
    expect(row).toMatchObject({ status: "Shipped", itemsShipped: 3, refunded: "24.4100" });
    expect(row?.lastRefundAt?.toISOString()).toBe("2026-11-21T10:14:50.000Z");
    const refunds = await scoped((tx) =>
      tx
        .select()
        .from(schema.orderRefunds)
        .where(eq(schema.orderRefunds.orderId, row?.id ?? "")),
    );
    expect(refunds.map((r) => [r.externalId, r.sku, r.quantity, r.amount])).toEqual([
      ["re_1:1", "MUG-BLUE", 1, "24.4100"],
    ]);
  });

  it("skips an older copy that arrives late", async () => {
    const late = await save(order(WEBSITE_ORDER_PAID));
    expect(late).toMatchObject({
      result: "skipped",
      reason: "older_copy",
      updatedAt: "2026-11-21T10:15:00.000Z",
    });
    expect((await scoped((tx) => getWebsiteOrder(tx, channelId, "1042")))?.order.status).toBe(
      "shipped",
    );
  });

  it("moves updatedAt on for a newer copy with the same contents, so a late copy can't win", async () => {
    const same = await save(
      order({ ...WEBSITE_ORDER_REFUNDED, updatedAt: "2026-11-21T12:00:00Z" }),
    );
    expect(same).toMatchObject({ result: "unchanged", updatedAt: "2026-11-21T12:00:00.000Z" });
    const between = await save(
      order({ ...WEBSITE_ORDER_SHIPPED, updatedAt: "2026-11-21T11:00:00Z" }),
    );
    expect(between).toMatchObject({ result: "skipped", reason: "older_copy" });
  });

  it("removes refunds a newer copy leaves out, and says so", async () => {
    const r = await save(order({ ...WEBSITE_ORDER_SHIPPED, updatedAt: "2026-11-21T13:00:00Z" }));
    expect(r).toMatchObject({ result: "updated", removedRefunds: ["re_1"] });
    const [row] = await scoped((tx) =>
      tx
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, r.id ?? "")),
    );
    expect(row).toMatchObject({ refunded: null, lastRefundAt: null });
  });

  it("lets the last copy sent win when two share an updatedAt", async () => {
    const at = "2026-11-21T14:00:00Z";
    await save(order({ ...WEBSITE_ORDER_SHIPPED, updatedAt: at }));
    const r = await save(order({ ...WEBSITE_ORDER_SHIPPED, updatedAt: at, status: "paid" }));
    expect(r).toMatchObject({ result: "updated" });
  });

  it("skips orders placed before the channel's first day", async () => {
    const r = await save(order({ ...WEBSITE_ORDER_PAID }, "1999"), { ordersFrom: "2026-11-17" });
    expect(r).toMatchObject({ result: "skipped", reason: "before_start_date", id: null });
  });

  it("reads orders back and lists them, oldest first, with the count", async () => {
    await save(
      order(
        {
          placedAt: "2026-11-16T18:00:00Z",
          updatedAt: "2026-11-16T19:10:00Z",
          status: "cancelled",
          currency: "CAD",
          total: "27.12",
          lines: [{ id: "1", name: "Blue mug", quantity: 1, subtotal: "24.00", tax: "3.12" }],
          refunds: [{ id: "re_2", refundedAt: "2026-11-16T19:10:00Z", amount: "27.12" }],
        },
        "1043",
      ),
    );
    const got = await scoped((tx) => getWebsiteOrder(tx, channelId, "1043"));
    expect(got?.order).toMatchObject({ orderId: "1043", status: "cancelled" });
    expect(await scoped((tx) => getWebsiteOrder(tx, channelId, "9999"))).toBeNull();

    const all = await scoped((tx) => listWebsiteOrders(tx, channelId, { limit: 100, offset: 0 }));
    expect(all.count).toBe(2);
    expect(all.orders.map((o) => [o.orderId, o.status, o.refunded])).toEqual([
      ["1042", "paid", "0.00"],
      ["1043", "cancelled", "27.12"],
    ]);
    const page = await scoped((tx) =>
      listWebsiteOrders(tx, channelId, {
        placedFrom: new Date("2026-11-16T15:00:00Z"),
        limit: 1,
        offset: 0,
      }),
    );
    expect(page).toMatchObject({ count: 1, orders: [{ orderId: "1043" }] });
    // Another company sees none of them.
    expect(
      await scoped((tx) => listWebsiteOrders(tx, channelId, { limit: 100, offset: 0 }), otherOrgId),
    ).toEqual({ count: 0, orders: [] });
  });
});

describe("The site's connection", () => {
  it("is made once, notes orders received and refusals", async () => {
    const id = await scoped((tx) =>
      ensureOrdersApiConnection(tx, { orgId, channelId, createdBy: null }),
    );
    expect(
      await scoped((tx) => ensureOrdersApiConnection(tx, { orgId, channelId, createdBy: null })),
    ).toBe(id);
    await scoped((tx) =>
      noteOrdersApiActivity(tx, id, "total: The parts add up to 27.12, not 37.12."),
    );
    const read = () =>
      scoped(async (tx) => {
        const [c] = await tx.select().from(schema.connections).where(eq(schema.connections.id, id));
        return c;
      });
    expect(await read()).toMatchObject({
      provider: "orders_api",
      lastError: expect.stringMatching(/^total:/),
    });
    await scoped((tx) => noteOrdersApiActivity(tx, id, null));
    const after = await read();
    expect(after?.lastError).toBeNull();
    expect(after?.lastSyncedAt).toBeInstanceOf(Date);
  });
});

describe("Deleting test orders", () => {
  it("deletes a custom site's orders with their lines and refunds, keeping the channel and keys", async () => {
    const before = (await scoped((tx) => listChannelKeys(tx, channelId))).length;
    expect(await scoped((tx) => deleteWebsiteOrders(tx, channelId))).toBe(2);
    expect(
      await scoped((tx) => listWebsiteOrders(tx, channelId, { limit: 100, offset: 0 })),
    ).toEqual({
      count: 0,
      orders: [],
    });
    expect(await scoped((tx) => tx.select().from(schema.orderItems))).toEqual([]);
    expect(await scoped((tx) => tx.select().from(schema.orderRefunds))).toEqual([]);
    expect((await scoped((tx) => listChannelKeys(tx, channelId))).length).toBe(before);
    await expect(scoped((tx) => deleteWebsiteOrders(tx, wooChannelId))).rejects.toThrow(
      WebsiteOrderDeletionError,
    );
  });

  it("removing the channel deletes its orders and keys and disconnects the site", async () => {
    await save(order(WEBSITE_ORDER_PAID));
    const key = await scoped(async (tx) => {
      await tx.delete(schema.channelKeys).where(eq(schema.channelKeys.channelId, channelId));
      return createChannelKey(tx, { orgId, channelId, name: "Live", createdBy: null });
    });
    await scoped((tx) => removeChannel(tx, channelId));
    expect(await resolveChannelKey(app.db, key.secret)).toEqual({ ok: false, reason: "unknown" });
    expect(await scoped((tx) => tx.select().from(schema.orders))).toEqual([]);
    expect(await scoped((tx) => tx.select().from(schema.channelKeys))).toEqual([]);
    const [conn] = await scoped((tx) =>
      tx.select().from(schema.connections).where(eq(schema.connections.provider, "orders_api")),
    );
    expect(conn).toMatchObject({ status: "disconnected", secret: null });
  });
});

describe("The site's channel page", () => {
  it("shows the connection, counts the orders and disconnects by revoking every key", async () => {
    const site = await scoped((tx) =>
      addWebsiteChannel(tx, {
        orgId,
        host: "panel.example",
        name: "Panel Shop",
        platform: "custom",
        currency: "CAD",
        country: "CA",
      }),
    );
    const id = site.channel.id;
    expect(await scoped((tx) => getOrdersApiConnection(tx, id))).toBeNull();
    expect(await scoped((tx) => disconnectOrdersApi(tx, id))).toBeNull();

    // Making the first key connects the site, as the screen does.
    const connectionId = await scoped((tx) =>
      ensureOrdersApiConnection(tx, { orgId, channelId: id, createdBy: null }),
    );
    const first = await scoped((tx) =>
      createChannelKey(tx, { orgId, channelId: id, name: "Live site", createdBy: null }),
    );
    await scoped((tx) =>
      createChannelKey(tx, { orgId, channelId: id, name: "Staging", createdBy: null }),
    );
    const [listed] = await scoped((tx) => listChannelKeys(tx, id));
    expect(listed?.createdByName).toBeNull();
    expect(await scoped((tx) => getOrdersApiConnection(tx, id))).toMatchObject({
      id: connectionId,
      status: "active",
      lastError: null,
    });
    expect((await scoped((tx) => listWebsiteConnections(tx))).get(id)?.status).toBe("active");
    // While connected, what runs the site can't change.
    expect(await scoped((tx) => setWebsitePlatform(tx, id, "shopify"))).toBeNull();

    // A refused order shows on the Channels list as needing attention.
    await scoped((tx) => noteOrdersApiActivity(tx, connectionId, "total: It doesn't add up."));
    expect((await scoped((tx) => listWebsiteConnections(tx))).get(id)?.status).toBe("error");

    await scoped((tx) =>
      saveWebsiteOrder(tx, {
        orgId,
        channelId: id,
        ordersFrom: null,
        order: order(WEBSITE_ORDER_PAID, "7001"),
      }),
    );
    expect(await scoped((tx) => countWebsiteOrders(tx, id))).toBe(1);

    const result = await scoped((tx) => disconnectOrdersApi(tx, id));
    expect(result).toEqual({ connectionId, revoked: 2 });
    expect(await resolveChannelKey(app.db, first.secret)).toEqual({
      ok: false,
      reason: "revoked",
    });
    expect((await scoped((tx) => getOrdersApiConnection(tx, id)))?.status).toBe("disconnected");
    // Its orders stay, and what runs the site can change again.
    expect(await scoped((tx) => countWebsiteOrders(tx, id))).toBe(1);
    expect(await scoped((tx) => setWebsitePlatform(tx, id, "custom"))).not.toBeNull();

    // Connecting again makes a fresh connection.
    const again = await scoped((tx) =>
      ensureOrdersApiConnection(tx, { orgId, channelId: id, createdBy: null }),
    );
    expect(again).not.toBe(connectionId);
    expect((await scoped((tx) => getOrdersApiConnection(tx, id)))?.id).toBe(again);

    // Another company can't see it.
    expect(await scoped((tx) => getOrdersApiConnection(tx, id), otherOrgId)).toBeNull();
    expect(await scoped((tx) => countWebsiteOrders(tx, id), otherOrgId)).toBe(0);
  });
});
