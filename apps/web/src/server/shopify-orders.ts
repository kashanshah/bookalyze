import "server-only";
import {
  type AmazonRefund,
  finishShopifyOrder,
  type LedgerEvent,
  orderSyncWindow,
  parseShopifyLinesPage,
  parseShopifyOrdersPage,
  parseShopifyRefunds,
  parseShopifyRestocks,
  SHOPIFY_LINES_QUERY,
  SHOPIFY_ORDERS_PAGE,
  SHOPIFY_ORDERS_QUERY,
  SHOPIFY_REFUNDS_QUERY,
  type ShopifyOrder,
  shopifyOrdersSearch,
} from "@bookalyze/core";
import {
  type getChannelForSync,
  getDb,
  importLedgerEvents,
  recordConnectionSync,
  saveOrderCursor,
  saveOrdersWithItems,
  saveRefunds,
  VaultError,
  withOrg,
} from "@bookalyze/db";
import type { OrderSyncResult } from "./amazon-orders";
import { openShopifyCredentials } from "./commerce";
import { ShopifyError, shopifyGraphql } from "./shopify";

/**
 * Bringing a Shopify store's orders in, within a time budget. A page carries each order's
 * lines; a long order's remaining lines and a refunded order's refunds are read one order at a
 * time, before the page is saved. The first sync reads every order created since the start
 * date (Shopify only shows the last 60 days unless the app has read_all_orders); later ones the
 * orders changed since the last sync. Shopify's cursor and the window's end are kept on the
 * channel, so the next run carries on. Test orders are left out. Nothing here posts to the
 * books.
 */

// A minute, not Amazon's ten: the store's API isn't rate-limited the same way, and someone who
// just fulfilled or refunded an order and presses Bring in new orders expects to see it.
const FRESH_MS = 60_000;

type SyncContext = { orgId: string; userId: string | null };
type Found = NonNullable<Awaited<ReturnType<typeof getChannelForSync>>>;

export async function syncShopifyChannelOrders(
  ctx: SyncContext,
  { channel, connection }: Found,
  deadline: number,
): Promise<OrderSyncResult> {
  const result: OrderSyncResult = {
    orders: 0,
    items: 0,
    refunds: 0,
    waiting: 0,
    more: false,
    error: null,
  };
  if (!connection.secret || !channel.isActive || !channel.ordersFrom) return result;
  const from = channel.ordersFrom;
  const syncedThrough = channel.ordersSyncedThrough;
  let cursor = channel.ordersNextToken;
  if (!cursor && syncedThrough && Date.now() - syncedThrough.getTime() < FRESH_MS) return result;
  try {
    const creds = openShopifyCredentials(ctx.orgId, connection.id, connection.secret);
    // The same window on every page of a run, and on the run that carries it on.
    const window = orderSyncWindow({ from, syncedThrough, now: new Date() });
    const end = channel.ordersWindowEnd ?? new Date(window.before);
    const search = shopifyOrdersSearch({
      by: syncedThrough ? "updated" : "created",
      after: window.after,
    });
    let first = SHOPIFY_ORDERS_PAGE;
    let done = false;
    while (!done && Date.now() < deadline) {
      let data: unknown;
      try {
        data = await shopifyGraphql(creds, SHOPIFY_ORDERS_QUERY, { ...search, first, cursor });
      } catch (error) {
        // A page that costs too much is asked for again, smaller.
        if (error instanceof ShopifyError && error.code === "too_costly" && first > 1) {
          first = Math.max(1, Math.floor(first / 2));
          continue;
        }
        throw error;
      }
      let page: ReturnType<typeof parseShopifyOrdersPage>;
      try {
        page = parseShopifyOrdersPage(data);
      } catch (cause) {
        throw new ShopifyError(
          "Shopify's list of orders didn't make sense. Try again.",
          "unexpected",
          {
            cause,
          },
        );
      }
      const orders: ShopifyOrder[] = [];
      const refunds: AmazonRefund[] = [];
      // Units a refund put back on the shelf: back into stock, off cost of goods sold.
      const restocks: LedgerEvent[] = [];
      for (const found of page.orders) {
        let order = found;
        if (order.moreLines) {
          const rest: Record<string, unknown>[] = [];
          let at: string | null = order.moreLines;
          while (at) {
            const more = parseShopifyLinesPage(
              await shopifyGraphql(creds, SHOPIFY_LINES_QUERY, { id: order.gid, cursor: at }),
            );
            rest.push(...more.lines);
            at = more.next;
          }
          order = finishShopifyOrder(order, rest);
        }
        if (order.hasRefunds) {
          try {
            const data = await shopifyGraphql(creds, SHOPIFY_REFUNDS_QUERY, { id: order.gid });
            refunds.push(...parseShopifyRefunds(order.order.orderId, order.order.currency, data));
            restocks.push(...parseShopifyRestocks(data));
          } catch (cause) {
            if (cause instanceof ShopifyError) throw cause;
            throw new ShopifyError(
              `Shopify's refunds of order ${order.order.orderId} didn't make sense. Try again.`,
              "unexpected",
              { cause },
            );
          }
        }
        orders.push(order);
      }
      const next = page.next;
      const saved = await withOrg(getDb(), ctx, async (tx) => {
        const n = await saveOrdersWithItems(tx, {
          orgId: ctx.orgId,
          channelId: channel.id,
          from,
          orders,
        });
        const r = await saveRefunds(tx, { orgId: ctx.orgId, channelId: channel.id, refunds });
        // Kept once each (by refund line), however often the order is read again.
        if (restocks.length) {
          await importLedgerEvents(tx, {
            orgId: ctx.orgId,
            channelId: channel.id,
            events: restocks,
            through: null,
          });
        }
        await saveOrderCursor(
          tx,
          channel.id,
          next ? { nextToken: next, windowEnd: end } : { nextToken: null, syncedThrough: end },
        );
        return { n, r };
      });
      result.orders += saved.n;
      result.items += orders.length;
      result.refunds += saved.r;
      if (next) cursor = next;
      else done = true;
    }
    if (!done) result.more = true;
    await withOrg(getDb(), ctx, (tx) =>
      recordConnectionSync(tx, connection.id, { at: new Date(), error: null }),
    );
  } catch (error) {
    if (!(error instanceof ShopifyError) && !(error instanceof VaultError)) throw error;
    const message =
      error instanceof ShopifyError && error.code === "unexpected"
        ? `${channel.name}, orders: ${error.message}`
        : error.message;
    result.error = message;
    await withOrg(getDb(), ctx, (tx) =>
      recordConnectionSync(tx, connection.id, { at: new Date(), error: message }),
    );
  }
  return result;
}
