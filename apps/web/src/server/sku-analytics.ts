import "server-only";
import {
  type AnalyticsThresholds,
  assessSku,
  can,
  compareAssessments,
  oldestInStock,
  type SkuAssessment,
  type SkuVerdict,
  salesVelocity,
} from "@bookalyze/core";
import {
  getAnalyticsSettings,
  reorderProducts,
  skuProductLinks,
  stockLotsByProduct,
} from "@bookalyze/db";
import { notFound } from "next/navigation";
import { nowIn } from "@/lib/dates";
import { inOrg } from "./accounting";
import { guardWrites } from "./billing";
import type { CommerceContext } from "./commerce";
import { getOrgContext } from "./org";
import { productProfit } from "./product-profit";

/**
 * Analytics → Products to act on: each marketplace SKU's profit in the period (from Profit by
 * product) and its products' stock (the reorder planner's pace, the stock lots' age), judged by
 * core's `assessSku` against the company's thresholds. Products in stock that sold nothing in
 * the period are listed too, on their own.
 */

export async function getAnalyticsContext(
  slug: string,
  feature = "analytics.profitability",
): Promise<CommerceContext> {
  const ctx = await getOrgContext(slug);
  if (!can(ctx.plan, ctx.enabledModules, feature) || !ctx.profile) notFound();
  await guardWrites(ctx, "analytics");
  return ctx as CommerceContext;
}

type StockInfo = { name: string; inStock: number; velocity: number; oldestStockOn: string | null };

export type ActRow = {
  key: string;
  name: string;
  /** The marketplace SKU; null for a product listed on its own (in stock, not selling). */
  sku: string | null;
  channel: { id: string; name: string } | null;
  currency: string | null;
  units: number;
  sales: string;
  profitAfterAds: string | null;
  adSpend: string;
  /** Units in stock of the product (for a bundle, the component judged); null: not stocked. */
  inStock: number | null;
  velocity: number;
  productNames: string[];
  assessment: SkuAssessment;
};

export type ProductsToActOn = {
  thresholds: AnalyticsThresholds & { saved: boolean };
  today: string;
  rows: ActRow[];
  counts: Record<SkuVerdict, number>;
};

export async function productsToActOn(
  ctx: CommerceContext,
  input: { from: string; to: string },
): Promise<ProductsToActOn> {
  const { timezone } = ctx.profile;
  const today = nowIn(timezone).date;
  const data = await inOrg(ctx, async (tx) => ({
    thresholds: await getAnalyticsSettings(tx),
    links: await skuProductLinks(tx),
    lots: await stockLotsByProduct(tx),
    stock: await reorderProducts(tx, { timezone, today }),
  }));
  const profit = await productProfit(ctx, input);

  const stock = new Map<string, StockInfo>();
  for (const p of data.stock) {
    stock.set(p.productId, {
      name: p.name,
      inStock: p.inStock,
      velocity: salesVelocity(p.dailyUnits),
      oldestStockOn: oldestInStock(data.lots.get(p.productId) ?? [], p.inStock),
    });
  }
  /** The component whose stock lasts longest at its pace (not selling counts as forever). */
  const daysLeft = (s: StockInfo) =>
    s.inStock <= 0 ? -1 : s.velocity > 0 ? s.inStock / s.velocity : Number.POSITIVE_INFINITY;

  const rows: ActRow[] = [];
  const soldProducts = new Set<string>();
  for (const channel of profit.channels) {
    for (const r of channel.rows) {
      const productIds = data.links
        .filter((l) => l.channelId === channel.channelId && l.sku === r.sku)
        .map((l) => l.productId);
      if (r.units > 0) for (const id of productIds) soldProducts.add(id);
      const parts = productIds.map((id) => stock.get(id)).filter((s): s is StockInfo => !!s);
      const worst = parts.reduce<StockInfo | null>(
        (w, s) => (w === null || daysLeft(s) > daysLeft(w) ? s : w),
        null,
      );
      const oldest = parts
        .map((s) => s.oldestStockOn)
        .filter((d): d is string => d !== null)
        .sort()[0];
      const assessment = assessSku(
        {
          units: r.units,
          sales: r.sales,
          profitBeforeAds: r.profitBeforeAds,
          profitAfterAds: r.profitAfterAds,
          productCost: r.productCost,
          inStock: worst ? worst.inStock : null,
          velocity: worst?.velocity ?? 0,
          oldestStockOn: oldest ?? null,
          today,
        },
        data.thresholds,
      );
      rows.push({
        key: `${channel.channelId}:${r.sku}`,
        name: r.label ?? parts[0]?.name ?? r.sku,
        sku: r.sku,
        channel: { id: channel.channelId, name: channel.name },
        currency: channel.currency,
        units: r.units,
        sales: r.sales,
        profitAfterAds: r.profitAfterAds,
        adSpend: r.adSpend,
        inStock: worst ? worst.inStock : null,
        velocity: worst?.velocity ?? 0,
        productNames: parts.map((p) => p.name),
        assessment,
      });
    }
  }

  // In stock, but none of its SKUs sold in the period: judged on its stock alone.
  for (const [productId, s] of stock) {
    if (soldProducts.has(productId) || s.inStock <= 0) continue;
    rows.push({
      key: `product:${productId}`,
      name: s.name,
      sku: null,
      channel: null,
      currency: null,
      units: 0,
      sales: "0",
      profitAfterAds: null,
      adSpend: "0",
      inStock: s.inStock,
      velocity: s.velocity,
      productNames: [s.name],
      assessment: assessSku(
        {
          units: 0,
          sales: "0",
          profitBeforeAds: null,
          profitAfterAds: null,
          productCost: null,
          inStock: s.inStock,
          velocity: s.velocity,
          oldestStockOn: s.oldestStockOn,
          today,
        },
        data.thresholds,
      ),
    });
  }

  rows.sort(
    (a, b) => compareAssessments(a.assessment, b.assessment) || a.name.localeCompare(b.name),
  );
  const counts: Record<SkuVerdict, number> = {
    discontinue: 0,
    watch: 0,
    continue: 0,
    too_early: 0,
  };
  for (const r of rows) counts[r.assessment.verdict] += 1;
  return { thresholds: data.thresholds, today, rows, counts };
}
