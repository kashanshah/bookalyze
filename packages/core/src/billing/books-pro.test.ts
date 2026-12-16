import { describe, expect, it } from "vitest";
import {
  BOOKS_PRO_FEATURES,
  booksProUpgradePath,
  marketplacesUpgradePath,
  UPGRADE_MOMENTS,
  upgradeSource,
} from "./books-pro";

describe("Books Pro upgrade links", () => {
  it("ticks Books Pro, and names the prompt when given", () => {
    expect(booksProUpgradePath("acme")).toBe("/o/acme/settings/billing?upgrade=books_pro");
    expect(booksProUpgradePath("acme", BOOKS_PRO_FEATURES.rules)).toBe(
      "/o/acme/settings/billing?upgrade=books_pro&from=books.rules",
    );
  });

  it("sends the marketplace payout prompt to Marketplaces", () => {
    expect(marketplacesUpgradePath("acme", UPGRADE_MOMENTS.marketplacePayout)).toBe(
      "/o/acme/settings/billing?upgrade=marketplaces&from=marketplaces.payout",
    );
  });

  it("reads back only known prompts as the source", () => {
    for (const feature of [
      ...Object.values(BOOKS_PRO_FEATURES),
      ...Object.values(UPGRADE_MOMENTS),
    ]) {
      expect(upgradeSource(feature)).toBe(feature);
    }
    expect(upgradeSource("books.anything")).toBeNull();
    expect(upgradeSource("<script>")).toBeNull();
    expect(upgradeSource(undefined)).toBeNull();
    expect(upgradeSource(["books.rules"])).toBeNull();
  });
});
