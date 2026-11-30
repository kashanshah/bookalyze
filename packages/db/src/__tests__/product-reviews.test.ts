import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../client";
import {
  listProductReviews,
  myProductReview,
  publishedProductReviews,
  saveProductReview,
  setProductReviewStatus,
} from "../product-reviews";
import * as schema from "../schema";

const ownerUrl =
  process.env.TEST_DATABASE_URL_MIGRATOR ??
  "postgres://bookalyze_owner:bookalyze_owner@localhost:5432/bookalyze_test";
const appUrl =
  process.env.TEST_DATABASE_URL ??
  "postgres://bookalyze_app:bookalyze_app@localhost:5432/bookalyze_test";
const owner = createDb(ownerUrl, { max: 1 });
const app = createDb(appUrl, { max: 2 });

let ana: string;
let ben: string;
let desk: string;

const review = {
  organizationId: null,
  comment: "Settlements post themselves now.",
  displayDetail: "Amazon seller, Canada",
};

beforeAll(async () => {
  const rows = await owner.db
    .insert(schema.user)
    .values([
      { name: "Ana Reviewer", email: "ana@product-reviews.test" },
      { name: "Ben Private", email: "ben@product-reviews.test" },
      { name: "Desk Admin", email: "desk@product-reviews.test" },
    ])
    .returning({ id: schema.user.id });
  ana = rows[0]?.id ?? "";
  ben = rows[1]?.id ?? "";
  desk = rows[2]?.id ?? "";
});

afterAll(async () => {
  await owner.pool.end();
  await app.pool.end();
});

describe("product reviews", () => {
  it("are one per person, private to them, and a rewrite replaces the first", async () => {
    await saveProductReview(app.db, ana, {
      ...review,
      rating: 4,
      displayName: "Ana R.",
      mayPublish: true,
    });
    await saveProductReview(app.db, ana, {
      ...review,
      rating: 5,
      displayName: "Ana R.",
      mayPublish: true,
    });
    await saveProductReview(app.db, ben, {
      ...review,
      rating: 3,
      displayName: "Ben P.",
      mayPublish: false,
    });
    const mine = await myProductReview(app.db, ana);
    expect(mine).toMatchObject({ rating: 5, status: "new" });
    // Ana can't read Ben's review.
    const seen = await app.db.transaction(async (tx) => {
      await tx.execute(
        `select set_config('role', 'app_runtime', true), set_config('app.user_id', '${ana}', true)`,
      );
      return tx.select().from(schema.productReviews);
    });
    expect(seen.map((r) => r.userId)).toEqual([ana]);
  });

  it("can't be published by the person who wrote them", async () => {
    await expect(
      app.db.transaction(async (tx) => {
        await tx.execute(
          `select set_config('role', 'app_runtime', true), set_config('app.user_id', '${ana}', true)`,
        );
        await tx.update(schema.productReviews).set({ status: "published" });
      }),
    ).rejects.toThrow();
  });

  it("are published by the desk, only with the person's permission, and the site sees only those", async () => {
    expect((await listProductReviews(app.db, desk)).map((r) => r.userId).sort()).toEqual(
      [ana, ben].sort(),
    );
    await setProductReviewStatus(app.db, desk, ana, "published");
    await expect(setProductReviewStatus(app.db, desk, ben, "published")).rejects.toThrow();
    const site = await publishedProductReviews(app.db);
    const anas = site.filter((r) => r.displayName === "Ana R.");
    expect(anas).toHaveLength(1);
    expect(anas[0]).toMatchObject({ rating: 5, displayDetail: "Amazon seller, Canada" });
    expect(Object.keys(anas[0] ?? {})).not.toContain("userId");
    expect(site.some((r) => r.displayName === "Ben P.")).toBe(false);
  });

  it("go back to the queue when rewritten after publishing", async () => {
    await saveProductReview(app.db, ana, {
      ...review,
      rating: 5,
      displayName: "Ana R.",
      mayPublish: true,
    });
    expect((await myProductReview(app.db, ana))?.status).toBe("new");
    expect((await publishedProductReviews(app.db)).some((r) => r.displayName === "Ana R.")).toBe(
      false,
    );
  });
});
