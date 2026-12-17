import { describe, expect, it } from "vitest";
import {
  assessSku,
  compareAssessments,
  oldestInStock,
  type SkuFlagInput,
  DEFAULT_ANALYTICS_THRESHOLDS as T,
} from "../analytics/sku-flags";

const healthy: SkuFlagInput = {
  units: 50,
  sales: "1000.00",
  profitBeforeAds: "400.00",
  profitAfterAds: "300.00",
  productCost: "250.00",
  inStock: 60,
  velocity: 1,
  oldestStockOn: "2026-11-01",
  today: "2026-12-17",
};

describe("assessSku", () => {
  it("continues a profitable product selling at a healthy pace", () => {
    const a = assessSku(healthy, T);
    expect(a.flags).toEqual([]);
    expect(a.verdict).toBe("continue");
    expect(a.margin).toBeCloseTo(0.3);
    expect(a.roi).toBeCloseTo(1.2);
    expect(a.daysOfStock).toBe(60);
    expect(a.stockAgeDays).toBe(46);
  });

  it("discontinues one that loses money before ads", () => {
    const a = assessSku({ ...healthy, profitBeforeAds: "-10.00", profitAfterAds: "-60.00" }, T);
    expect(a.flags).toEqual(["losing"]);
    expect(a.verdict).toBe("discontinue");
  });

  it("watches one that only loses because of ads, unless its stock is stuck too", () => {
    const ads = { ...healthy, profitAfterAds: "-20.00" };
    expect(assessSku(ads, T)).toMatchObject({ flags: ["ads_losing"], verdict: "watch" });
    const stuck = assessSku({ ...ads, inStock: 500 }, T);
    expect(stuck.flags).toEqual(["ads_losing", "slow_mover"]);
    expect(stuck.verdict).toBe("discontinue");
  });

  it("flags a low margin and a low return on cost", () => {
    const a = assessSku({ ...healthy, profitAfterAds: "50.00" }, T);
    expect(a.flags).toEqual(["low_margin", "low_roi"]);
    expect(a.verdict).toBe("watch");
  });

  it("follows the company's thresholds", () => {
    const strict = { ...T, minMarginPct: 35, maxDaysOfStock: 30, maxStockAgeDays: 30 };
    expect(assessSku(healthy, strict).flags).toEqual(["low_margin", "slow_mover", "aged_stock"]);
  });

  it("doesn't judge profit on too few units or a missing cost", () => {
    const few = assessSku(
      { ...healthy, units: 3, profitBeforeAds: "-5.00", profitAfterAds: "-5.00" },
      T,
    );
    expect(few).toMatchObject({ flags: [], verdict: "too_early" });
    const noCost = assessSku(
      { ...healthy, profitBeforeAds: null, profitAfterAds: null, productCost: null },
      T,
    );
    expect(noCost).toMatchObject({ flags: [], verdict: "too_early", margin: null, roi: null });
  });

  it("discontinues old stock that isn't selling, and watches new stock that isn't yet", () => {
    const idle = {
      ...healthy,
      units: 0,
      sales: "0",
      profitBeforeAds: "0",
      profitAfterAds: "0",
      velocity: 0,
    };
    const old = assessSku({ ...idle, oldestStockOn: "2026-05-01" }, T);
    expect(old.flags).toEqual(["not_selling", "aged_stock"]);
    expect(old.verdict).toBe("discontinue");
    expect(assessSku(idle, T)).toMatchObject({ flags: ["not_selling"], verdict: "watch" });
  });

  it("has no stock signs for a product with no stock", () => {
    const a = assessSku({ ...healthy, inStock: 0, oldestStockOn: null }, T);
    expect(a).toMatchObject({ daysOfStock: null, stockAgeDays: null, verdict: "continue" });
    expect(assessSku({ ...healthy, inStock: null }, T).daysOfStock).toBeNull();
  });
});

describe("compareAssessments", () => {
  it("puts Discontinue first, then Watch with the most reasons", () => {
    const rows = [
      assessSku(healthy, T),
      assessSku({ ...healthy, profitAfterAds: "-20.00" }, T),
      assessSku({ ...healthy, profitAfterAds: "50.00" }, T),
      assessSku({ ...healthy, profitBeforeAds: "-1.00", profitAfterAds: "-1.00" }, T),
    ].sort(compareAssessments);
    expect(rows.map((r) => r.verdict)).toEqual(["discontinue", "watch", "watch", "continue"]);
    expect(rows[1]?.flags).toEqual(["low_margin", "low_roi"]);
  });
});

describe("oldestInStock", () => {
  const lots = [
    { receivedOn: "2026-03-01", remaining: 10 },
    { receivedOn: "2026-01-01", remaining: 5 },
    { receivedOn: "2026-06-01", remaining: 20 },
    { receivedOn: "2025-12-01", remaining: 0 },
  ];
  it("is the oldest lot with units left", () => {
    expect(oldestInStock(lots, 35)).toBe("2026-01-01");
  });
  it("skips units shipped but not yet costed, oldest first", () => {
    expect(oldestInStock(lots, 30)).toBe("2026-03-01");
    expect(oldestInStock(lots, 20)).toBe("2026-06-01");
    expect(oldestInStock(lots, 0)).toBeNull();
  });
});
