import { createHash, randomBytes } from "node:crypto";
import {
  displayAmount,
  formatDecimal,
  parseDecimal,
  removedRefunds,
  sameWebsiteOrder,
  type WebsiteOrder,
  websiteOrderOut,
  websiteOrderRows,
} from "@bookalyze/core";
import { and, asc, desc, eq, gte, isNull, lt, sql } from "drizzle-orm";
import type { Database, Transaction } from "./client";
import { user } from "./schema/auth";
import { connections } from "./schema/banking";
import { channelKeys } from "./schema/channel-keys";
import { orderItems, orderRefunds, orders, salesChannels } from "./schema/commerce";
import { cogsPeriods } from "./schema/inventory";

/**
 * The Orders API's storage (docs/ORDERS-API.md): site keys (schema/channel-keys.ts) and the
 * orders a custom-built website sends. The site sends the whole order each time; it's kept as
 * sent (`orders.website_order`) and as the rows every channel has (orders, items, refunds), so
 * the Orders screen, sales and cost of goods sold read it like any other channel's.
 */

// ── Site keys ─────────────────────────────────────────────────────────────────────────────────

export const CHANNEL_KEY_PREFIX = "bkw_";
/** How many live (not revoked) site keys one channel may have: enough to rotate one. */
export const MAX_CHANNEL_KEYS = 5;
const SECRET = /^bkw_[A-Za-z0-9_-]{43}$/;

export function generateChannelKey(): { secret: string; prefix: string; hash: string } {
  const secret = `${CHANNEL_KEY_PREFIX}${randomBytes(32).toString("base64url")}`;
  return { secret, prefix: secret.slice(0, 12), hash: hashChannelKey(secret) };
}

export function hashChannelKey(secret: string): string {
  return createHash("sha256").update(secret, "utf8").digest("hex");
}

/** True for something shaped like a site key (checked before touching the database). */
export function looksLikeChannelKey(value: string): boolean {
  return SECRET.test(value);
}

export type ResolvedChannelKey = { id: string; orgId: string; channelId: string };
export type ChannelKeyRefusal = "malformed" | "unknown" | "revoked" | "channel_inactive";

/**
 * The site key behind `secret`, or why it can't be used. Runs as the runtime role through
 * `channel_key_lookup()`, which returns only the key with this exact hash.
 */
export async function resolveChannelKey(
  db: Database,
  secret: string,
): Promise<{ ok: true; key: ResolvedChannelKey } | { ok: false; reason: ChannelKeyRefusal }> {
  if (!looksLikeChannelKey(secret)) return { ok: false, reason: "malformed" };
  const hash = hashChannelKey(secret);
  const rows = await db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('role', 'app_runtime', true)`);
    const result = await tx.execute<{
      id: string;
      organization_id: string;
      channel_id: string;
      revoked_at: Date | string | null;
      channel_active: boolean;
    }>(sql`select * from channel_key_lookup(${hash})`);
    return result.rows;
  });
  const row = rows[0];
  if (!row) return { ok: false, reason: "unknown" };
  if (row.revoked_at) return { ok: false, reason: "revoked" };
  if (!row.channel_active) return { ok: false, reason: "channel_inactive" };
  return { ok: true, key: { id: row.id, orgId: row.organization_id, channelId: row.channel_id } };
}

/** Notes that a site key was used (at most once a minute, in the database function). */
export async function touchChannelKey(db: Database, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('role', 'app_runtime', true)`);
    await tx.execute(sql`select channel_key_touch(${id})`);
  });
}

export type ChannelKeySummary = {
  id: string;
  name: string;
  prefix: string;
  createdBy: string | null;
  /** The name of the person who made it, when they're still a user. */
  createdByName: string | null;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
};

/** A channel's site keys, newest first (revoked ones too). No hashes. */
export async function listChannelKeys(
  tx: Transaction,
  channelId: string,
): Promise<ChannelKeySummary[]> {
  return tx
    .select({
      id: channelKeys.id,
      name: channelKeys.name,
      prefix: channelKeys.prefix,
      createdBy: channelKeys.createdBy,
      createdByName: user.name,
      lastUsedAt: channelKeys.lastUsedAt,
      revokedAt: channelKeys.revokedAt,
      createdAt: channelKeys.createdAt,
    })
    .from(channelKeys)
    .leftJoin(user, eq(user.id, channelKeys.createdBy))
    .where(eq(channelKeys.channelId, channelId))
    .orderBy(desc(channelKeys.createdAt));
}

export class ChannelKeyError extends Error {}

/**
 * Makes a site key for a custom website channel and returns its secret, which is never
 * available again. Inside `withOrg`.
 */
export async function createChannelKey(
  tx: Transaction,
  input: { orgId: string; channelId: string; name: string; createdBy: string | null },
): Promise<{ id: string; secret: string; prefix: string }> {
  const name = input.name.trim();
  if (!name || name.length > 80) {
    throw new ChannelKeyError("Give the key a name of up to 80 characters.");
  }
  const [channel] = await tx
    .select({ kind: salesChannels.kind, platform: salesChannels.websitePlatform })
    .from(salesChannels)
    .where(eq(salesChannels.id, input.channelId))
    .for("update");
  if (!channel) throw new ChannelKeyError("That channel no longer exists.");
  if (channel.kind !== "website" || channel.platform !== "custom") {
    throw new ChannelKeyError("Site keys are for custom-built websites.");
  }
  const [live] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(channelKeys)
    .where(and(eq(channelKeys.channelId, input.channelId), isNull(channelKeys.revokedAt)));
  if ((live?.n ?? 0) >= MAX_CHANNEL_KEYS) {
    throw new ChannelKeyError(
      `This site has ${MAX_CHANNEL_KEYS} keys already. Revoke one it no longer uses first.`,
    );
  }
  const { secret, prefix, hash } = generateChannelKey();
  const [row] = await tx
    .insert(channelKeys)
    .values({
      organizationId: input.orgId,
      channelId: input.channelId,
      name,
      prefix,
      keyHash: hash,
      createdBy: input.createdBy,
    })
    .returning({ id: channelKeys.id });
  if (!row) throw new ChannelKeyError("Could not create the key.");
  return { id: row.id, secret, prefix };
}

/** Revokes one of a channel's site keys. False when it isn't the channel's or is already revoked. */
export async function revokeChannelKey(
  tx: Transaction,
  channelId: string,
  id: string,
): Promise<boolean> {
  const rows = await tx
    .update(channelKeys)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(channelKeys.id, id),
        eq(channelKeys.channelId, channelId),
        isNull(channelKeys.revokedAt),
      ),
    )
    .returning({ id: channelKeys.id });
  return rows.length > 0;
}

/** Revokes every live site key of a channel (when it's removed or the site is disconnected). */
export async function revokeChannelKeys(tx: Transaction, channelId: string): Promise<number> {
  const rows = await tx
    .update(channelKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(channelKeys.channelId, channelId), isNull(channelKeys.revokedAt)))
    .returning({ id: channelKeys.id });
  return rows.length;
}

// ── Orders ────────────────────────────────────────────────────────────────────────────────────

export type WebsiteOrderResult = "created" | "updated" | "unchanged" | "skipped" | "valid";
export type WebsiteOrderSkip = "older_copy" | "before_start_date";

export type SavedWebsiteOrder = {
  result: WebsiteOrderResult;
  reason: WebsiteOrderSkip | null;
  /** Bookalyze's id for the order; null when it isn't kept (new and skipped, or a dry run). */
  id: string | null;
  /** The version Bookalyze has now (the one sent, unless it was skipped). */
  updatedAt: string;
  /** Refunds the kept copy had that this one left out (removed when it was saved). */
  removedRefunds: string[];
};

type Existing = { id: string; lastUpdatedAt: Date; websiteOrder: WebsiteOrder | null };

/**
 * Keeps one order a website sent (checked with core `checkWebsiteOrder`): the newest copy wins,
 * by `updatedAt`. A copy as new as the kept one replaces it when anything differs (the last one
 * sent wins); the same contents change nothing. A newer copy with the same contents only moves
 * `updatedAt` on, so an older copy that arrives later can't win. The order, its lines and its
 * refunds are written together; refunds the copy leaves out are removed.
 *
 * `ordersFrom` is the channel's first day (YYYY-MM-DD): orders placed before it are skipped.
 * With `dryRun` nothing is written and the result is `valid` (or `skipped`). Inside `withOrg`.
 */
export async function saveWebsiteOrder(
  tx: Transaction,
  input: {
    orgId: string;
    channelId: string;
    ordersFrom: string | null;
    order: WebsiteOrder;
    dryRun?: boolean;
  },
): Promise<SavedWebsiteOrder> {
  const { order } = input;
  const existing = await lockOrder(tx, input.channelId, order.orderId);
  const skip = (reason: WebsiteOrderSkip, kept: Existing | null): SavedWebsiteOrder => ({
    result: "skipped",
    reason,
    id: kept?.id ?? null,
    updatedAt: kept ? kept.lastUpdatedAt.toISOString() : order.updatedAt,
    removedRefunds: [],
  });
  if (input.ordersFrom && order.placedAt < `${input.ordersFrom}T00:00:00.000Z`) {
    return skip("before_start_date", existing);
  }
  if (existing && new Date(order.updatedAt).getTime() < existing.lastUpdatedAt.getTime()) {
    return skip("older_copy", existing);
  }
  const same =
    existing?.websiteOrder != null &&
    sameWebsiteOrder({ ...existing.websiteOrder, updatedAt: "" }, { ...order, updatedAt: "" });
  const removed = removedRefunds(existing?.websiteOrder ?? null, order);
  if (input.dryRun) {
    return {
      result: "valid",
      reason: null,
      id: existing?.id ?? null,
      updatedAt: order.updatedAt,
      removedRefunds: removed,
    };
  }
  if (existing && same) {
    if (new Date(order.updatedAt).getTime() > existing.lastUpdatedAt.getTime()) {
      await tx
        .update(orders)
        .set({ lastUpdatedAt: new Date(order.updatedAt), websiteOrder: order })
        .where(eq(orders.id, existing.id));
    }
    return {
      result: "unchanged",
      reason: null,
      id: existing.id,
      updatedAt: order.updatedAt,
      removedRefunds: [],
    };
  }

  const rows = websiteOrderRows(order);
  const refunded = rows.refunds.reduce((n, r) => n + parseDecimal(r.amount), 0n);
  const lastRefundAt = rows.refunds.reduce<string | null>(
    (at, r) => (at && at > r.postedAt ? at : r.postedAt),
    null,
  );
  const values = {
    lastUpdatedAt: new Date(rows.order.lastUpdatedAt),
    purchasedAt: new Date(rows.order.purchasedAt),
    status: rows.order.status,
    fulfillment: rows.order.fulfillment,
    currency: rows.order.currency,
    total: rows.order.total,
    itemsShipped: rows.order.itemsShipped,
    itemsUnshipped: rows.order.itemsUnshipped,
    shipCountry: rows.order.shipCountry,
    shipRegion: rows.order.shipRegion,
    itemsSyncedAt: new Date(),
    refunded: rows.refunds.length ? formatDecimal(refunded) : null,
    lastRefundAt: lastRefundAt ? new Date(lastRefundAt) : null,
    websiteOrder: order,
  };
  let id: string;
  if (existing) {
    id = existing.id;
    await tx.update(orders).set(values).where(eq(orders.id, id));
  } else {
    const [created] = await tx
      .insert(orders)
      .values({
        organizationId: input.orgId,
        channelId: input.channelId,
        externalId: order.orderId,
        ...values,
      })
      .onConflictDoNothing({ target: [orders.channelId, orders.externalId] })
      .returning({ id: orders.id });
    // Another request created it a moment ago: compare with that one instead.
    if (!created) return saveWebsiteOrder(tx, input);
    id = created.id;
  }
  await tx.delete(orderItems).where(eq(orderItems.orderId, id));
  if (rows.items.length) {
    await tx.insert(orderItems).values(
      rows.items.map((i) => ({
        organizationId: input.orgId,
        orderId: id,
        externalId: i.itemId,
        asin: null,
        sku: i.sku,
        title: i.title,
        quantityOrdered: i.quantityOrdered,
        quantityShipped: i.quantityShipped,
        itemPrice: i.itemPrice,
        itemTax: i.itemTax,
        shippingPrice: i.shippingPrice,
        shippingTax: i.shippingTax,
        promotionDiscount: i.promotionDiscount,
        shippingDiscount: null,
      })),
    );
  }
  await tx.delete(orderRefunds).where(eq(orderRefunds.orderId, id));
  if (rows.refunds.length) {
    await tx.insert(orderRefunds).values(
      rows.refunds.map((r) => ({
        organizationId: input.orgId,
        orderId: id,
        externalId: r.adjustmentId,
        postedAt: new Date(r.postedAt),
        sku: r.sku,
        quantity: r.quantity,
        amount: r.amount,
        currency: r.currency,
      })),
    );
  }
  return {
    result: existing ? "updated" : "created",
    reason: null,
    id,
    updatedAt: order.updatedAt,
    removedRefunds: removed,
  };
}

/** The kept order with this number, locked until the transaction ends, or null. */
async function lockOrder(
  tx: Transaction,
  channelId: string,
  orderId: string,
): Promise<Existing | null> {
  const [row] = await tx
    .select({
      id: orders.id,
      lastUpdatedAt: orders.lastUpdatedAt,
      websiteOrder: orders.websiteOrder,
    })
    .from(orders)
    .where(and(eq(orders.channelId, channelId), eq(orders.externalId, orderId)))
    .for("update");
  return row ?? null;
}

/** One order as the site last sent it, with Bookalyze's id, or null. */
export async function getWebsiteOrder(
  tx: Transaction,
  channelId: string,
  orderId: string,
): Promise<{ id: string; order: WebsiteOrder } | null> {
  const [row] = await tx
    .select({ id: orders.id, order: orders.websiteOrder })
    .from(orders)
    .where(and(eq(orders.channelId, channelId), eq(orders.externalId, orderId)));
  return row?.order ? { id: row.id, order: websiteOrderOut(row.order) } : null;
}

export type WebsiteOrderListing = {
  orderId: string;
  status: WebsiteOrder["status"];
  currency: string;
  total: string;
  refunded: string;
  placedAt: string;
  updatedAt: string;
};

/**
 * The channel's orders sent through the Orders API, oldest first by when they were placed, with
 * how many match in all (for paging).
 */
export async function listWebsiteOrders(
  tx: Transaction,
  channelId: string,
  query: { placedFrom?: Date; placedBefore?: Date; limit: number; offset: number },
): Promise<{ count: number; orders: WebsiteOrderListing[] }> {
  const where = and(
    eq(orders.channelId, channelId),
    sql`${orders.websiteOrder} is not null`,
    query.placedFrom ? gte(orders.purchasedAt, query.placedFrom) : undefined,
    query.placedBefore ? lt(orders.purchasedAt, query.placedBefore) : undefined,
  );
  const [counted] = await tx.select({ n: sql<number>`count(*)::int` }).from(orders).where(where);
  const rows = await tx
    .select({ order: orders.websiteOrder })
    .from(orders)
    .where(where)
    .orderBy(asc(orders.purchasedAt), asc(orders.externalId))
    .limit(query.limit)
    .offset(query.offset);
  return {
    count: counted?.n ?? 0,
    orders: rows.flatMap(({ order }) => {
      if (!order) return [];
      const refunded = (order.refunds ?? []).reduce((n, r) => n + parseDecimal(r.amount), 0n);
      return [
        {
          orderId: order.orderId,
          status: order.status,
          currency: order.currency,
          total: order.total,
          refunded: displayAmount(refunded, order.currency),
          placedAt: order.placedAt,
          updatedAt: order.updatedAt,
        },
      ];
    }),
  };
}

// ── The site's connection ─────────────────────────────────────────────────────────────────────

/**
 * The `orders_api` connection of a custom website channel, made the first time it's needed. It
 * says when orders last arrived and the last refusal, like other channels' connections do.
 */
export async function ensureOrdersApiConnection(
  tx: Transaction,
  input: { orgId: string; channelId: string; createdBy: string | null },
): Promise<string> {
  const [channel] = await tx
    .select({
      name: salesChannels.name,
      connectionId: salesChannels.connectionId,
      platform: salesChannels.websitePlatform,
    })
    .from(salesChannels)
    .where(eq(salesChannels.id, input.channelId))
    .for("update");
  if (!channel) throw new ChannelKeyError("That channel no longer exists.");
  if (channel.platform !== "custom") {
    throw new ChannelKeyError("Site keys are for custom-built websites.");
  }
  if (channel.connectionId) {
    await tx
      .update(connections)
      .set({ status: "active" })
      .where(and(eq(connections.id, channel.connectionId), eq(connections.provider, "orders_api")));
    return channel.connectionId;
  }
  const [created] = await tx
    .insert(connections)
    .values({
      organizationId: input.orgId,
      provider: "orders_api",
      name: `Orders API (${channel.name})`,
      status: "active",
      settings: { channelId: input.channelId },
      createdBy: input.createdBy,
    })
    .returning({ id: connections.id });
  if (!created) throw new ChannelKeyError("Could not connect the site.");
  await tx
    .update(salesChannels)
    .set({ connectionId: created.id })
    .where(eq(salesChannels.id, input.channelId));
  return created.id;
}

/**
 * Notes what happened when the site last sent orders: `error` null for orders received (clears
 * the last refusal), or a refusal in words fit to show. Writes at most once a minute for the same
 * outcome, so a busy site doesn't write on every request.
 */
export async function noteOrdersApiActivity(
  tx: Transaction,
  connectionId: string,
  error: string | null,
): Promise<void> {
  await tx
    .update(connections)
    .set(
      error === null
        ? { lastSyncedAt: new Date(), lastError: null, status: "active" }
        : { lastError: error.slice(0, 500) },
    )
    .where(
      and(
        eq(connections.id, connectionId),
        error === null
          ? sql`(${connections.lastSyncedAt} is null or ${connections.lastSyncedAt} < now() - interval '1 minute' or ${connections.lastError} is not null)`
          : sql`(${connections.lastError} is distinct from ${error.slice(0, 500)} or ${connections.updatedAt} < now() - interval '1 minute')`,
      ),
    );
}

export class WebsiteOrderDeletionError extends Error {}

/**
 * Deletes the orders a custom website sent through the Orders API, keeping the channel and its
 * keys: for clearing test orders before a site goes live. Only while none of the channel's cost
 * of goods sold months is posted (those count its orders). Returns how many were deleted.
 */
export async function deleteWebsiteOrders(tx: Transaction, channelId: string): Promise<number> {
  const [channel] = await tx
    .select({ platform: salesChannels.websitePlatform })
    .from(salesChannels)
    .where(eq(salesChannels.id, channelId))
    .for("update");
  if (!channel) throw new WebsiteOrderDeletionError("This channel no longer exists.");
  if (channel.platform !== "custom") {
    throw new WebsiteOrderDeletionError("Only orders sent by a custom-built site can be deleted.");
  }
  const [posted] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(cogsPeriods)
    .where(eq(cogsPeriods.channelId, channelId));
  if ((posted?.n ?? 0) > 0) {
    throw new WebsiteOrderDeletionError(
      "Some of these orders are in a posted cost of goods sold month. Take that month out first.",
    );
  }
  // Items and refunds go with their orders (cascade).
  const deleted = await tx
    .delete(orders)
    .where(and(eq(orders.channelId, channelId), sql`${orders.websiteOrder} is not null`))
    .returning({ id: orders.id });
  return deleted.length;
}

// ── The site's connection, for its channel page ───────────────────────────────────────────────

/**
 * A custom site's Orders API connection (the live one first, else the latest): when orders last
 * arrived (`lastSyncedAt`) and the last refusal (`lastError`). Null before it's connected.
 */
export async function getOrdersApiConnection(tx: Transaction, channelId: string) {
  const [row] = await tx
    .select({
      id: connections.id,
      status: connections.status,
      lastSyncedAt: connections.lastSyncedAt,
      lastError: connections.lastError,
      createdAt: connections.createdAt,
    })
    .from(connections)
    .where(
      and(
        eq(connections.provider, "orders_api"),
        sql`${connections.settings}->>'channelId' = ${channelId}`,
      ),
    )
    .orderBy(sql`${connections.status} = 'disconnected'`, desc(connections.createdAt))
    .limit(1);
  return row ?? null;
}

/** How many orders a custom site has sent through the Orders API. */
export async function countWebsiteOrders(tx: Transaction, channelId: string): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(orders)
    .where(and(eq(orders.channelId, channelId), sql`${orders.websiteOrder} is not null`));
  return row?.n ?? 0;
}

/**
 * Disconnects a custom site: revokes every site key and takes the channel off its Orders API
 * connection, so what runs the site can change. Its orders stay. Returns the keys revoked, or
 * null when the site wasn't connected.
 */
export async function disconnectOrdersApi(
  tx: Transaction,
  channelId: string,
): Promise<{ connectionId: string; revoked: number } | null> {
  const live = await getOrdersApiConnection(tx, channelId);
  if (!live || live.status === "disconnected") return null;
  const revoked = await revokeChannelKeys(tx, channelId);
  await tx.update(connections).set({ status: "disconnected" }).where(eq(connections.id, live.id));
  await tx
    .update(salesChannels)
    .set({ connectionId: null })
    .where(and(eq(salesChannels.id, channelId), eq(salesChannels.connectionId, live.id)));
  return { connectionId: live.id, revoked };
}
