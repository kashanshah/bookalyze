import "server-only";
import {
  type AmazonRefund,
  orderSyncWindow,
  parseWooOrdersPage,
  parseWooRefunds,
  WOO_ORDERS_PAGE,
  type WooOrder,
  wooOrdersQuery,
  wooRefundsQuery,
} from "@bookalyze/core";
import {
  type getChannelForSync,
  getDb,
  recordConnectionSync,
  saveOrderCursor,
  saveOrdersWithItems,
  saveRefunds,
  VaultError,
  withOrg,
} from "@bookalyze/db";
import type { OrderSyncResult } from "./amazon-orders";
import { openWooCredentials } from "./commerce";
import { WooError, wooGet } from "./woocommerce";

/**
 * Bringing a WooCommerce site's orders in, within a time budget. WooCommerce's pages carry each
 * order's lines, so an order is complete as soon as it's saved; an order with refunds has them
 * read too (their dates and lines), and saved beside it. The first sync reads every order
 * created since the start date; later ones the orders changed since the last sync. A long
 * history takes several pages: the page a run got to and the window's end are kept on the
 * channel, and the next run carries on from there. Nothing here posts to the books.
 */

// A minute, not Amazon's ten: the store's API isn't rate-limited the same way, and someone who
// just fulfilled or refunded an order and presses Bring in new orders expects to see it.
const FRESH_MS = 60_000;

type SyncContext = { orgId: string; userId: string | null };
type Found = NonNullable<Awaited<ReturnType<typeof getChannelForSync>>>;

export async function syncWooChannelOrders(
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
  const base = typeof connection.settings.baseUrl === "string" ? connection.settings.baseUrl : "";
  if (!connection.secret || !channel.isActive || !channel.ordersFrom || !base) return result;
  const from = channel.ordersFrom;
  const syncedThrough = channel.ordersSyncedThrough;
  const resumed = Number(channel.ordersNextToken);
  let page = Number.isInteger(resumed) && resumed > 1 ? resumed : 1;
  if (page === 1 && syncedThrough && Date.now() - syncedThrough.getTime() < FRESH_MS) {
    return result;
  }
  try {
    const creds = openWooCredentials(ctx.orgId, connection.id, connection.secret);
    // The same window on every page of a run, and on the run that carries it on.
    const window = orderSyncWindow({ from, syncedThrough, now: new Date() });
    const end = channel.ordersWindowEnd ?? new Date(window.before);
    const by = syncedThrough ? "modified" : "created";
    let done = false;
    while (!done && Date.now() < deadline) {
      const { json, totalPages } = await wooGet(
        base,
        creds,
        wooOrdersQuery({ by, after: window.after, page }),
      );
      let orders: WooOrder[];
      const count = Array.isArray(json) ? json.length : 0;
      try {
        orders = parseWooOrdersPage(json);
      } catch (cause) {
        throw new WooError(
          "WooCommerce's list of orders didn't make sense. Try again.",
          "unexpected",
          {
            cause,
          },
        );
      }
      // Refunds first, so a page is saved whole or not at all.
      const refunds: AmazonRefund[] = [];
      for (const o of orders.filter((x) => x.hasRefunds)) {
        const answer = await wooGet(base, creds, wooRefundsQuery(o.order.orderId));
        try {
          refunds.push(...parseWooRefunds(o.order.orderId, o.order.currency, answer.json));
        } catch (cause) {
          throw new WooError(
            `WooCommerce's refunds of order ${o.order.orderId} didn't make sense. Try again.`,
            "unexpected",
            { cause },
          );
        }
      }
      const last = totalPages !== null ? page >= totalPages : count < WOO_ORDERS_PAGE;
      const saved = await withOrg(getDb(), ctx, async (tx) => {
        const n = await saveOrdersWithItems(tx, {
          orgId: ctx.orgId,
          channelId: channel.id,
          from,
          orders,
        });
        const r = await saveRefunds(tx, { orgId: ctx.orgId, channelId: channel.id, refunds });
        await saveOrderCursor(
          tx,
          channel.id,
          last
            ? { nextToken: null, syncedThrough: end }
            : { nextToken: String(page + 1), windowEnd: end },
        );
        return { n, r };
      });
      result.orders += saved.n;
      result.items += orders.length;
      result.refunds += saved.r;
      if (last) done = true;
      else page += 1;
    }
    if (!done) result.more = true;
    await withOrg(getDb(), ctx, (tx) =>
      recordConnectionSync(tx, connection.id, { at: new Date(), error: null }),
    );
  } catch (error) {
    if (!(error instanceof WooError) && !(error instanceof VaultError)) throw error;
    const message =
      error instanceof WooError && error.code === "unexpected"
        ? `${channel.name}, orders: ${error.message}`
        : error.message;
    result.error = message;
    await withOrg(getDb(), ctx, (tx) =>
      recordConnectionSync(tx, connection.id, { at: new Date(), error: message }),
    );
  }
  return result;
}
