import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createConnection, setConnectionSecret } from "../banking";
import { createDb, type Transaction, withOrg } from "../client";
import {
  addWebsiteChannel,
  attachWebsiteChannel,
  disconnectWebsite,
  getChannelForSync,
  getWebsiteConnection,
  listEbayChannels,
  listOrderConnections,
  listWebsiteChannels,
  listWebsiteConnections,
  setChannelActive,
  setWebsitePlatform,
} from "../commerce";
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
const scoped = <T>(fn: (tx: Transaction) => Promise<T>, org = orgId) =>
  withOrg(app.db, { orgId: org }, fn);

beforeAll(async () => {
  const orgs = await owner.db
    .insert(schema.organization)
    .values([
      { name: "Website Org", slug: "website-org", createdAt: new Date() },
      { name: "Other Website Org", slug: "other-website-org", createdAt: new Date() },
    ])
    .returning({ id: schema.organization.id });
  orgId = orgs[0]?.id ?? "";
  otherOrgId = orgs[1]?.id ?? "";
});

afterAll(async () => {
  await owner.pool.end();
  await app.pool.end();
});

describe("Website channels", () => {
  it("adds a site as a channel the company ships itself, once per site", async () => {
    const first = await scoped((tx) =>
      addWebsiteChannel(tx, {
        orgId,
        host: "mapleshop.example",
        name: "Maple Shop",
        platform: "woocommerce",
        currency: "CAD",
        country: null,
      }),
    );
    expect(first.created).toBe(true);
    expect(first.channel).toMatchObject({
      kind: "website",
      name: "Maple Shop",
      marketplaceId: "mapleshop.example",
      websitePlatform: "woocommerce",
      country: null,
      currency: "CAD",
      fulfilment: "seller",
      connectionId: null,
      isActive: true,
      shipsFromStock: true,
    });

    // Switched off, then added again: the same channel comes back on with the new name and
    // platform, in the currency its history is in.
    await scoped((tx) => setChannelActive(tx, first.channel.id, false));
    const again = await scoped((tx) =>
      addWebsiteChannel(tx, {
        orgId,
        host: "mapleshop.example",
        name: "Maple Shop CA",
        platform: "shopify",
        currency: "USD",
        country: null,
      }),
    );
    expect(again.created).toBe(false);
    expect(again.channel.id).toBe(first.channel.id);
    expect(again.channel).toMatchObject({
      isActive: true,
      name: "Maple Shop CA",
      websitePlatform: "shopify",
      currency: "CAD",
    });

    // What runs it can change on its page.
    const moved = await scoped((tx) => setWebsitePlatform(tx, first.channel.id, "custom"));
    expect(moved?.websitePlatform).toBe("custom");

    // The database refuses the same site twice for the company.
    await expect(
      owner.db.insert(schema.salesChannels).values({
        organizationId: orgId,
        kind: "website",
        name: "Maple Shop again",
        marketplaceId: "mapleshop.example",
        websitePlatform: "custom",
        currency: "CAD",
      }),
    ).rejects.toThrow();
  });

  it("refuses a website with nothing running it or no address, and a platform on a marketplace", async () => {
    const base = { organizationId: orgId, name: "Half a site", currency: "CAD" };
    await expect(
      owner.db
        .insert(schema.salesChannels)
        .values({ ...base, kind: "website", marketplaceId: "half.example" }),
    ).rejects.toThrow();
    await expect(
      owner.db
        .insert(schema.salesChannels)
        .values({ ...base, kind: "website", websitePlatform: "shopify" }),
    ).rejects.toThrow();
    await expect(
      owner.db.insert(schema.salesChannels).values({
        ...base,
        kind: "ebay",
        marketplaceId: "EBAY_CA",
        websitePlatform: "shopify",
      }),
    ).rejects.toThrow();
    // Only a website channel takes a platform.
    const [ebay] = await owner.db
      .insert(schema.salesChannels)
      .values({ ...base, kind: "ebay", name: "eBay Canada", marketplaceId: "EBAY_CA" })
      .returning({ id: schema.salesChannels.id });
    expect(await scoped((tx) => setWebsitePlatform(tx, ebay?.id ?? "", "shopify"))).toBeNull();
  });

  it("lists only the company's own websites, apart from its other platforms", async () => {
    await scoped((tx) =>
      addWebsiteChannel(tx, {
        orgId,
        host: "atelier.example",
        name: "Atelier",
        platform: "custom",
        currency: "EUR",
        country: null,
      }),
    );
    // Another company can have the same site (an agency's client, moved between companies).
    await scoped(
      (tx) =>
        addWebsiteChannel(tx, {
          orgId: otherOrgId,
          host: "mapleshop.example",
          name: "Their Maple Shop",
          platform: "shopify",
          currency: "USD",
          country: null,
        }),
      otherOrgId,
    );
    expect((await scoped((tx) => listWebsiteChannels(tx))).map((c) => c.name)).toEqual([
      "Atelier",
      "Maple Shop CA",
    ]);
    expect((await scoped((tx) => listEbayChannels(tx))).map((c) => c.name)).toEqual([
      "eBay Canada",
    ]);
    expect((await scoped((tx) => listWebsiteChannels(tx), otherOrgId)).map((c) => c.name)).toEqual([
      "Their Maple Shop",
    ]);
  });

  it("connects a site to what runs it, keeps what runs it while connected, and disconnects", async () => {
    const { channel } = await scoped((tx) =>
      addWebsiteChannel(tx, {
        orgId,
        host: "connected.example",
        name: "Connected Shop",
        platform: "woocommerce",
        currency: "CAD",
        country: null,
      }),
    );
    expect(await scoped((tx) => getWebsiteConnection(tx, channel.id))).toBeNull();
    const connection = await scoped(async (tx) => {
      const made = await createConnection(tx, {
        orgId,
        provider: "woocommerce",
        name: "Connected Shop",
        settings: { channelId: channel.id, baseUrl: "https://connected.example" },
      });
      await setConnectionSecret(tx, made.id, "sealed");
      await attachWebsiteChannel(tx, made.id, channel.id);
      return made;
    });
    const live = await scoped((tx) => getWebsiteConnection(tx, channel.id));
    expect(live).toMatchObject({ id: connection.id, provider: "woocommerce", hasSecret: true });
    expect(live).not.toHaveProperty("secret");
    expect((await scoped((tx) => listWebsiteConnections(tx))).get(channel.id)?.id).toBe(
      connection.id,
    );
    // Its orders come in with every other channel's.
    const order = await scoped((tx) => listOrderConnections(tx));
    expect(order.channels.map((c) => c.id)).toContain(channel.id);
    expect((await scoped((tx) => getChannelForSync(tx, channel.id)))?.connection.provider).toBe(
      "woocommerce",
    );
    // A connected site is read through what runs it: that can't change underneath it.
    expect(await scoped((tx) => setWebsitePlatform(tx, channel.id, "shopify"))).toBeNull();

    await scoped((tx) => disconnectWebsite(tx, connection.id));
    const gone = await scoped((tx) => getWebsiteConnection(tx, channel.id));
    expect(gone).toMatchObject({ status: "disconnected", hasSecret: false });
    expect(
      (await scoped((tx) => listOrderConnections(tx))).channels.map((c) => c.id),
    ).not.toContain(channel.id);
    expect(
      (await scoped((tx) => setWebsitePlatform(tx, channel.id, "shopify")))?.websitePlatform,
    ).toBe("shopify");
    // Another company never sees it.
    expect(await scoped((tx) => getWebsiteConnection(tx, channel.id), otherOrgId)).toBeNull();
  });
});
