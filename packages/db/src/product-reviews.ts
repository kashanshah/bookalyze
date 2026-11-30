import { desc, eq, inArray, sql } from "drizzle-orm";
import { type Database, withSupportDesk, withUser } from "./client";
import { organization, type ProductReviewStatus, productReviews, user } from "./schema";

/**
 * Reviews of Bookalyze itself (schema/product-reviews.ts). People write their own through
 * `withUser()`; platform admins publish or hide them through `withSupportDesk()`; the public site
 * reads published ones through `published_product_reviews()`.
 */

export type ProductReview = typeof productReviews.$inferSelect;

export type ProductReviewInput = {
  organizationId: string | null;
  rating: number;
  comment: string | null;
  displayName: string;
  displayDetail: string | null;
  mayPublish: boolean;
};

/** The person's own review, if they wrote one. */
export async function myProductReview(db: Database, userId: string): Promise<ProductReview | null> {
  const [row] = await withUser(db, { userId }, (tx) =>
    tx.select().from(productReviews).where(eq(productReviews.userId, userId)),
  );
  return row ?? null;
}

/**
 * Writes or rewrites the person's review. A rewrite goes back to "new", so a published review
 * that changes is looked at again before the site shows it.
 */
export async function saveProductReview(
  db: Database,
  userId: string,
  input: ProductReviewInput,
): Promise<ProductReview> {
  const values = { ...input, status: "new" as const, publishedAt: null };
  const [row] = await withUser(db, { userId }, (tx) =>
    tx
      .insert(productReviews)
      .values({ userId, ...values })
      .onConflictDoUpdate({ target: productReviews.userId, set: values })
      .returning(),
  );
  if (!row) throw new Error("The review wasn't saved.");
  return row;
}

export type AdminProductReview = ProductReview & { email: string | null; company: string | null };

/** Every review, newest first, for the admin page. */
export async function listProductReviews(
  db: Database,
  adminUserId: string,
): Promise<AdminProductReview[]> {
  const rows = await withSupportDesk(db, { userId: adminUserId }, (tx) =>
    tx.select().from(productReviews).orderBy(desc(productReviews.createdAt)),
  );
  if (!rows.length) return [];
  // Who wrote each and in which company: names from the sign-in tables (not tenant data).
  const people = await db
    .select({ id: user.id, email: user.email })
    .from(user)
    .where(
      inArray(
        user.id,
        rows.map((r) => r.userId),
      ),
    );
  const orgIds = rows.map((r) => r.organizationId).filter((id): id is string => id !== null);
  const orgs = orgIds.length
    ? await db
        .select({ id: organization.id, name: organization.name })
        .from(organization)
        .where(inArray(organization.id, orgIds))
    : [];
  const email = new Map(people.map((p) => [p.id, p.email]));
  const company = new Map(orgs.map((o) => [o.id, o.name]));
  return rows.map((r) => ({
    ...r,
    email: email.get(r.userId) ?? null,
    company: r.organizationId ? (company.get(r.organizationId) ?? null) : null,
  }));
}

/**
 * Publishes or hides a review. Publishing needs the person's permission (the table refuses it
 * otherwise); "new" puts it back in the queue.
 */
export async function setProductReviewStatus(
  db: Database,
  adminUserId: string,
  reviewUserId: string,
  status: ProductReviewStatus,
): Promise<void> {
  await withSupportDesk(db, { userId: adminUserId }, (tx) =>
    tx
      .update(productReviews)
      .set({ status, publishedAt: status === "published" ? new Date() : null })
      .where(eq(productReviews.userId, reviewUserId)),
  );
}

export type PublishedProductReview = {
  rating: number;
  comment: string | null;
  displayName: string;
  displayDetail: string | null;
  publishedAt: string;
};

/** What bookalyze.com shows: published reviews the person allowed, newest first. */
export async function publishedProductReviews(db: Database): Promise<PublishedProductReview[]> {
  const result = await db.execute<{
    rating: number;
    comment: string | null;
    display_name: string;
    display_detail: string | null;
    published_at: Date | string;
  }>(sql`select * from published_product_reviews()`);
  return result.rows.map((r) => ({
    rating: Number(r.rating),
    comment: r.comment,
    displayName: r.display_name,
    displayDetail: r.display_detail,
    publishedAt: new Date(r.published_at).toISOString(),
  }));
}
