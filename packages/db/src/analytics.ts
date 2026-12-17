import {
  type AnalyticsThresholds,
  DEFAULT_ANALYTICS_THRESHOLDS,
  type VerdictSnapshot,
} from "@bookalyze/core";
import { and, eq, sql } from "drizzle-orm";
import type { Database, Transaction } from "./client";
import { analyticsDigestOptOuts, analyticsDigests, analyticsSettings } from "./schema/analytics";
import { productSkus } from "./schema/inventory";

/**
 * Analytics → Products to act on: the company's thresholds, which products each marketplace SKU
 * sells, and how old the stock is. Run inside `withOrg()`. The rules are core's `assessSku`.
 */

export type AnalyticsSettings = AnalyticsThresholds & { saved: boolean };

export async function getAnalyticsSettings(tx: Transaction): Promise<AnalyticsSettings> {
  const [row] = await tx.select().from(analyticsSettings).limit(1);
  return row
    ? {
        minMarginPct: row.minMarginPct,
        minRoiPct: row.minRoiPct,
        maxDaysOfStock: row.maxDaysOfStock,
        maxStockAgeDays: row.maxStockAgeDays,
        minUnits: row.minUnits,
        saved: true,
      }
    : { ...DEFAULT_ANALYTICS_THRESHOLDS, saved: false };
}

export async function saveAnalyticsSettings(
  tx: Transaction,
  input: AnalyticsThresholds & { orgId: string; userId: string | null },
) {
  const values = {
    minMarginPct: input.minMarginPct,
    minRoiPct: input.minRoiPct,
    maxDaysOfStock: input.maxDaysOfStock,
    maxStockAgeDays: input.maxStockAgeDays,
    minUnits: input.minUnits,
    updatedBy: input.userId,
    updatedAt: new Date(),
  };
  await tx
    .insert(analyticsSettings)
    .values({ organizationId: input.orgId, ...values })
    .onConflictDoUpdate({ target: analyticsSettings.organizationId, set: values });
}

/** Every SKU link: the products (and how many of each) a channel's SKU sells. */
export async function skuProductLinks(
  tx: Transaction,
): Promise<{ channelId: string; sku: string; productId: string; units: number }[]> {
  return tx
    .select({
      channelId: productSkus.channelId,
      sku: productSkus.sku,
      productId: productSkus.productId,
      units: productSkus.units,
    })
    .from(productSkus);
}

/** Each stocked product's lots with units left, oldest first: the day received and how many. */
export async function stockLotsByProduct(
  tx: Transaction,
): Promise<Map<string, { receivedOn: string; remaining: number }[]>> {
  const rows = await tx.execute<{ product_id: string; received_on: string; remaining: number }>(sql`
    select l.product_id, l.received_on::text as received_on,
      (l.quantity - coalesce((select sum(c.quantity) from lot_consumptions c
        where c.lot_id = l.id), 0))::int as remaining
    from inventory_lots l
    join products p on p.id = l.product_id
    where p.tracks_stock and not p.is_archived
    order by l.product_id, l.received_on, l.created_at`);
  const byProduct = new Map<string, { receivedOn: string; remaining: number }[]>();
  for (const r of rows.rows) {
    const remaining = Number(r.remaining);
    if (remaining <= 0) continue;
    const lots = byProduct.get(r.product_id) ?? [];
    lots.push({ receivedOn: r.received_on, remaining });
    byProduct.set(r.product_id, lots);
  }
  return byProduct;
}

/** Companies with Analytics switched on (the weekly email checks each one's plan itself). */
export async function analyticsDigestOrgIds(db: Database): Promise<string[]> {
  const rows = await db.execute<{ organization_id: string }>(
    sql`select organization_id from analytics_digest_orgs()`,
  );
  return rows.rows.map((r) => r.organization_id);
}

export type AnalyticsDigestState = { lastWeekOf: string; verdicts: VerdictSnapshot } | null;

export async function getAnalyticsDigest(tx: Transaction): Promise<AnalyticsDigestState> {
  const [row] = await tx
    .select({ lastWeekOf: analyticsDigests.lastWeekOf, verdicts: analyticsDigests.verdicts })
    .from(analyticsDigests)
    .limit(1);
  return row ?? null;
}

/** Records this week's digest as done, with each row's suggestion for next week's comparison. */
export async function saveAnalyticsDigest(
  tx: Transaction,
  input: { orgId: string; weekOf: string; verdicts: VerdictSnapshot; sent: boolean },
) {
  const values = {
    lastWeekOf: input.weekOf,
    verdicts: input.verdicts,
    updatedAt: new Date(),
    ...(input.sent ? { sentAt: new Date() } : {}),
  };
  await tx
    .insert(analyticsDigests)
    .values({ organizationId: input.orgId, ...values })
    .onConflictDoUpdate({ target: analyticsDigests.organizationId, set: values });
}

/** The people in the company who switched the weekly email off. */
export async function digestOptOutUserIds(tx: Transaction): Promise<Set<string>> {
  const rows = await tx
    .select({ userId: analyticsDigestOptOuts.userId })
    .from(analyticsDigestOptOuts);
  return new Set(rows.map((r) => r.userId));
}

/** Turns the weekly email on or off for one person in the company. */
export async function setDigestOptOut(
  tx: Transaction,
  input: { orgId: string; userId: string; optedOut: boolean },
) {
  if (input.optedOut) {
    await tx
      .insert(analyticsDigestOptOuts)
      .values({ organizationId: input.orgId, userId: input.userId })
      .onConflictDoNothing();
  } else {
    await tx
      .delete(analyticsDigestOptOuts)
      .where(
        and(
          eq(analyticsDigestOptOuts.organizationId, input.orgId),
          eq(analyticsDigestOptOuts.userId, input.userId),
        ),
      );
  }
}
