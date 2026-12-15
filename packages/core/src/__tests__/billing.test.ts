import { describe, expect, it } from "vitest";
import {
  ADD_ONS,
  BILLING_PACKAGES,
  CONNECTION_AREA,
  catalogProblems,
  checkoutTerms,
  duplicatePaidSubscription,
  effectiveEnabledModules,
  entitledModules,
  firstChargeOn,
  isFreePlan,
  isPlanOnlyModule,
  mayChange,
  memberLimit,
  PACKAGE_KEYS,
  parseLookupKey,
  partsFromModules,
  priceLookupKey,
  readOnlyModules,
  signupTrialDays,
  stripeKeysPair,
  supersededSubscription,
  TRIAL_DAYS,
  trialDaysLeft,
  trialEndsOn,
  usesUpTrial,
} from "../billing";
import { INVOICING_ONLY_MODULES, MODULE_KEYS } from "../modules/registry";

const now = new Date("2026-12-10T12:00:00Z");
// Billing started long enough ago that the 30-day trial is over.
const billing = { now, billingStartsOn: "2026-10-01" };

describe("billing catalogue", () => {
  it("has the prices from the plan, yearly as ten months", () => {
    expect(BILLING_PACKAGES.books.monthly).toBe("9.00");
    expect(BILLING_PACKAGES.seller.monthly).toBe("19.00");
    expect(BILLING_PACKAGES.seller_plus.monthly).toBe("29.00");
    expect(BILLING_PACKAGES.reviews_only.monthly).toBe("9.00");
    // What Seller with the add-ons used to cost: Seller + Reviews $24, Seller + Stock $27.
    expect(BILLING_PACKAGES.seller_reviews.monthly).toBe("24.00");
    expect(BILLING_PACKAGES.seller_stock.monthly).toBe("27.00");
    for (const item of Object.values(BILLING_PACKAGES)) {
      expect(Number(item.yearly)).toBe(Number(item.monthly) * 10);
    }
  });

  it("gives a package with add-ons the add-ons' modules", () => {
    expect(Object.values(BILLING_PACKAGES).every((p) => p.kind === "package")).toBe(true);
    const plan = entitledModules({ status: "active", items: ["seller", "stock"] }, billing);
    expect(plan.modules).toEqual(expect.arrayContaining([...ADD_ONS.stock.modules]));
  });

  it("gives every module what it requires", () => {
    expect(catalogProblems()).toEqual([]);
  });

  it("names Stripe prices by lookup key", () => {
    expect(priceLookupKey("seller_plus", "year")).toBe("seller_plus_year");
    expect(parseLookupKey("seller_plus_year")).toEqual({ key: "seller_plus", interval: "year" });
    expect(parseLookupKey("seller_month")).toEqual({ key: "seller", interval: "month" });
    expect(parseLookupKey("seller_reviews_month")).toEqual({
      key: "seller_reviews",
      interval: "month",
    });
    expect(parseLookupKey("seller_stock_year")).toEqual({ key: "seller_stock", interval: "year" });
    expect(parseLookupKey("reviews_only_year")).toEqual({ key: "reviews_only", interval: "year" });
    expect(parseLookupKey("reviews_month")).toEqual({ key: "reviews", interval: "month" });
    expect(parseLookupKey("gold_month")).toBeNull();
  });

  it("ticks the plan's parts from what's switched on", () => {
    // The books are free: only Books Pro ticks Books Pro.
    expect(partsFromModules(["accounting", "banking"])).toEqual([]);
    expect(partsFromModules(["accounting", "banking", "books_pro"])).toEqual(["books"]);
    expect(partsFromModules(["accounting", "commerce"])).toEqual(["books", "marketplaces"]);
    expect(partsFromModules(["accounting", "commerce", "reviews"])).toEqual([
      "books",
      "marketplaces",
      "reviews",
    ]);
    expect(partsFromModules(["accounting", "commerce", "inventory"])).toEqual([
      "books",
      "marketplaces",
      "stock",
    ]);
  });
});

describe("entitlements", () => {
  it("leaves everything free before billing starts", () => {
    expect(entitledModules(null, { now, billingStartsOn: null }).mode).toBe("early_access");
    const early = entitledModules(null, { now, billingStartsOn: "2027-01-01" });
    expect(early.mode).toBe("early_access");
    expect(early.modules).toContain("inventory");
  });

  it("unlocks the subscription's modules once billing has started", () => {
    const seller = entitledModules({ status: "active", items: ["seller_stock"] }, billing);
    expect(seller.mode).toBe("subscribed");
    expect(seller.modules).toEqual([
      "accounting",
      "banking",
      "commerce",
      "inventory",
      "analytics",
      "entity",
      "invoicing",
      "books_pro",
    ]);
    expect(entitledModules(null, billing)).toMatchObject({ mode: "none", modules: [] });
  });

  it("keeps working for a week after a failed payment, then lapses", () => {
    const failed = new Date("2026-12-06T00:00:00Z");
    expect(
      entitledModules({ status: "past_due", items: ["books"], paymentFailedAt: failed }, billing)
        .mode,
    ).toBe("grace");
    const later = { now: new Date("2026-12-14T00:00:00Z"), billingStartsOn: "2026-10-01" };
    expect(
      entitledModules({ status: "past_due", items: ["books"], paymentFailedAt: failed }, later),
    ).toMatchObject({ mode: "lapsed", modules: [] });
    expect(entitledModules({ status: "canceled", items: ["books"] }, billing).mode).toBe("lapsed");
  });

  it("moving to a package without a module makes only that module read-only (the independence rule)", () => {
    const enabled = [
      "accounting",
      "banking",
      "commerce",
      "inventory",
      "reviews",
      "entity",
    ] as const;
    const before = entitledModules({ status: "active", items: ["seller_plus"] }, billing);
    expect(readOnlyModules(enabled, before)).toEqual([]);
    const after = entitledModules({ status: "active", items: ["seller_reviews"] }, billing);
    expect(readOnlyModules(enabled, after)).toEqual(["inventory"]);
    expect(after.modules).toEqual(expect.arrayContaining(["accounting", "commerce", "reviews"]));
  });
});

describe("review requests on their own", () => {
  const enabled = ["accounting", "banking", "commerce", "reviews", "entity"] as const;
  const only = entitledModules({ status: "active", items: ["reviews_only"] }, billing);

  it("unlocks Review requests, and Commerce only in part", () => {
    expect(only).toMatchObject({
      mode: "subscribed",
      modules: ["accounting", "banking", "reviews", "invoicing"],
      partly: ["commerce"],
    });
    // The books are free on every plan now; the company's documents and calendar aren't.
    expect(readOnlyModules(enabled, only)).toEqual(["commerce", "entity"]);
  });

  it("lets the company connect marketplaces and bring in orders, and nothing else in Commerce", () => {
    const ctx = { entitlement: only, readOnly: readOnlyModules(enabled, only) };
    expect(mayChange(ctx, "reviews")).toBe(true);
    expect(mayChange(ctx, "commerce", CONNECTION_AREA)).toBe(true);
    expect(mayChange(ctx, "commerce")).toBe(false);
    expect(mayChange(ctx, "entity", CONNECTION_AREA)).toBe(false);
  });

  it("uses nothing in part on a plan that has Commerce in full", () => {
    const seller = entitledModules({ status: "active", items: ["seller_reviews"] }, billing);
    expect(seller.partly).toEqual([]);
    expect(entitledModules(null, { now, billingStartsOn: null }).partly).toEqual([]);
    const lapsed = entitledModules({ status: "canceled", items: ["reviews_only"] }, billing);
    expect(lapsed).toMatchObject({ mode: "lapsed", modules: [], partly: [] });
  });

  it("keeps Review requests working when a company moves down from Seller", () => {
    const before = entitledModules({ status: "active", items: ["seller_reviews"] }, billing);
    expect(readOnlyModules(enabled, before)).toEqual([]);
    expect(only.modules).toContain("reviews");
    expect(BILLING_PACKAGES.reviews_only.yearly).toBe("90.00");
  });
});

describe("the free trial", () => {
  it("lasts 30 days from billing starting, or from the company's creation if later", () => {
    expect(TRIAL_DAYS).toBe(30);
    expect(trialEndsOn("2026-12-01", "2026-06-01")).toBe("2026-12-30");
    expect(trialEndsOn("2026-12-01", "2027-02-10")).toBe("2027-03-11");
  });

  it("unlocks every module with no plan, and with a smaller one", () => {
    const during = { now: new Date("2026-12-30T23:00:00Z"), billingStartsOn: "2026-12-01" };
    const none = entitledModules(null, during);
    expect(none.mode).toBe("trial");
    expect(none.modules).toContain("inventory");
    expect(none.trialEndsOn).toBe("2026-12-30");
    expect(entitledModules({ status: "active", items: ["books"] }, during).modules).toContain(
      "reviews",
    );
  });

  it("ends the day after its last day, then the plan decides", () => {
    const after = { now: new Date("2026-12-31T00:00:00Z"), billingStartsOn: "2026-12-01" };
    expect(entitledModules(null, after)).toMatchObject({ mode: "none", modules: [] });
    expect(entitledModules({ status: "active", items: ["books"] }, after).mode).toBe("subscribed");
  });

  it("starts on sign-up for a company created after billing began", () => {
    const opts = {
      now: new Date("2027-02-20T12:00:00Z"),
      billingStartsOn: "2026-12-01",
      companyCreatedOn: "2027-02-10",
    };
    expect(entitledModules(null, opts)).toMatchObject({ mode: "trial", trialEndsOn: "2027-03-11" });
  });

  it("isn't counted during early access", () => {
    const early = entitledModules(null, { now, billingStartsOn: "2027-01-01" });
    expect(early).toMatchObject({ mode: "early_access", trialEndsOn: null });
  });
});

describe("the first charge", () => {
  it("waits for the trial's end, in early access and during the trial", () => {
    expect(
      firstChargeOn(
        { mode: "early_access", billingStartsOn: "2027-01-01", trialEndsOn: null },
        "2026-06-01",
      ),
    ).toBe("2027-01-31");
    expect(
      firstChargeOn(
        { mode: "trial", billingStartsOn: "2026-12-01", trialEndsOn: "2026-12-30" },
        "2026-06-01",
      ),
    ).toBe("2026-12-31");
    expect(
      firstChargeOn(
        { mode: "early_access", billingStartsOn: null, trialEndsOn: null },
        "2026-06-01",
      ),
    ).toBeNull();
    expect(
      firstChargeOn(
        { mode: "none", billingStartsOn: "2026-10-01", trialEndsOn: "2026-10-30" },
        "2026-06-01",
      ),
    ).toBeNull();
  });
});

describe("days left in the trial", () => {
  it("counts today and stops at zero", () => {
    const at = new Date("2026-12-28T18:00:00Z");
    expect(trialDaysLeft("2026-12-30", at)).toBe(3);
    expect(trialDaysLeft("2026-12-28", at)).toBe(1);
    expect(trialDaysLeft("2026-12-27", at)).toBe(0);
    expect(trialDaysLeft(null, at)).toBe(0);
  });
});

describe("a card at sign-up", () => {
  const card = { now, billingStartsOn: null, cardRequired: true };

  it("doesn't open the company until a plan is chosen in Checkout, even in early access", () => {
    expect(entitledModules(null, card)).toMatchObject({ mode: "needs_card", modules: [] });
    expect(entitledModules({ status: "incomplete", items: ["books"] }, card).mode).toBe(
      "needs_card",
    );
  });

  it("opens everything while Stripe's trial runs, whatever the plan", () => {
    const trial = entitledModules(
      {
        status: "trialing",
        items: ["books"],
        currentPeriodEnd: new Date("2027-01-09T12:00:00Z"),
      },
      card,
    );
    expect(trial).toMatchObject({ mode: "trial", trialEndsOn: "2027-01-08" });
    expect(trial.modules).toContain("inventory");
    expect(firstChargeOn(trial, "2026-12-10")).toBe("2027-01-09");
    expect(trialDaysLeft(trial.trialEndsOn, now)).toBe(30);
  });

  it("then gives the plan, or nothing once cancelled", () => {
    const paid = entitledModules({ status: "active", items: ["books"] }, card);
    expect(paid).toMatchObject({ mode: "subscribed", trialEndsOn: null, billingStartsOn: null });
    expect(paid.modules).toEqual(["accounting", "banking", "entity", "invoicing", "books_pro"]);
    expect(entitledModules({ status: "canceled", items: ["books"] }, card)).toMatchObject({
      mode: "lapsed",
      modules: [],
    });
    const reviews = entitledModules({ status: "active", items: ["reviews_only"] }, card);
    expect(reviews.partly).toEqual(["commerce"]);
  });

  it("leaves companies from before the card as they were", () => {
    expect(entitledModules(null, { now, billingStartsOn: null }).mode).toBe("early_access");
  });
});

describe("days free for a plan chosen at sign-up", () => {
  const first = { cardRequired: true, trialDays: 30 };
  it("gives the first company its 30 days once, and none to later companies", () => {
    expect(signupTrialDays(first, null)).toBe(30);
    expect(signupTrialDays(first, { status: "incomplete_expired", items: [] })).toBe(30);
    expect(signupTrialDays(first, { status: "canceled", items: [] })).toBe(0);
    expect(signupTrialDays({ cardRequired: true, trialDays: 0 }, null)).toBe(0);
    expect(signupTrialDays({ cardRequired: false, trialDays: 0 }, null)).toBe(0);
    expect(signupTrialDays(null, null)).toBe(0);
  });

  it("gives no second trial once a paid plan was recorded, even back through free invoicing", () => {
    const used = { ...first, trialUsedAt: new Date("2026-10-01T00:00:00Z") };
    expect(signupTrialDays(used, null)).toBe(0);
    expect(signupTrialDays(used, { status: "active", items: ["invoicing_free"] })).toBe(0);
    expect(signupTrialDays(used, { status: "canceled", items: [] })).toBe(0);
    expect(signupTrialDays({ ...first, trialUsedAt: null }, null)).toBe(30);
  });

  it("uses the trial up with any live paid plan, never with free invoicing", () => {
    expect(usesUpTrial({ status: "trialing", items: ["books"] })).toBe(true);
    expect(usesUpTrial({ status: "active", items: ["invoicing_pro"] })).toBe(true);
    expect(usesUpTrial({ status: "active", items: ["invoicing_free"] })).toBe(false);
    expect(usesUpTrial({ status: "incomplete", items: ["books"] })).toBe(false);
    expect(usesUpTrial({ status: "canceled", items: ["books"] })).toBe(false);
  });

  it("keeps the 30 days for a company moving up from free invoicing", () => {
    expect(signupTrialDays(first, { status: "active", items: ["invoicing_free"] })).toBe(30);
    expect(signupTrialDays(first, { status: "active", items: ["invoicing_pro"] })).toBe(0);
    expect(signupTrialDays(first, { status: "active", items: [] })).toBe(0);
  });
});

describe("free invoicing and Invoicing Pro on sale", () => {
  it("prices them as the plan says", () => {
    expect([
      BILLING_PACKAGES.invoicing_free.monthly,
      BILLING_PACKAGES.invoicing_free.yearly,
    ]).toEqual(["0.00", "0.00"]);
    expect([BILLING_PACKAGES.invoicing_pro.monthly, BILLING_PACKAGES.invoicing_pro.yearly]).toEqual(
      ["9.00", "90.00"],
    );
    expect([
      BILLING_PACKAGES.books_invoicing_pro.monthly,
      BILLING_PACKAGES.books_invoicing_pro.yearly,
    ]).toEqual(["15.00", "150.00"]);
  });

  it("reads back every package's lookup keys, retired ones included", () => {
    for (const key of PACKAGE_KEYS) {
      for (const interval of ["month", "year"] as const) {
        expect(parseLookupKey(priceLookupKey(key, interval))).toEqual({ key, interval });
      }
    }
  });

  it("asks no card and gives no trial for free invoicing", () => {
    const now = 1_800_000_000;
    const later = now + 30 * 86_400;
    expect(checkoutTerms("invoicing_free", later, now)).toEqual({
      paymentMethodCollection: "if_required",
      trialEnd: null,
    });
    expect(checkoutTerms("invoicing_pro", later, now)).toEqual({
      paymentMethodCollection: "always",
      trialEnd: later,
    });
    // Stripe wants at least two days of trial.
    expect(checkoutTerms("books", now + 86_400, now).trialEnd).toBeNull();
    expect(checkoutTerms("books", null, now).trialEnd).toBeNull();
  });

  it("knows a free plan from a paid one", () => {
    expect(isFreePlan(["invoicing_free"])).toBe(true);
    expect(isFreePlan(["invoicing_free", "invoicing_pro"])).toBe(false);
    expect(isFreePlan([])).toBe(false);
    expect(isFreePlan(["stock"])).toBe(false);
  });

  it("doesn't let the free subscription's end replace the paid plan that replaced it", () => {
    const paid = { id: "sub_paid", status: "trialing" };
    const freeEnded = { id: "sub_free", status: "canceled", items: ["invoicing_free"] };
    expect(supersededSubscription(paid, freeEnded)).toBe(true);
    expect(supersededSubscription(paid, { ...freeEnded, status: "active" })).toBe(true);
    // The same subscription, a new paid one, or nothing live yet: applied as usual.
    expect(supersededSubscription(paid, { ...freeEnded, id: "sub_paid" })).toBe(false);
    expect(
      supersededSubscription(
        { id: "sub_free", status: "active" },
        { id: "sub_paid", status: "trialing", items: ["invoicing_pro"] },
      ),
    ).toBe(false);
    expect(supersededSubscription({ id: "sub_old", status: "canceled" }, freeEnded)).toBe(false);
    expect(supersededSubscription(null, freeEnded)).toBe(false);
  });

  it("ticks nothing (free invoicing) for an invoicing-only sign-up", () => {
    expect(partsFromModules(INVOICING_ONLY_MODULES)).toEqual([]);
    expect(partsFromModules([])).toEqual([]);
  });

  it("gives a free-plan company invoicing and the books, without Books Pro", () => {
    const free = entitledModules({ status: "active", items: ["invoicing_free"] }, billing);
    expect(free).toMatchObject({
      mode: "subscribed",
      modules: ["accounting", "banking", "invoicing"],
      partly: [],
    });
    expect(readOnlyModules(INVOICING_ONLY_MODULES, free)).toEqual([]);
    // The company's documents and calendar are Books Pro.
    expect(readOnlyModules(["accounting", "banking", "entity", "invoicing"], free)).toEqual([
      "entity",
    ]);
    // A free plan chosen at sign-up has no trial: invoicing and the books, straight away.
    const atSignUp = entitledModules(
      { status: "active", items: ["invoicing_free"] },
      { now, billingStartsOn: null, cardRequired: true },
    );
    expect(atSignUp.modules).toEqual(["accounting", "banking", "invoicing"]);
    // Moving up to Invoicing Pro adds the Pro module; Books Pro + Invoicing Pro adds both.
    const pro = entitledModules({ status: "active", items: ["invoicing_pro"] }, billing);
    expect(pro.modules).toEqual(["accounting", "banking", "invoicing", "invoicing_pro"]);
    const books = entitledModules({ status: "active", items: ["books_invoicing_pro"] }, billing);
    expect(books.modules).toEqual(
      MODULE_KEYS.filter((m) =>
        ["accounting", "banking", "entity", "invoicing", "invoicing_pro", "books_pro"].includes(m),
      ),
    );
  });

  it("keeps the free plan to one person, and Books Pro on only with the books", () => {
    const free = entitledModules({ status: "active", items: ["invoicing_free"] }, billing);
    expect(memberLimit(free)).toBe(1);
    const paid = entitledModules({ status: "active", items: ["books"] }, billing);
    expect(memberLimit(paid)).toBeNull();
    // Books Pro can't be switched on by hand, and needs Accounting on.
    expect(effectiveEnabledModules(["accounting", "books_pro"], free)).toEqual(["accounting"]);
    expect(effectiveEnabledModules(["accounting"], paid)).toEqual(["accounting", "books_pro"]);
    expect(effectiveEnabledModules(["invoicing"], paid)).toEqual(["invoicing"]);
    expect(isPlanOnlyModule("books_pro")).toBe(true);
    expect(isPlanOnlyModule("accounting")).toBe(false);
  });
});

describe("stripeKeysPair", () => {
  it("pairs test with test and live with live", () => {
    expect(stripeKeysPair("sk_test_abc", "pk_test_xyz")).toBe(true);
    expect(stripeKeysPair("rk_live_abc", "pk_live_xyz")).toBe(true);
  });
  it("refuses a mismatch or anything that isn't a key", () => {
    expect(stripeKeysPair("sk_live_abc", "pk_test_xyz")).toBe(false);
    expect(stripeKeysPair("sk_test_abc", "pk_live_xyz")).toBe(false);
    expect(stripeKeysPair("sk_test_abc", "sk_test_abc")).toBe(false);
    expect(stripeKeysPair("", "")).toBe(false);
  });
});

describe("duplicate paid subscriptions", () => {
  const free = { id: "sub_free", status: "active", items: ["invoicing_free"] };
  const paidA = { id: "sub_a", status: "trialing", items: ["books"] };
  const paidB = { id: "sub_b", status: "trialing", items: ["invoicing_pro"] };

  it("flags a second live paid plan while one is recorded", () => {
    expect(duplicatePaidSubscription(paidA, paidB)).toBe(true);
    expect(duplicatePaidSubscription({ ...paidA, status: "active" }, paidB)).toBe(true);
  });

  it("lets the first upgrade from free, an update of the same plan, and a plan after a cancelled one through", () => {
    expect(duplicatePaidSubscription(free, paidA)).toBe(false);
    expect(duplicatePaidSubscription(null, paidA)).toBe(false);
    expect(duplicatePaidSubscription(paidA, { ...paidA, status: "active" })).toBe(false);
    expect(duplicatePaidSubscription({ ...paidA, status: "canceled" }, paidB)).toBe(false);
    expect(duplicatePaidSubscription(paidA, { ...paidB, status: "canceled" })).toBe(false);
  });
});

describe("Invoicing Pro is never switched on by hand", () => {
  it("counts only while the plan includes it and Invoicing is on", () => {
    const paidPro = { modules: ["invoicing", "invoicing_pro"] as const };
    const freeOnly = { modules: ["invoicing"] as const };
    // A stored invoicing_pro row on the free plan counts for nothing.
    expect(
      effectiveEnabledModules(["invoicing", "invoicing_pro"], { modules: [...freeOnly.modules] }),
    ).toEqual(["invoicing"]);
    expect(effectiveEnabledModules(["invoicing"], { modules: [...paidPro.modules] })).toEqual([
      "invoicing",
      "invoicing_pro",
    ]);
    // Pro needs Invoicing on.
    expect(effectiveEnabledModules(["accounting"], { modules: [...paidPro.modules] })).toEqual([
      "accounting",
    ]);
    // Early access and the trial include every module, so Pro is on then too.
    const everything = entitledModules(null, { now, billingStartsOn: null });
    expect(effectiveEnabledModules(["invoicing"], everything)).toContain("invoicing_pro");
    // After the trial, without a plan: off.
    const none = entitledModules(null, billing);
    expect(effectiveEnabledModules(["invoicing", "invoicing_pro"], none)).toEqual(["invoicing"]);
  });
});
