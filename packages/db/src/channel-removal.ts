import { and, eq, inArray, ne, or, sql } from "drizzle-orm";
import { disconnectConnection } from "./banking";
import type { Transaction } from "./client";
import { journalEntries } from "./schema/accounting";
import { connections } from "./schema/banking";
import {
  ebayPeriods,
  noonPeriods,
  noonTransactions,
  salesChannels,
  settlements,
} from "./schema/commerce";
import { cogsPeriods } from "./schema/inventory";

/**
 * Removing a channel: for one added by mistake (a Noon country or an eBay site on the wrong
 * company), so what was brought in for it stops counting anywhere. Everything brought in for it
 * goes with it (orders, Noon and eBay transactions, ledger movements, SKU links, prices). Only
 * while nothing of it is in the books: Amazon settlements, posted cost of goods sold months,
 * Noon or eBay months whose entry still stands, Noon payouts matched to a deposit. Those are
 * taken out first, on their own pages. Amazon marketplaces come from their account, so they go
 * with it (`removeAmazonAccount`) and never one at a time: Amazon would list it again.
 */

export type ChannelRemovalBlocker =
  | { kind: "settlements"; count: number }
  | { kind: "cogs"; count: number }
  | { kind: "noon_months"; count: number }
  | { kind: "ebay_months"; count: number }
  | { kind: "noon_payouts"; count: number };

export class ChannelRemovalError extends Error {}

const standing = (column: unknown) =>
  sql`exists (select 1 from ${journalEntries} je
    where je.id = ${column} and je.reversed_by_entry_id is null)`;

/** What keeps a channel from being removed; empty when it can go. */
export async function channelRemovalBlockers(
  tx: Transaction,
  channelId: string,
): Promise<ChannelRemovalBlocker[]> {
  const count = async (query: ReturnType<typeof sql>) => {
    const result = await tx.execute<{ n: number }>(query);
    return Number(result.rows[0]?.n ?? 0);
  };
  const found: ChannelRemovalBlocker[] = [
    {
      kind: "settlements",
      count: await count(
        sql`select count(*)::int as n from ${settlements} where ${settlements.channelId} = ${channelId}`,
      ),
    },
    {
      kind: "cogs",
      count: await count(
        sql`select count(*)::int as n from ${cogsPeriods} where ${cogsPeriods.channelId} = ${channelId}`,
      ),
    },
    {
      kind: "noon_months",
      count: await count(
        sql`select count(*)::int as n from ${noonPeriods}
          where ${noonPeriods.channelId} = ${channelId} and ${standing(noonPeriods.journalEntryId)}`,
      ),
    },
    {
      kind: "ebay_months",
      count: await count(
        sql`select count(*)::int as n from ${ebayPeriods}
          where ${ebayPeriods.channelId} = ${channelId} and ${standing(ebayPeriods.journalEntryId)}`,
      ),
    },
    {
      kind: "noon_payouts",
      count: await count(
        sql`select count(*)::int as n from ${noonTransactions}
          where ${noonTransactions.channelId} = ${channelId}
            and ${standing(noonTransactions.depositEntryId)}`,
      ),
    },
  ];
  return found.filter((b) => b.count > 0);
}

/**
 * Removes a Noon or eBay channel and everything brought in for it. Refuses an Amazon
 * marketplace, and any channel with something in the books (`channelRemovalBlockers`).
 */
export async function removeChannel(
  tx: Transaction,
  channelId: string,
): Promise<{ id: string; name: string; kind: string }> {
  const [channel] = await tx
    .select({ id: salesChannels.id, name: salesChannels.name, kind: salesChannels.kind })
    .from(salesChannels)
    .where(sql`${salesChannels.id} = ${channelId}`)
    .for("update");
  if (!channel) throw new ChannelRemovalError("This channel no longer exists.");
  if (channel.kind === "amazon") {
    throw new ChannelRemovalError(
      "Amazon marketplaces come from their account: remove the account, or switch this one off.",
    );
  }
  const blockers = await channelRemovalBlockers(tx, channelId);
  if (blockers.length) {
    throw new ChannelRemovalError(
      `${channel.name} still has ${describeBlockers(blockers)} in your books. Take ${blockers.length > 1 ? "them" : "it"} out first.`,
    );
  }
  // A website's own connection goes with it, its key forgotten. A custom site's keys are
  // deleted with the channel (cascade), so they stop working at once.
  if (channel.kind === "website") {
    await tx.execute(
      sql`update ${connections} set secret = null, status = 'disconnected'
        where provider in ('woocommerce', 'shopify', 'orders_api')
          and settings->>'channelId' = ${channelId}`,
    );
  }
  // Noon and eBay months that were taken out of the books keep their reversed entries; the
  // month rows themselves go with the channel (cascade), like its transactions and orders.
  await tx.delete(salesChannels).where(sql`${salesChannels.id} = ${channelId}`);
  return channel;
}

/** The marketplaces of an Amazon account, and its settlements (uploaded ones included). */
const accountChannels = (connectionId: string) =>
  sql`(select ch.id from sales_channels ch where ch.connection_id = ${connectionId})`;
const accountSettlements = (connectionId: string) =>
  or(
    eq(settlements.connectionId, connectionId),
    sql`${settlements.channelId} in ${accountChannels(connectionId)}`,
  );

/**
 * What keeps an Amazon account from being removed: settlements whose entry still stands and cost
 * of goods sold months. `reconciled` counts the settlements whose matched deposit is on a
 * finished bank reconciliation (they're taken out leaving the deposit, `unpostSettlement`).
 * Settlements already out of the books don't hold it.
 */
export async function amazonAccountBlockers(
  tx: Transaction,
  connectionId: string,
): Promise<{ settlements: number; reconciled: number; cogsMonths: number }> {
  const [posted] = await tx
    .select({
      n: sql<number>`count(*)::int`,
      reconciled: sql<number>`(count(*) filter (where exists (
        select 1 from journal_entries d
          join journal_lines l on l.journal_entry_id = d.id
          join reconciliation_lines rl on rl.journal_line_id = l.id
          join reconciliations r on r.id = rl.reconciliation_id
        where d.id = ${settlements.depositEntryId} and d.reversed_by_entry_id is null
          and r.status = 'completed')))::int`,
    })
    .from(settlements)
    .where(and(accountSettlements(connectionId), standing(settlements.journalEntryId)));
  const [cogs] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(cogsPeriods)
    .where(sql`${cogsPeriods.channelId} in ${accountChannels(connectionId)}`);
  return {
    settlements: Number(posted?.n ?? 0),
    reconciled: Number(posted?.reconciled ?? 0),
    cogsMonths: Number(cogs?.n ?? 0),
  };
}

/** What removing an Amazon account deletes, counted, to say before it's done. */
export async function amazonAccountContents(tx: Transaction, connectionId: string) {
  const mine = accountChannels(connectionId);
  const result = await tx.execute<{
    orders: number;
    settlements: number;
    review_requests: number;
    listing_watches: number;
    sku_links: number;
  }>(sql`select
    (select count(*) from orders o where o.channel_id in ${mine})::int as orders,
    (select count(*) from ${settlements} where ${accountSettlements(connectionId)})::int as settlements,
    (select count(*) from review_requests r join orders o on o.id = r.order_id
      where o.channel_id in ${mine})::int as review_requests,
    (select count(*) from listing_watches w where w.channel_id in ${mine})::int as listing_watches,
    (select count(*) from product_skus p where p.channel_id in ${mine})::int as sku_links`);
  const row = result.rows[0];
  return {
    orders: Number(row?.orders ?? 0),
    settlements: Number(row?.settlements ?? 0),
    reviewRequests: Number(row?.review_requests ?? 0),
    listingWatches: Number(row?.listing_watches ?? 0),
    skuLinks: Number(row?.sku_links ?? 0),
  };
}

/**
 * Removes an Amazon account connected by mistake: its marketplaces with everything brought in
 * for them, its settlements and the connection itself, so nothing can bring them back. The books
 * don't change: it's refused while anything of it is in them (`amazonAccountBlockers`). Issued
 * invoices stay (they're the company's documents), and so do journal entries already reversed.
 */
export async function removeAmazonAccount(
  tx: Transaction,
  connectionId: string,
): Promise<{
  name: string;
  marketplaces: string[];
  deleted: Awaited<ReturnType<typeof amazonAccountContents>>;
}> {
  const [account] = await tx
    .select({ id: connections.id, name: connections.name, settings: connections.settings })
    .from(connections)
    .where(and(eq(connections.id, connectionId), eq(connections.provider, "amazon_sp")))
    .for("update");
  if (!account) throw new ChannelRemovalError("This Amazon account no longer exists.");
  // Locked before checking, so a settlement or a month can't post in between.
  const channels = await tx
    .select({ id: salesChannels.id, name: salesChannels.name })
    .from(salesChannels)
    .where(eq(salesChannels.connectionId, connectionId))
    .orderBy(salesChannels.name)
    .for("update");
  await tx
    .select({ id: settlements.id })
    .from(settlements)
    .where(accountSettlements(connectionId))
    .for("update");
  const blocked = await amazonAccountBlockers(tx, connectionId);
  const held: ChannelRemovalBlocker[] = [
    { kind: "settlements" as const, count: blocked.settlements },
    { kind: "cogs" as const, count: blocked.cogsMonths },
  ].filter((b) => b.count > 0);
  if (held.length) {
    const several = held.length > 1 || (held[0]?.count ?? 0) > 1;
    throw new ChannelRemovalError(
      `${account.name} still has ${describeBlockers(held)} in your books. Take ${several ? "them" : "it"} out first.`,
    );
  }
  const deleted = await amazonAccountContents(tx, connectionId);
  await tx.delete(settlements).where(accountSettlements(connectionId));
  if (channels.length) {
    await tx.delete(salesChannels).where(
      inArray(
        salesChannels.id,
        channels.map((c) => c.id),
      ),
    );
  }
  // Amazon Ads logins are managed on the marketplaces' pages: with no account left in the region
  // there'd be no page to disconnect them from, so their credentials go too.
  const region = String(account.settings.region ?? "");
  const [other] = await tx
    .select({ id: connections.id })
    .from(connections)
    .where(
      and(
        eq(connections.provider, "amazon_sp"),
        ne(connections.id, connectionId),
        ne(connections.status, "disconnected"),
        sql`${connections.settings}->>'region' = ${region}`,
      ),
    )
    .limit(1);
  if (!other) {
    const logins = await tx
      .select({ id: connections.id })
      .from(connections)
      .where(
        and(
          eq(connections.provider, "amazon_ads"),
          sql`${connections.settings}->>'region' = ${region}`,
        ),
      );
    for (const login of logins) await disconnectConnection(tx, login.id);
  }
  await tx.delete(connections).where(eq(connections.id, connectionId));
  return { name: account.name, marketplaces: channels.map((c) => c.name), deleted };
}

const BLOCKER_LABELS: Record<ChannelRemovalBlocker["kind"], [string, string]> = {
  settlements: ["Amazon settlement", "Amazon settlements"],
  cogs: ["posted cost of goods sold month", "posted cost of goods sold months"],
  noon_months: ["posted Noon month", "posted Noon months"],
  ebay_months: ["posted eBay month", "posted eBay months"],
  noon_payouts: ["Noon payout matched to a deposit", "Noon payouts matched to deposits"],
};

/** "2 posted Noon months and 1 Amazon settlement", for messages. */
export function describeBlockers(blockers: readonly ChannelRemovalBlocker[]): string {
  const parts = blockers.map((b) => {
    const [one, many] = BLOCKER_LABELS[b.kind];
    return `${b.count} ${b.count === 1 ? one : many}`;
  });
  if (parts.length < 2) return parts[0] ?? "";
  return `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}
