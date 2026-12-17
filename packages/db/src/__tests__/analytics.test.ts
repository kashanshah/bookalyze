import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  analyticsDigestOrgIds,
  digestOptOutUserIds,
  getAnalyticsDigest,
  getAnalyticsSettings,
  saveAnalyticsDigest,
  saveAnalyticsSettings,
  setDigestOptOut,
  skuProductLinks,
  stockLotsByProduct,
} from "../analytics";
import { createConnection } from "../banking";
import { createDb, type Transaction, withOrg } from "../client";
import { addOpeningStock } from "../cogs";
import { saveAmazonChannels } from "../commerce";
import { createProduct, linkSku } from "../inventory";
import { createDefaultChart } from "../ledger";
import * as schema from "../schema";

const ownerUrl =
  process.env.TEST_DATABASE_URL_MIGRATOR ??
  "postgres://bookalyze_owner:bookalyze_owner@localhost:5432/bookalyze_test";
const appUrl =
  process.env.TEST_DATABASE_URL ??
  "postgres://bookalyze_app:bookalyze_app@localhost:5432/bookalyze_test";
const owner = createDb(ownerUrl, { max: 1 });
const app = createDb(appUrl, { max: 2 });

let orgId: string;
let otherOrgId: string;
let channelId: string;
let mugId: string;
const scoped = <T>(fn: (tx: Transaction) => Promise<T>, org = orgId) =>
  withOrg(app.db, { orgId: org }, fn);

const thresholds = {
  minMarginPct: 15,
  minRoiPct: 40,
  maxDaysOfStock: 90,
  maxStockAgeDays: 120,
  minUnits: 10,
};

beforeAll(async () => {
  await owner.db
    .insert(schema.currencies)
    .values({ code: "CAD", name: "Canadian Dollar", minorUnits: 2 })
    .onConflictDoNothing();
  const orgs = await owner.db
    .insert(schema.organization)
    .values([
      { name: "Analytics Org", slug: "analytics-org", createdAt: new Date() },
      { name: "Other Analytics Org", slug: "other-analytics-org", createdAt: new Date() },
    ])
    .returning({ id: schema.organization.id });
  orgId = orgs[0]?.id ?? "";
  otherOrgId = orgs[1]?.id ?? "";
  await scoped(async (tx) => {
    await createDefaultChart(tx, { orgId, baseCurrency: "CAD" });
    const connection = await createConnection(tx, {
      orgId,
      userId: null,
      provider: "amazon_sp",
      name: "Amazon",
      settings: { region: "na" },
    });
    await saveAmazonChannels(tx, {
      orgId,
      connectionId: connection.id,
      marketplaces: [
        {
          marketplaceId: "A2EUQ1WTGCTBG2",
          name: "Amazon.ca",
          country: "CA",
          currency: "CAD",
          participating: true,
          hasSuspendedListings: false,
          storeName: null,
        },
      ],
    });
    channelId = (await tx.select().from(schema.salesChannels))[0]?.id ?? "";
    mugId = (await createProduct(tx, { orgId, userId: null, name: "Mug", sku: null, notes: null }))
      .id;
    await linkSku(tx, {
      orgId,
      userId: null,
      productId: mugId,
      channelId,
      sku: "MUG-2PK",
      units: 2,
    });
    for (const [quantity, date] of [
      [8, "2026-03-31"],
      [12, "2026-09-30"],
    ] as const) {
      await addOpeningStock(tx, {
        orgId,
        userId: null,
        productId: mugId,
        quantity,
        unitCost: "2.00",
        date,
        notes: null,
        baseCurrency: "CAD",
      });
    }
  });
});

afterAll(async () => {
  await owner.pool.end();
  await app.pool.end();
});

describe("analytics settings", () => {
  it("uses the defaults until saved, then the company's own, for that company only", async () => {
    expect(await scoped((tx) => getAnalyticsSettings(tx))).toMatchObject({
      minMarginPct: 10,
      saved: false,
    });
    await scoped((tx) => saveAnalyticsSettings(tx, { orgId, userId: null, ...thresholds }));
    await scoped((tx) =>
      saveAnalyticsSettings(tx, { orgId, userId: null, ...thresholds, minUnits: 20 }),
    );
    expect(await scoped((tx) => getAnalyticsSettings(tx))).toEqual({
      ...thresholds,
      minUnits: 20,
      saved: true,
    });
    expect((await scoped((tx) => getAnalyticsSettings(tx), otherOrgId)).saved).toBe(false);
  });

  it("refuses thresholds out of range", async () => {
    await expect(
      scoped((tx) =>
        saveAnalyticsSettings(tx, { orgId, userId: null, ...thresholds, maxDaysOfStock: 0 }),
      ),
    ).rejects.toThrow();
  });
});

describe("analytics data", () => {
  it("lists each SKU's products and each product's lots oldest first", async () => {
    expect(await scoped((tx) => skuProductLinks(tx))).toEqual([
      { channelId, sku: "MUG-2PK", productId: mugId, units: 2 },
    ]);
    const lots = await scoped((tx) => stockLotsByProduct(tx));
    expect(lots.get(mugId)).toEqual([
      { receivedOn: "2026-03-31", remaining: 8 },
      { receivedOn: "2026-09-30", remaining: 12 },
    ]);
    expect((await scoped((tx) => stockLotsByProduct(tx), otherOrgId)).size).toBe(0);
  });
});

describe("weekly analytics email", () => {
  it("remembers the week and each row's suggestion, per company", async () => {
    expect(await scoped((tx) => getAnalyticsDigest(tx))).toBeNull();
    await scoped((tx) =>
      saveAnalyticsDigest(tx, {
        orgId,
        weekOf: "2026-12-07",
        verdicts: { a: "watch" },
        sent: true,
      }),
    );
    await scoped((tx) =>
      saveAnalyticsDigest(tx, {
        orgId,
        weekOf: "2026-12-14",
        verdicts: { a: "discontinue", b: "continue" },
        sent: false,
      }),
    );
    expect(await scoped((tx) => getAnalyticsDigest(tx))).toEqual({
      lastWeekOf: "2026-12-14",
      verdicts: { a: "discontinue", b: "continue" },
    });
    const [row] = await owner.db.select().from(schema.analyticsDigests);
    // Saving a week with nothing sent keeps when the last email went out.
    expect(row?.sentAt).not.toBeNull();
    expect(await scoped((tx) => getAnalyticsDigest(tx), otherOrgId)).toBeNull();
  });

  it("lets each person switch it off and on", async () => {
    const [person] = await owner.db
      .insert(schema.user)
      .values({
        id: crypto.randomUUID(),
        name: "Digest Reader",
        email: `digest-${Date.now()}@example.test`,
        emailVerified: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning({ id: schema.user.id });
    const userId = person?.id ?? "";
    await scoped((tx) => setDigestOptOut(tx, { orgId, userId, optedOut: true }));
    await scoped((tx) => setDigestOptOut(tx, { orgId, userId, optedOut: true }));
    expect(await scoped((tx) => digestOptOutUserIds(tx))).toEqual(new Set([userId]));
    expect((await scoped((tx) => digestOptOutUserIds(tx), otherOrgId)).size).toBe(0);
    await scoped((tx) => setDigestOptOut(tx, { orgId, userId, optedOut: false }));
    expect((await scoped((tx) => digestOptOutUserIds(tx))).size).toBe(0);
  });

  it("finds the companies with Analytics switched on, from the runtime role", async () => {
    await owner.db.insert(schema.organizationModules).values([
      { organizationId: orgId, moduleKey: "analytics", enabled: true },
      { organizationId: otherOrgId, moduleKey: "analytics", enabled: false },
    ]);
    const ids = await analyticsDigestOrgIds(app.db);
    expect(ids).toContain(orgId);
    expect(ids).not.toContain(otherOrgId);
  });
});
