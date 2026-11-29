import { BILLING_PACKAGES, type PackageKey, SOLD_PACKAGE_KEYS } from "@bookalyze/core";
import { describe, expect, it } from "vitest";
import {
  BOOKS_INVOICING_PRO,
  INVOICING_FREE,
  INVOICING_PRO,
  PACKAGES,
  REVIEWS_ONLY,
  SELLER_EXTRAS,
} from "./pricing";

/** The site's prices are the app's (packages/core billing), so they can't drift apart. */
describe("pricing", () => {
  const usd = (amount: string) => Number(amount);

  it("shows the app's package prices", () => {
    const keys = { books: "books", seller: "seller", "seller-plus": "seller_plus" } as const;
    for (const p of PACKAGES) {
      const item = BILLING_PACKAGES[keys[p.id]];
      expect([p.monthly, p.yearly]).toEqual([usd(item.monthly), usd(item.yearly)]);
    }
  });

  it("accounts for every package the app sells", () => {
    // On the site now, or waiting for Invoicing's marketing pages (docs/INVOICING.md §8, PR 10).
    const onSite: PackageKey[] = [
      "books",
      "seller",
      "seller_plus",
      "seller_reviews",
      "seller_stock",
      "reviews_only",
    ];
    const notYet: PackageKey[] = ["invoicing_free", "invoicing_pro", "books_invoicing_pro"];
    expect([...SOLD_PACKAGE_KEYS].sort()).toEqual([...onSite, ...notYet].sort());
  });

  it("shows the app's Seller-with-one-extra prices and Review requests only", () => {
    const extras = { "seller-reviews": "seller_reviews", "seller-stock": "seller_stock" } as const;
    for (const a of SELLER_EXTRAS) {
      const item = BILLING_PACKAGES[extras[a.id]];
      expect(a.name).toBe(item.name);
      expect([a.monthly, a.yearly]).toEqual([usd(item.monthly), usd(item.yearly)]);
    }
    const only = BILLING_PACKAGES.reviews_only;
    expect(REVIEWS_ONLY.name).toBe(only.name);
    expect([REVIEWS_ONLY.monthly, REVIEWS_ONLY.yearly]).toEqual([
      usd(only.monthly),
      usd(only.yearly),
    ]);
  });

  it("shows the app's invoicing packages: free, Pro, and Books with Pro", () => {
    const keys = [
      [INVOICING_FREE, "invoicing_free"],
      [INVOICING_PRO, "invoicing_pro"],
      [BOOKS_INVOICING_PRO, "books_invoicing_pro"],
    ] as const;
    for (const [shown, key] of keys) {
      const item = BILLING_PACKAGES[key];
      expect(shown.name).toBe(item.name);
      expect([shown.monthly, shown.yearly]).toEqual([usd(item.monthly), usd(item.yearly)]);
    }
    expect(BILLING_PACKAGES.seller_plus.modules).toContain("invoicing_pro");
  });
});
