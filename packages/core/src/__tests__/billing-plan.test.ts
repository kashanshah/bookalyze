import { describe, expect, it } from "vitest";
import {
  ADD_ONS,
  BILLING_ITEM_KEYS,
  BILLING_PACKAGES,
  billingItem,
  catalogProblems,
  checkoutTerms,
  entitledModules,
  isBundle,
  normalizeParts,
  PLAN_PART_INFO,
  PLAN_PARTS,
  type PlanPart,
  parseBillingParam,
  parseLookupKey,
  parsePlanParam,
  partPrice,
  partsFromModules,
  planItems,
  planParam,
  planSummary,
  toggleNote,
  togglePart,
} from "../billing";
import { formatDecimal, parseDecimal } from "../money";

const billing = { now: new Date("2026-12-10T12:00:00Z"), billingStartsOn: "2026-10-01" };

/** What Stripe charges for the items: the sum of their prices. */
function stripeTotal(items: string[], interval: "month" | "year") {
  const sum = items.reduce(
    (s, key) =>
      s + parseDecimal(billingItem(key)?.[interval === "year" ? "yearly" : "monthly"] ?? "x", 2),
    0n,
  );
  return formatDecimal(sum, 2);
}

/** Every choice of parts the picker can make. */
const EVERY_CHOICE: PlanPart[][] = Array.from({ length: 2 ** PLAN_PARTS.length }, (_, mask) =>
  PLAN_PARTS.filter((_, i) => mask & (2 ** i)),
);

describe("the plan builder", () => {
  it("adds what a part needs, in the picker's order", () => {
    expect(normalizeParts(["stock"])).toEqual(["books", "marketplaces", "stock"]);
    expect(normalizeParts(["marketplaces"])).toEqual(["books", "marketplaces"]);
    expect(normalizeParts(["reviews"])).toEqual(["reviews"]);
    expect(normalizeParts([])).toEqual([]);
  });

  it("puts Invoicing Pro in the bundle", () => {
    expect(isBundle(["books", "marketplaces", "stock", "reviews"])).toBe(true);
    expect(normalizeParts(["stock", "reviews"])).toEqual([
      "books",
      "marketplaces",
      "stock",
      "reviews",
      "invoicing_pro",
    ]);
  });

  it("ticks what a part needs and says so", () => {
    expect(togglePart(["reviews"], "stock")).toEqual({
      parts: ["books", "marketplaces", "stock", "reviews", "invoicing_pro"],
      added: ["books", "marketplaces", "invoicing_pro"],
      removed: [],
    });
  });

  it("unticks what needs a part, and keeps the rest", () => {
    expect(togglePart(["books", "marketplaces", "stock", "invoicing_pro"], "marketplaces")).toEqual(
      { parts: ["books", "invoicing_pro"], added: [], removed: ["stock"] },
    );
    // Review requests works without Marketplaces, so it stays (on its own price).
    expect(togglePart(["books", "marketplaces", "reviews"], "books")).toEqual({
      parts: ["reviews"],
      added: [],
      removed: ["marketplaces"],
    });
  });

  it("keeps Invoicing Pro in the bundle, and takes it out with the bundle", () => {
    const bundle = normalizeParts(["stock", "reviews"]);
    expect(togglePart(bundle, "invoicing_pro").parts).toEqual(bundle);
    expect(togglePart(bundle, "stock")).toEqual({
      parts: ["books", "marketplaces", "reviews"],
      added: [],
      removed: ["invoicing_pro"],
    });
  });

  it("explains what a tick changed", () => {
    expect(toggleNote("stock", togglePart(["reviews"], "stock"))).toBe(
      "Also added Books Pro and Marketplaces, which Stock and cost of goods needs. Invoicing Pro is now included, at no extra cost.",
    );
    expect(toggleNote("marketplaces", togglePart(["marketplaces", "stock"], "marketplaces"))).toBe(
      "Also removed Stock and cost of goods, which needs Marketplaces.",
    );
    const bundle = normalizeParts(["stock", "reviews"]);
    expect(toggleNote("stock", togglePart(bundle, "stock"))).toBe(
      "Invoicing Pro came with the bundle. Tick it again to keep it.",
    );
    expect(toggleNote("books", togglePart([], "books"))).toBeNull();
  });

  it("uses the prices already in Stripe", () => {
    expect(planItems([])).toEqual(["invoicing_free"]);
    expect(planItems(["books"])).toEqual(["books"]);
    expect(planItems(["marketplaces"])).toEqual(["seller"]);
    expect(planItems(["marketplaces", "stock"])).toEqual(["seller", "stock"]);
    expect(planItems(["marketplaces", "reviews"])).toEqual(["seller", "reviews"]);
    expect(planItems(["stock", "reviews"])).toEqual(["seller_plus"]);
    expect(planItems(["books", "invoicing_pro"])).toEqual(["books", "invoicing_pro_add_on"]);
    expect(planItems(["reviews"])).toEqual(["reviews_only"]);
    expect(planItems(["invoicing_pro"])).toEqual(["invoicing_pro"]);
    expect(planItems(["books", "reviews"])).toEqual(["books", "reviews_only"]);
  });

  it("keeps today's prices for the old bundles", () => {
    const month = (parts: PlanPart[]) => planSummary(parts, "month").total;
    expect(month([])).toBe("0.00");
    expect(month(["books"])).toBe("9.00");
    expect(month(["marketplaces"])).toBe("19.00");
    expect(month(["marketplaces", "reviews"])).toBe("24.00");
    expect(month(["marketplaces", "stock"])).toBe("27.00");
    expect(month(["stock", "reviews"])).toBe("29.00");
    expect(month(["reviews"])).toBe("9.00");
    expect(month(["invoicing_pro"])).toBe("9.00");
    expect(month(["books", "invoicing_pro"])).toBe("15.00");
  });

  it("shows the bundle's saving against each part's own price", () => {
    const s = planSummary(["stock", "reviews"], "month");
    expect(s.lines.map((l) => [l.part, l.amount])).toEqual([
      ["books", "9.00"],
      ["marketplaces", "10.00"],
      ["stock", "8.00"],
      ["reviews", "5.00"],
      ["invoicing_pro", "6.00"],
    ]);
    expect(s.listTotal).toBe("38.00");
    expect(s.saving).toBe("9.00");
    expect(s.total).toBe("29.00");
    expect(planSummary(["stock", "reviews"], "year").total).toBe("290.00");
  });

  it("prices a part by what's ticked with it", () => {
    expect(partPrice("reviews", [], "month")).toBe("9.00");
    expect(partPrice("reviews", ["marketplaces"], "month")).toBe("5.00");
    expect(partPrice("invoicing_pro", [], "month")).toBe("9.00");
    expect(partPrice("invoicing_pro", ["books"], "year")).toBe("60.00");
  });

  it("charges in Stripe exactly what the picker shows, for every choice", () => {
    for (const parts of EVERY_CHOICE) {
      for (const interval of ["month", "year"] as const) {
        expect(stripeTotal(planItems(parts), interval), parts.join(",")).toBe(
          planSummary(parts, interval).total,
        );
      }
    }
  });

  it("opens every module the picker promises, for every choice", () => {
    for (const parts of EVERY_CHOICE) {
      const got = entitledModules({ status: "active", items: planItems(parts) }, billing).modules;
      const promised = normalizeParts(parts).flatMap((p) => PLAN_PART_INFO[p].modules);
      expect(got, parts.join(",")).toEqual(expect.arrayContaining([...promised, "invoicing"]));
      expect(partsFromModules(got), parts.join(",")).toEqual(normalizeParts(parts));
    }
  });

  it("only ever asks Stripe for items in the catalogue, for every choice", () => {
    for (const parts of EVERY_CHOICE) {
      for (const key of planItems(parts)) {
        expect(BILLING_ITEM_KEYS, parts.join(",")).toContain(key);
        expect(billingItem(key), key).not.toBeNull();
      }
    }
  });

  it("asks no card only for free invoicing", () => {
    expect(checkoutTerms(planItems([]), null, 0).paymentMethodCollection).toBe("if_required");
    expect(checkoutTerms(planItems(["reviews"]), null, 0).paymentMethodCollection).toBe("always");
  });

  it("reads the old bundles back as parts", () => {
    expect(partsFromModules(BILLING_PACKAGES.seller_stock.modules)).toEqual([
      "books",
      "marketplaces",
      "stock",
    ]);
    expect(partsFromModules(BILLING_PACKAGES.reviews_only.modules)).toEqual(["reviews"]);
  });

  it("has a Stripe lookup key for the new add-on", () => {
    expect(ADD_ONS.invoicing_pro_add_on.monthly).toBe("6.00");
    expect(parseLookupKey("invoicing_pro_add_on_year")).toEqual({
      key: "invoicing_pro_add_on",
      interval: "year",
    });
    expect(parseLookupKey("invoicing_pro_month")).toEqual({
      key: "invoicing_pro",
      interval: "month",
    });
    expect(catalogProblems()).toEqual([]);
  });
});

describe("plans in links", () => {
  it("reads ?plan= and adds what's needed", () => {
    expect(parsePlanParam("reviews")).toEqual(["reviews"]);
    expect(parsePlanParam("stock")).toEqual(["books", "marketplaces", "stock"]);
    expect(parsePlanParam("Marketplaces, invoicing-pro")).toEqual([
      "books",
      "marketplaces",
      "invoicing_pro",
    ]);
    expect(parsePlanParam("invoicing")).toEqual([]);
    expect(parsePlanParam(["books", "reviews"])).toEqual(["books", "reviews"]);
  });

  it("ignores what it doesn't know", () => {
    expect(parsePlanParam(undefined)).toBeNull();
    expect(parsePlanParam("")).toBeNull();
    expect(parsePlanParam("gold")).toBeNull();
    expect(parsePlanParam("gold,books")).toEqual(["books"]);
  });

  it("writes parts back as a link value that reads the same", () => {
    for (const parts of EVERY_CHOICE) {
      expect(parsePlanParam(planParam(parts))).toEqual(normalizeParts(parts));
    }
    expect(planParam([])).toBe("invoicing");
    expect(planParam(["books", "invoicing_pro"])).toBe("books,invoicing-pro");
  });

  it("reads ?billing=", () => {
    expect(parseBillingParam("year")).toBe("year");
    expect(parseBillingParam("monthly")).toBe("month");
    expect(parseBillingParam("weekly")).toBeNull();
  });
});
