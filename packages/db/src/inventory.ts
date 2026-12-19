import { ORDER_STATUS_GROUPS } from "@bookalyze/core";
import { and, asc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import type { Transaction } from "./client";
import { connections } from "./schema/banking";
import { channelSkus, orderItems, orders, salesChannels } from "./schema/commerce";
import { dropshipSkus, productSkus, products } from "./schema/inventory";

/**
 * Products and the marketplace SKUs linked to them (phase 5, slice 1). Run inside `withOrg()`.
 * A linked SKU says how many units of the product one listing unit holds, so units sold are
 * order quantities × units.
 */

export class InventoryError extends Error {
  constructor(
    message: string,
    readonly code: "duplicate" | "linked" | "not_found" = "not_found",
  ) {
    super(message);
  }
}

export type ProductInput = {
  name: string;
  sku: string | null;
  notes: string | null;
  /** Weight of one, in any unit used for all products. Left as is when undefined. */
  unitWeight?: string | null;
  /** Counted in stock (default); off for a product made to order. Left as is when undefined. */
  tracksStock?: boolean;
  /** Not counted in stock: whether it can be ordered now. Left as is when undefined. */
  inStock?: boolean;
  /**
   * A supplier ships it to the buyer (never counted in stock). Left as is when undefined; when
   * true, `tracksStock` is saved off whatever it says.
   */
  dropship?: boolean;
  /** Who supplies it (a vendor). Left as is when undefined. */
  supplierId?: string | null;
  /** Dropship: the supplier's price for one, in the main currency. Left as is when undefined. */
  supplierUnitCost?: string | null;
};

export type LinkedSku = {
  id: string;
  channelId: string;
  channelName: string;
  sku: string;
  units: number;
  /** When the listing is a bundle: the other products in it, and how many of each. */
  bundleWith: { productId: string; name: string; units: number }[];
};

export type ProductRow = {
  id: string;
  name: string;
  sku: string | null;
  notes: string | null;
  unitWeight: string | null;
  tracksStock: boolean;
  inStock: boolean;
  dropship: boolean;
  supplierId: string | null;
  supplierName: string | null;
  supplierUnitCost: string | null;
  isArchived: boolean;
  createdAt: Date;
  skus: LinkedSku[];
  /** Product units sold in the last 30 days (cancelled orders left out). */
  unitsSold30d: number;
};

/** How many days "units sold" looks back. */
export const UNITS_SOLD_DAYS = 30;

const cancelled = sql.raw(ORDER_STATUS_GROUPS.cancelled.map((s) => `'${s}'`).join(", "));

function isUniqueViolation(error: unknown): boolean {
  const cause = (error as { cause?: { code?: string } }).cause;
  return cause?.code === "23505" || (error as { code?: string }).code === "23505";
}

const duplicateSku = () =>
  new InventoryError("You already have a product with this SKU. Use another code.", "duplicate");

function like(search: string) {
  return `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** Product units sold per product over the last 30 days. */
async function unitsSold(tx: Transaction, productIds: readonly string[]) {
  if (!productIds.length) return new Map<string, number>();
  const rows = await tx
    .select({
      productId: productSkus.productId,
      units: sql<number>`coalesce(sum(${orderItems.quantityOrdered} * ${productSkus.units}), 0)::int`,
    })
    .from(productSkus)
    .innerJoin(orders, eq(orders.channelId, productSkus.channelId))
    .innerJoin(
      orderItems,
      and(eq(orderItems.orderId, orders.id), eq(orderItems.sku, productSkus.sku)),
    )
    .where(
      and(
        inArray(productSkus.productId, [...productIds]),
        sql`${orders.purchasedAt} >= now() - make_interval(days => ${UNITS_SOLD_DAYS})`,
        sql`${orders.status} not in (${cancelled})`,
      ),
    )
    .groupBy(productSkus.productId);
  return new Map(rows.map((r) => [r.productId, Number(r.units)]));
}

async function linkedSkus(tx: Transaction, productIds: readonly string[]) {
  if (!productIds.length) return new Map<string, LinkedSku[]>();
  const rows = await tx
    .select({
      id: productSkus.id,
      productId: productSkus.productId,
      channelId: productSkus.channelId,
      channelName: salesChannels.name,
      sku: productSkus.sku,
      units: productSkus.units,
    })
    .from(productSkus)
    .innerJoin(salesChannels, eq(salesChannels.id, productSkus.channelId))
    .where(inArray(productSkus.productId, [...productIds]))
    .orderBy(asc(salesChannels.name), asc(productSkus.sku));
  // Other products sharing these SKUs: the rest of each bundle.
  const partners = rows.length
    ? await tx
        .select({
          productId: productSkus.productId,
          name: products.name,
          channelId: productSkus.channelId,
          sku: productSkus.sku,
          units: productSkus.units,
        })
        .from(productSkus)
        .innerJoin(products, eq(products.id, productSkus.productId))
        .where(
          inArray(
            sql`(${productSkus.channelId}, ${productSkus.sku})`,
            rows.map((r) => sql`(${r.channelId}::uuid, ${r.sku})`),
          ),
        )
        .orderBy(asc(products.name))
    : [];
  const map = new Map<string, LinkedSku[]>();
  for (const { productId, ...sku } of rows) {
    const list = map.get(productId) ?? [];
    list.push({
      ...sku,
      bundleWith: partners
        .filter(
          (p) => p.channelId === sku.channelId && p.sku === sku.sku && p.productId !== productId,
        )
        .map((p) => ({ productId: p.productId, name: p.name, units: p.units })),
    });
    map.set(productId, list);
  }
  return map;
}

const productColumns = {
  id: products.id,
  name: products.name,
  sku: products.sku,
  notes: products.notes,
  unitWeight: products.unitWeight,
  tracksStock: products.tracksStock,
  inStock: products.inStock,
  dropship: products.dropship,
  supplierId: products.supplierId,
  supplierName: sql<
    string | null
  >`(select c.name from contacts c where c.id = ${products.supplierId})`,
  supplierUnitCost: products.supplierUnitCost,
  isArchived: products.isArchived,
  createdAt: products.createdAt,
};

async function withDetails(
  tx: Transaction,
  rows: Omit<ProductRow, "skus" | "unitsSold30d">[],
): Promise<ProductRow[]> {
  const ids = rows.map((r) => r.id);
  const [skus, sold] = [await linkedSkus(tx, ids), await unitsSold(tx, ids)];
  return rows.map((r) => ({ ...r, skus: skus.get(r.id) ?? [], unitsSold30d: sold.get(r.id) ?? 0 }));
}

/** Products by name, with their linked SKUs and units sold. Archived ones only when asked. */
export async function listProducts(
  tx: Transaction,
  options: { search?: string | null; includeArchived?: boolean } = {},
): Promise<ProductRow[]> {
  const pattern = options.search?.trim() ? like(options.search.trim()) : null;
  const rows = await tx
    .select(productColumns)
    .from(products)
    .where(
      and(
        options.includeArchived ? undefined : eq(products.isArchived, false),
        pattern
          ? or(
              ilike(products.name, pattern),
              ilike(products.sku, pattern),
              sql`exists (select 1 from ${productSkus} ps where ps.product_id = "products"."id" and ps.sku ilike ${pattern})`,
            )
          : undefined,
      ),
    )
    .orderBy(asc(products.isArchived), sql`lower(${products.name})`, asc(products.id));
  return withDetails(tx, rows);
}

export async function getProduct(tx: Transaction, id: string): Promise<ProductRow | null> {
  const rows = await tx.select(productColumns).from(products).where(eq(products.id, id));
  const [row] = await withDetails(tx, rows);
  return row ?? null;
}

async function ownSkuTaken(tx: Transaction, sku: string, exceptId?: string) {
  const [row] = await tx
    .select({ id: products.id })
    .from(products)
    .where(
      and(
        sql`lower(${products.sku}) = lower(${sku})`,
        exceptId ? sql`${products.id} <> ${exceptId}` : undefined,
      ),
    )
    .limit(1);
  return Boolean(row);
}

export async function createProduct(
  tx: Transaction,
  input: ProductInput & { orgId: string; userId: string | null },
) {
  if (input.sku && (await ownSkuTaken(tx, input.sku))) throw duplicateSku();
  try {
    const [row] = await tx
      .insert(products)
      .values({
        organizationId: input.orgId,
        name: input.name,
        sku: input.sku,
        notes: input.notes,
        unitWeight: input.unitWeight ?? null,
        tracksStock: input.dropship ? false : (input.tracksStock ?? true),
        inStock: input.inStock ?? true,
        dropship: input.dropship ?? false,
        supplierId: input.supplierId ?? null,
        supplierUnitCost: input.dropship ? (input.supplierUnitCost ?? null) : null,
        createdBy: input.userId,
      })
      .returning();
    if (!row) throw new InventoryError("The product couldn't be saved.");
    return row;
  } catch (error) {
    if (isUniqueViolation(error)) throw duplicateSku();
    throw error;
  }
}

export async function updateProduct(tx: Transaction, input: ProductInput & { id: string }) {
  if (input.sku && (await ownSkuTaken(tx, input.sku, input.id))) throw duplicateSku();
  try {
    const [row] = await tx
      .update(products)
      .set({
        name: input.name,
        sku: input.sku,
        notes: input.notes,
        ...(input.unitWeight !== undefined ? { unitWeight: input.unitWeight } : {}),
        ...(input.tracksStock !== undefined && !input.dropship
          ? { tracksStock: input.tracksStock }
          : {}),
        ...(input.inStock !== undefined ? { inStock: input.inStock } : {}),
        ...(input.dropship !== undefined
          ? input.dropship
            ? { dropship: true, tracksStock: false }
            : { dropship: false, supplierUnitCost: null }
          : {}),
        ...(input.supplierId !== undefined ? { supplierId: input.supplierId } : {}),
        ...(input.supplierUnitCost !== undefined && input.dropship !== false
          ? { supplierUnitCost: input.supplierUnitCost }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(products.id, input.id))
      .returning();
    if (!row) throw new InventoryError("This product no longer exists.");
    return row;
  } catch (error) {
    if (isUniqueViolation(error)) throw duplicateSku();
    throw error;
  }
}

export async function setProductArchived(tx: Transaction, id: string, archived: boolean) {
  const [row] = await tx
    .update(products)
    .set({ isArchived: archived, updatedAt: new Date() })
    .where(eq(products.id, id))
    .returning({ id: products.id, name: products.name });
  if (!row) throw new InventoryError("This product no longer exists.");
  return row;
}

/**
 * Links a marketplace SKU to a product. Linking it again to the same product changes its units;
 * a SKU already linked to another product is refused (unlink it there first).
 */
export async function linkSku(
  tx: Transaction,
  input: {
    orgId: string;
    userId: string | null;
    productId: string;
    channelId: string;
    sku: string;
    units: number;
    /** The listing is a bundle: link this product too, alongside the others already in it. */
    bundle?: boolean;
  },
) {
  const [product] = await tx
    .select({ id: products.id })
    .from(products)
    .where(eq(products.id, input.productId));
  if (!product) throw new InventoryError("This product no longer exists.");
  const links = await tx
    .select({
      id: productSkus.id,
      productId: productSkus.productId,
      productName: products.name,
    })
    .from(productSkus)
    .innerJoin(products, eq(products.id, productSkus.productId))
    .where(and(eq(productSkus.channelId, input.channelId), eq(productSkus.sku, input.sku)));
  const existing = links.find((l) => l.productId === input.productId);
  const other = links.find((l) => l.productId !== input.productId);
  if (other && !input.bundle) {
    throw new InventoryError(
      `${input.sku} is already linked to ${other.productName}. Unlink it there first, or tick "It's a bundle" if the listing holds both.`,
      "linked",
    );
  }
  // Linked to a product means it ships from stock, so it's no longer a dropship SKU.
  await tx
    .delete(dropshipSkus)
    .where(and(eq(dropshipSkus.channelId, input.channelId), eq(dropshipSkus.sku, input.sku)));
  try {
    if (existing) {
      const [row] = await tx
        .update(productSkus)
        .set({ units: input.units })
        .where(eq(productSkus.id, existing.id))
        .returning();
      if (!row) throw new InventoryError("This link no longer exists.");
      return row;
    }
    const [row] = await tx
      .insert(productSkus)
      .values({
        organizationId: input.orgId,
        productId: input.productId,
        channelId: input.channelId,
        sku: input.sku,
        units: input.units,
        createdBy: input.userId,
      })
      .returning();
    if (!row) throw new InventoryError("The link couldn't be saved.");
    return row;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new InventoryError(`${input.sku} is already linked to this product.`, "linked");
    }
    throw error;
  }
}

/**
 * Makes a SKU a bundle: one listing unit holds each of `components` (product × units). Replaces
 * whatever the SKU was linked to.
 */
export async function linkBundle(
  tx: Transaction,
  input: {
    orgId: string;
    userId: string | null;
    channelId: string;
    sku: string;
    components: { productId: string; units: number }[];
  },
) {
  const ids = [...new Set(input.components.map((c) => c.productId))];
  if (ids.length < 2 || ids.length !== input.components.length) {
    throw new InventoryError("A bundle holds two or more different products.");
  }
  const found = await tx
    .select({ id: products.id })
    .from(products)
    .where(inArray(products.id, ids));
  if (found.length !== ids.length)
    throw new InventoryError("One of the products no longer exists.");
  await tx
    .delete(productSkus)
    .where(and(eq(productSkus.channelId, input.channelId), eq(productSkus.sku, input.sku)));
  return tx
    .insert(productSkus)
    .values(
      input.components.map((c) => ({
        organizationId: input.orgId,
        productId: c.productId,
        channelId: input.channelId,
        sku: input.sku,
        units: c.units,
        createdBy: input.userId,
      })),
    )
    .returning();
}

export async function unlinkSku(tx: Transaction, id: string) {
  const [row] = await tx.delete(productSkus).where(eq(productSkus.id, id)).returning();
  if (!row) throw new InventoryError("This SKU is no longer linked.");
  return row;
}

export type UnlinkedSku = {
  channelId: string;
  channelName: string;
  sku: string;
  /** The product title on the most recent order, or the marketplace's listing title. */
  title: string | null;
  orders: number;
  /** Listing units ordered (cancelled orders left out). */
  units: number;
  /** Null for a SKU the marketplace lists that hasn't been ordered yet. */
  lastOrderedAt: Date | null;
  /** Units the marketplace holds that can be sold (FBA, WFS), when its SKUs were last brought in. */
  fulfillable: number | null;
  /** The channel's marketplace (amazon, walmart…), to say whose warehouse holds them. */
  channelKind: string;
};

/**
 * Seller SKUs that aren't linked to a product yet, on marketplaces still connected: every SKU
 * seen on orders, and every SKU the marketplace lists (its FBA inventory) even if never sold, as
 * long as it holds or expects some units (a listing never ordered with nothing in stock or on its
 * way has nothing to count, so it's left out). Most recently ordered first, then the
 * never-ordered ones by title; with how many in all.
 */
export async function unlinkedSkus(
  tx: Transaction,
  options: { limit: number },
): Promise<{ rows: UnlinkedSku[]; total: number }> {
  const candidates = sql`
    with seen as (
      select o.channel_id, oi.sku,
        (array_agg(oi.title order by o.purchased_at desc) filter (where oi.title is not null))[1] as title,
        count(distinct o.id)::int as orders,
        coalesce(sum(oi.quantity_ordered) filter (where o.status not in (${cancelled})), 0)::int as units,
        max(o.purchased_at) as last_ordered_at
      from ${orderItems} oi
      join ${orders} o on o.id = oi.order_id
      where oi.sku is not null and length(trim(oi.sku)) > 0
      group by o.channel_id, oi.sku
    ),
    candidates as (
      select coalesce(s.channel_id, l.channel_id) as channel_id,
        coalesce(s.sku, l.sku) as sku,
        coalesce(s.title, l.title) as title,
        coalesce(s.orders, 0) as orders,
        coalesce(s.units, 0) as units,
        s.last_ordered_at,
        l.fulfillable,
        coalesce(l.fulfillable, 0) + coalesce(l.reserved, 0) + coalesce(l.inbound, 0)
          + coalesce(l.unfulfillable, 0) + coalesce(l.researching, 0) as held
      from seen s
      full outer join ${channelSkus} l on l.channel_id = s.channel_id and l.sku = s.sku
    )
    select c.*, sc.name as channel_name, sc.kind as channel_kind
    from candidates c
    join ${salesChannels} sc on sc.id = c.channel_id
    where (c.orders > 0 or c.held > 0)
      and (
        sc.connection_id is null
        or exists (
          select 1 from ${connections} cn
          where cn.id = sc.connection_id and cn.status <> 'disconnected'
        )
      )
      and not exists (
        select 1 from ${productSkus} ps where ps.channel_id = c.channel_id and ps.sku = c.sku
      )
      and not exists (
        select 1 from ${dropshipSkus} d where d.channel_id = c.channel_id and d.sku = c.sku
      )`;
  const rows = await tx.execute<{
    channel_id: string;
    channel_name: string;
    channel_kind: string;
    sku: string;
    title: string | null;
    orders: number;
    units: number;
    last_ordered_at: string | Date | null;
    fulfillable: number | null;
  }>(sql`${candidates}
    order by c.last_ordered_at desc nulls last, lower(coalesce(c.title, c.sku)), c.sku
    limit ${options.limit}`);
  const count = await tx.execute<{ total: number }>(
    sql`select count(*)::int as total from (${candidates}) x`,
  );
  return {
    rows: rows.rows.map((r) => ({
      channelId: r.channel_id,
      channelName: r.channel_name,
      sku: r.sku,
      title: r.title,
      orders: Number(r.orders),
      units: Number(r.units),
      lastOrderedAt: r.last_ordered_at ? new Date(r.last_ordered_at) : null,
      fulfillable: r.fulfillable === null ? null : Number(r.fulfillable),
      channelKind: r.channel_kind,
    })),
    total: Number(count.rows[0]?.total ?? 0),
  };
}

export type DropshipSku = {
  channelId: string;
  channelName: string;
  sku: string;
  title: string | null;
  orders: number;
};

/**
 * Marks a marketplace SKU as dropshipped: a partner ships it, so it stays unlinked and cost of
 * goods sold leaves it out. Refused while it's linked to a product (unlink it there first).
 */
export async function markSkuDropship(
  tx: Transaction,
  input: { orgId: string; userId: string | null; channelId: string; sku: string },
) {
  const sku = input.sku.trim();
  if (!sku) throw new InventoryError("Choose a SKU.");
  const [linked] = await tx
    .select({ name: products.name })
    .from(productSkus)
    .innerJoin(products, eq(products.id, productSkus.productId))
    .where(and(eq(productSkus.channelId, input.channelId), eq(productSkus.sku, sku)));
  if (linked) {
    throw new InventoryError(
      `${sku} is linked to ${linked.name}, so it ships from your stock. Unlink it there first.`,
      "linked",
    );
  }
  await tx
    .insert(dropshipSkus)
    .values({
      organizationId: input.orgId,
      channelId: input.channelId,
      sku,
      createdBy: input.userId,
    })
    .onConflictDoNothing();
}

/** Takes a SKU off the dropship list: it shows under "not linked" again. */
export async function unmarkSkuDropship(
  tx: Transaction,
  input: { channelId: string; sku: string },
): Promise<boolean> {
  const rows = await tx
    .delete(dropshipSkus)
    .where(and(eq(dropshipSkus.channelId, input.channelId), eq(dropshipSkus.sku, input.sku)))
    .returning({ id: dropshipSkus.id });
  return rows.length > 0;
}

/** The SKUs marked as dropshipped, with their latest title and orders, by channel then title. */
export async function listDropshipSkus(tx: Transaction): Promise<DropshipSku[]> {
  const rows = await tx.execute<{
    channel_id: string;
    channel_name: string;
    sku: string;
    title: string | null;
    orders: number;
  }>(sql`
    select * from (
    select d.channel_id, sc.name as channel_name, d.sku,
      coalesce(
        (select oi.title from ${orderItems} oi join ${orders} o on o.id = oi.order_id
          where o.channel_id = d.channel_id and oi.sku = d.sku and oi.title is not null
          order by o.purchased_at desc limit 1),
        (select l.title from ${channelSkus} l where l.channel_id = d.channel_id and l.sku = d.sku)
      ) as title,
      (select count(distinct o.id) from ${orderItems} oi join ${orders} o on o.id = oi.order_id
        where o.channel_id = d.channel_id and oi.sku = d.sku)::int as orders
    from ${dropshipSkus} d
    join ${salesChannels} sc on sc.id = d.channel_id
    ) x
    order by channel_name, lower(coalesce(title, sku)), sku`);
  return rows.rows.map((r) => ({
    channelId: r.channel_id,
    channelName: r.channel_name,
    sku: r.sku,
    title: r.title,
    orders: Number(r.orders),
  }));
}

export type ListedSku = {
  sku: string;
  asin: string | null;
  title: string | null;
  fulfillable: number | null;
  reserved?: number | null;
  inbound?: number | null;
  unfulfillable?: number | null;
  researching?: number | null;
};

/** Saves the SKUs a marketplace lists (from its FBA inventory) and when they were brought in. */
export async function saveChannelSkus(
  tx: Transaction,
  input: { orgId: string; channelId: string; skus: ListedSku[]; at?: Date },
): Promise<number> {
  const at = input.at ?? new Date();
  const unique = new Map(input.skus.filter((s) => s.sku.trim()).map((s) => [s.sku, s] as const));
  for (const sku of unique.values()) {
    await tx
      .insert(channelSkus)
      .values({ organizationId: input.orgId, channelId: input.channelId, ...sku, seenAt: at })
      .onConflictDoUpdate({
        target: [channelSkus.channelId, channelSkus.sku],
        set: {
          // A stock list without the listing ID (Walmart's) keeps the one already known.
          asin: sql`coalesce(excluded.asin, ${channelSkus.asin})`,
          title: sku.title,
          fulfillable: sku.fulfillable,
          reserved: sku.reserved ?? null,
          inbound: sku.inbound ?? null,
          unfulfillable: sku.unfulfillable ?? null,
          researching: sku.researching ?? null,
          seenAt: at,
        },
      });
  }
  await tx
    .update(salesChannels)
    .set({ skusSyncedAt: at })
    .where(eq(salesChannels.id, input.channelId));
  return unique.size;
}

/**
 * Creates a product from a SKU seen on orders: named after the latest product title, with the
 * seller SKU as its own code (unless another product already uses it), and the SKU linked as
 * one unit.
 */
export async function createProductFromSku(
  tx: Transaction,
  input: { orgId: string; userId: string | null; channelId: string; sku: string },
) {
  const [seen] = await tx
    .select({ title: orderItems.title })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(eq(orders.channelId, input.channelId), eq(orderItems.sku, input.sku)))
    .orderBy(sql`(${orderItems.title} is null)`, sql`${orders.purchasedAt} desc`)
    .limit(1);
  const [listed] = await tx
    .select({ title: channelSkus.title })
    .from(channelSkus)
    .where(and(eq(channelSkus.channelId, input.channelId), eq(channelSkus.sku, input.sku)));
  if (!seen && !listed)
    throw new InventoryError("This SKU isn't on any order or listing any more.");
  const product = await createProduct(tx, {
    orgId: input.orgId,
    userId: input.userId,
    name: seen?.title?.trim() || listed?.title?.trim() || input.sku,
    sku: (await ownSkuTaken(tx, input.sku)) ? null : input.sku,
    notes: null,
  });
  const link = await linkSku(tx, {
    orgId: input.orgId,
    userId: input.userId,
    productId: product.id,
    channelId: input.channelId,
    sku: input.sku,
    units: 1,
  });
  return { product, link };
}

// Channels (with their connection) a SKU can be linked on: every channel the company has.
export async function inventoryChannels(tx: Transaction) {
  return tx
    .select({
      id: salesChannels.id,
      name: salesChannels.name,
      kind: salesChannels.kind,
      isActive: salesChannels.isActive,
    })
    .from(salesChannels)
    .leftJoin(connections, eq(connections.id, salesChannels.connectionId))
    .where(sql`${connections.status} is distinct from 'disconnected'`)
    .orderBy(asc(salesChannels.name));
}

/**
 * What each marketplace last reported holding for each SKU (Amazon FBA and the others that say),
 * for the public API's channel stock. Only SKUs with a reported count; `channel` narrows to one
 * channel by name ("Amazon.ca") or marketplace ID, case ignored. Run inside `withOrg()`.
 */
export async function listChannelStock(tx: Transaction, input: { channel?: string } = {}) {
  const channel = input.channel?.trim();
  return tx
    .select({
      channelId: salesChannels.id,
      channel: salesChannels.name,
      kind: salesChannels.kind,
      marketplaceId: salesChannels.marketplaceId,
      sku: channelSkus.sku,
      asin: channelSkus.asin,
      title: channelSkus.title,
      fulfillable: channelSkus.fulfillable,
      reserved: channelSkus.reserved,
      inbound: channelSkus.inbound,
      unfulfillable: channelSkus.unfulfillable,
      seenAt: channelSkus.seenAt,
    })
    .from(channelSkus)
    .innerJoin(salesChannels, eq(salesChannels.id, channelSkus.channelId))
    .where(
      and(
        sql`${channelSkus.fulfillable} is not null`,
        channel
          ? or(
              sql`lower(${salesChannels.name}) = lower(${channel})`,
              sql`lower(${salesChannels.marketplaceId}) = lower(${channel})`,
            )
          : undefined,
      ),
    )
    .orderBy(asc(salesChannels.name), asc(channelSkus.sku));
}
