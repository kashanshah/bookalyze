import { noonMarketplace } from "@bookalyze/core";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createConnection, setConnectionSecret } from "../banking";
import {
  amazonAccountBlockers,
  amazonAccountContents,
  ChannelRemovalError,
  channelRemovalBlockers,
  describeBlockers,
  removeAmazonAccount,
  removeChannel,
} from "../channel-removal";
import { createDb, type Transaction, withOrg } from "../client";
import { addNoonChannel, saveAmazonChannels } from "../commerce";
import { createProduct, linkSku } from "../inventory";
import { createDefaultChart, postJournalEntry, reverseJournalEntry } from "../ledger";
import {
  completeReconciliation,
  entryReconciledThrough,
  setLinesCleared,
  startReconciliation,
} from "../reconciliation";
import * as schema from "../schema";
import {
  getSettlement,
  matchSettlementDeposit,
  postSettlement,
  saveSettlement,
  saveSettlementSetup,
  unmatchSettlementDeposit,
  unpostSettlement,
} from "../settlements";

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
let noonId: string;
let amazonId: string;
const scoped = <T>(fn: (tx: Transaction) => Promise<T>, org = orgId) =>
  withOrg(app.db, { orgId: org }, fn);

const uae = noonMarketplace("noon-ae");
const ksa = noonMarketplace("noon-sa");

beforeAll(async () => {
  await owner.db
    .insert(schema.currencies)
    .values([
      { code: "AED", name: "UAE Dirham", minorUnits: 2 },
      { code: "SAR", name: "Saudi Riyal", minorUnits: 2 },
    ])
    .onConflictDoNothing();
  const orgs = await owner.db
    .insert(schema.organization)
    .values([
      { name: "Channel Removal Org", slug: "channel-removal-org", createdAt: new Date() },
      { name: "Other Removal Org", slug: "other-removal-org", createdAt: new Date() },
    ])
    .returning({ id: schema.organization.id });
  orgId = orgs[0]?.id ?? "";
  otherOrgId = orgs[1]?.id ?? "";
  if (!uae || !ksa) throw new Error("Noon marketplaces missing");
  await scoped(async (tx) => {
    await createDefaultChart(tx, { orgId, baseCurrency: "AED" });
    noonId = (await addNoonChannel(tx, { orgId, marketplace: uae, fulfilment: "marketplace" }))
      .channel.id;
    const [amazon] = await tx
      .insert(schema.salesChannels)
      .values({
        organizationId: orgId,
        kind: "amazon",
        name: "Amazon.ae",
        marketplaceId: "A2VIGQ35RCS4UG",
        currency: "AED",
        isActive: false,
      })
      .returning();
    amazonId = amazon?.id ?? "";
    // What was brought in for the Noon country: an order with its item, and a SKU link.
    const [order] = await tx
      .insert(schema.orders)
      .values({
        organizationId: orgId,
        channelId: noonId,
        externalId: "NAE-1",
        purchasedAt: new Date("2026-03-10T10:00:00Z"),
        lastUpdatedAt: new Date("2026-03-10T10:00:00Z"),
        status: "Shipped",
        fulfillment: "amazon",
        currency: "AED",
      })
      .returning();
    await tx.insert(schema.orderItems).values({
      organizationId: orgId,
      orderId: order?.id ?? "",
      externalId: "NAE-1-1",
      sku: "MUG-4",
      quantityOrdered: 1,
      quantityShipped: 1,
    });
    const mug = await createProduct(tx, {
      orgId,
      userId: null,
      name: "Mug",
      sku: null,
      notes: null,
    });
    await linkSku(tx, {
      orgId,
      userId: null,
      productId: mug.id,
      channelId: noonId,
      sku: "MUG-4",
      units: 1,
    });
  });
});

afterAll(async () => {
  await owner.pool.end();
  await app.pool.end();
});

/** A balanced entry, standing in for a posted Noon month. */
const monthEntry = (date: string) =>
  scoped(async (tx) => {
    const accounts = await tx.select().from(schema.accounts);
    const bank = accounts.find((a) => a.subtype === "cash_bank");
    const sales = accounts.find((a) => a.type === "income");
    return postJournalEntry(tx, {
      orgId,
      date,
      memo: "Noon UAE · March 2026",
      source: "noon",
      entry: {
        currency: "AED",
        fxRate: "1",
        total: "50.00",
        lines: [
          {
            index: 0,
            accountId: bank?.id ?? "",
            description: null,
            currency: "AED",
            amount: "50.00",
            baseAmount: "50.00",
          },
          {
            index: 1,
            accountId: sales?.id ?? "",
            description: null,
            currency: "AED",
            amount: "-50.00",
            baseAmount: "-50.00",
          },
        ],
      },
    });
  });

describe("removing a channel", () => {
  it("waits while a month of it is in the books, and goes once it's taken out", async () => {
    const entry = await monthEntry("2026-03-31");
    await scoped((tx) =>
      tx.insert(schema.noonPeriods).values({
        organizationId: orgId,
        channelId: noonId,
        month: "2026-03",
        currency: "AED",
        earned: "50.0000",
        rows: 1,
        journalEntryId: entry.id,
      }),
    );
    const blockers = await scoped((tx) => channelRemovalBlockers(tx, noonId));
    expect(blockers).toEqual([{ kind: "noon_months", count: 1 }]);
    expect(describeBlockers(blockers)).toBe("1 posted Noon month");
    await expect(scoped((tx) => removeChannel(tx, noonId))).rejects.toThrow(
      /still has 1 posted Noon month in your books/,
    );

    // Taken out of the books (reversed): nothing holds it any more.
    await scoped((tx) => reverseJournalEntry(tx, { orgId, entryId: entry.id, date: "2026-03-31" }));
    expect(await scoped((tx) => channelRemovalBlockers(tx, noonId))).toEqual([]);
    expect(await scoped((tx) => removeChannel(tx, noonId))).toMatchObject({ name: "Noon UAE" });

    // Its orders, items, SKU links and months went with it; the journal keeps both entries.
    await scoped(async (tx) => {
      expect(
        await tx.select().from(schema.salesChannels).where(eq(schema.salesChannels.id, noonId)),
      ).toEqual([]);
      expect(await tx.select().from(schema.orders)).toEqual([]);
      expect(await tx.select().from(schema.orderItems)).toEqual([]);
      expect(await tx.select().from(schema.productSkus)).toEqual([]);
      expect(await tx.select().from(schema.noonPeriods)).toEqual([]);
      expect(await tx.select().from(schema.journalEntries)).toHaveLength(2);
    });
  });

  it("refuses one Amazon marketplace on its own and a channel with settlements", async () => {
    await expect(scoped((tx) => removeChannel(tx, amazonId))).rejects.toThrow(
      /remove the account, or switch this one off/,
    );
    if (!ksa) throw new Error("Noon KSA missing");
    const ksaId = await scoped(async (tx) => {
      const id = (await addNoonChannel(tx, { orgId, marketplace: ksa, fulfilment: "marketplace" }))
        .channel.id;
      await tx.insert(schema.settlements).values({
        organizationId: orgId,
        channelId: id,
        externalId: "S-1",
        source: "upload",
        startAt: new Date("2026-03-01T00:00:00Z"),
        endAt: new Date("2026-03-15T00:00:00Z"),
        total: "10.0000",
        currency: "SAR",
        balanced: true,
      });
      return id;
    });
    await expect(scoped((tx) => removeChannel(tx, ksaId))).rejects.toThrow(/1 Amazon settlement/);
  });

  it("only removes the company's own channels", async () => {
    await expect(scoped((tx) => removeChannel(tx, amazonId), otherOrgId)).rejects.toThrow(
      /no longer exists/,
    );
  });
});

describe("removing an Amazon account", () => {
  let companyId: string;
  let neighbourId: string;
  let connectionId: string;
  let caId: string;
  const acc = { bank: "", sales: "", fees: "", clearing: "" };
  const inCompany = <T>(fn: (tx: Transaction) => Promise<T>) => scoped(fn, companyId);

  const connect = async (tx: Transaction, org: string) => {
    const { id } = await createConnection(tx, {
      orgId: org,
      userId: null,
      provider: "amazon_sp",
      name: "Amazon Seller Central · North America",
      settings: { region: "na" },
    });
    await setConnectionSecret(tx, id, "sealed");
    await saveAmazonChannels(tx, {
      orgId: org,
      connectionId: id,
      marketplaces: [
        ["A2EUQ1WTGCTBG2", "Amazon.ca", "CA", "CAD"],
        ["ATVPDKIKX0DER", "Amazon.com", "US", "USD"],
      ].map(([marketplaceId = "", name = "", country = "", currency = ""]) => ({
        marketplaceId,
        name,
        country,
        currency,
        participating: true,
        hasSuspendedListings: false,
        storeName: null,
      })),
    });
    const channels = await tx.select().from(schema.salesChannels);
    const ca = channels.find((c) => c.name === "Amazon.ca")?.id ?? "";
    const [order] = await tx
      .insert(schema.orders)
      .values({
        organizationId: org,
        channelId: ca,
        externalId: "701-1",
        purchasedAt: new Date("2026-09-02T10:00:00Z"),
        lastUpdatedAt: new Date("2026-09-02T10:00:00Z"),
        status: "Shipped",
        fulfillment: "amazon",
        currency: "CAD",
      })
      .returning();
    await tx
      .insert(schema.reviewRequests)
      .values({ organizationId: org, orderId: order?.id ?? "", status: "sent", source: "auto" });
    await tx.insert(schema.listingWatches).values({
      organizationId: org,
      channelId: ca,
      asin: "B000000001",
      checks: ["price"],
      cadence: "daily",
    });
    return { id, ca };
  };

  const settle = (tx: Transaction, org: string, conn: string, channelId: string, id: string) =>
    saveSettlement(tx, {
      orgId: org,
      connectionId: conn,
      channelId,
      reportId: `report-${id}`,
      source: "amazon",
      settlement: {
        settlementId: id,
        startAt: "2026-09-01T07:00:00.000Z",
        endAt: "2026-09-15T07:00:00.000Z",
        depositDate: "2026-09-17",
        total: "47.0500",
        currency: "CAD",
        marketplace: "Amazon.ca",
        orderCount: 1,
        balanced: true,
        lines: [
          {
            transactionType: "Order",
            amountType: "ItemPrice",
            amountDescription: "Principal",
            amount: "47.0500",
            count: 1,
          },
        ],
      },
    });

  const post = (settlementId: string) =>
    inCompany((tx) =>
      postSettlement(tx, {
        orgId: companyId,
        userId: null,
        settlementId,
        baseCurrency: "CAD",
        date: "2026-09-15",
        memo: "Amazon.ca settlement",
      }),
    );

  const bankDeposit = (date: string) =>
    inCompany((tx) =>
      postJournalEntry(tx, {
        orgId: companyId,
        date,
        memo: "AMAZON.CA DEPOSIT",
        entry: {
          currency: "CAD",
          fxRate: "1",
          total: "47.05",
          lines: [
            { accountId: acc.bank, amount: "47.05" },
            { accountId: acc.sales, amount: "-47.05" },
          ].map((l, index) => ({
            index,
            ...l,
            description: null,
            currency: "CAD",
            baseAmount: l.amount,
          })),
        },
      }),
    );

  const match = (settlementId: string, entryId: string) =>
    inCompany((tx) =>
      matchSettlementDeposit(tx, {
        orgId: companyId,
        userId: null,
        settlementId,
        entryId,
        baseCurrency: "CAD",
      }),
    );

  /** Finishes a bank statement with this entry's bank line ticked. */
  const reconcile = (entryId: string, statementDate: string, statementBalance: string) =>
    inCompany(async (tx) => {
      const line = (
        await tx
          .select()
          .from(schema.journalLines)
          .where(eq(schema.journalLines.journalEntryId, entryId))
      ).find((l) => l.accountId === acc.bank);
      const rec = await startReconciliation(tx, {
        orgId: companyId,
        accountId: acc.bank,
        statementDate,
        statementBalance,
      });
      await setLinesCleared(tx, {
        orgId: companyId,
        reconciliationId: rec.id,
        lineIds: [line?.id ?? ""],
        cleared: true,
      });
      await completeReconciliation(tx, { id: rec.id });
    });

  const entry = (id: string) =>
    inCompany(async (tx) => ({
      row: (
        await tx.select().from(schema.journalEntries).where(eq(schema.journalEntries.id, id))
      )[0],
      lines: await tx
        .select()
        .from(schema.journalLines)
        .where(eq(schema.journalLines.journalEntryId, id))
        .orderBy(schema.journalLines.lineNo),
    }));

  beforeAll(async () => {
    await owner.db
      .insert(schema.currencies)
      .values([
        { code: "CAD", name: "Canadian Dollar", minorUnits: 2 },
        { code: "USD", name: "US Dollar", minorUnits: 2 },
      ])
      .onConflictDoNothing();
    const orgs = await owner.db
      .insert(schema.organization)
      .values([
        { name: "Wrong Company", slug: "amazon-removal-org", createdAt: new Date() },
        { name: "Right Company", slug: "amazon-removal-other", createdAt: new Date() },
      ])
      .returning({ id: schema.organization.id });
    companyId = orgs[0]?.id ?? "";
    neighbourId = orgs[1]?.id ?? "";
    await inCompany(async (tx) => {
      await createDefaultChart(tx, { orgId: companyId, baseCurrency: "CAD" });
      const added = await tx
        .insert(schema.accounts)
        .values([
          {
            organizationId: companyId,
            code: "1010",
            name: "Chequing",
            type: "asset",
            subtype: "cash_bank",
            currency: "CAD",
          },
          {
            organizationId: companyId,
            code: "1150",
            name: "Amazon Clearing",
            type: "asset",
            subtype: "money_in_transit",
            currency: "CAD",
          },
        ])
        .returning();
      const accounts = await tx.select().from(schema.accounts);
      acc.bank = added.find((a) => a.code === "1010")?.id ?? "";
      acc.clearing = added.find((a) => a.code === "1150")?.id ?? "";
      acc.sales = accounts.find((a) => a.code === "4000")?.id ?? "";
      acc.fees = accounts.find((a) => a.type === "expense" && a.systemKey === null)?.id ?? "";
      await saveSettlementSetup(tx, {
        orgId: companyId,
        userId: null,
        accounts: { sales: acc.sales, fees: acc.fees, clearing: acc.clearing },
        postFrom: "2026-09-01",
      });
      const connected = await connect(tx, companyId);
      connectionId = connected.id;
      caId = connected.ca;
    });
    // The company the account belongs to has the same account, with the same order in it.
    await scoped(async (tx) => {
      const { id, ca } = await connect(tx, neighbourId);
      await settle(tx, neighbourId, id, ca, "S-100");
    }, neighbourId);
  });

  it("takes a settlement out leaving its reconciled deposit exactly as it is", async () => {
    const { id } = await inCompany((tx) => settle(tx, companyId, connectionId, caId, "S-100"));
    const posted = await post(id);
    const matched = await match(id, (await bankDeposit("2026-09-18")).id);

    // Matched but not reconciled: asking to keep the deposit doesn't skip unmatching it.
    await expect(
      inCompany((tx) =>
        unpostSettlement(tx, {
          orgId: companyId,
          userId: null,
          settlementId: id,
          keepDeposit: true,
        }),
      ),
    ).rejects.toThrow(/Unmatch its bank deposit first/);

    await reconcile(matched.id, "2026-09-30", "47.05");
    expect(await inCompany((tx) => amazonAccountBlockers(tx, connectionId))).toEqual({
      settlements: 1,
      reconciled: 1,
      cogsMonths: 0,
    });
    expect((await inCompany((tx) => getSettlement(tx, id)))?.depositReconciled).toBe("2026-09-30");
    // Without choosing to leave the deposit, it's still refused.
    await expect(
      inCompany((tx) => unpostSettlement(tx, { orgId: companyId, userId: null, settlementId: id })),
    ).rejects.toThrow(/Unmatch its bank deposit first/);

    const before = await entry(matched.id);
    expect(
      await inCompany((tx) =>
        unpostSettlement(tx, {
          orgId: companyId,
          userId: null,
          settlementId: id,
          keepDeposit: true,
        }),
      ),
    ).toEqual({ depositKept: matched.id });
    expect(await entry(matched.id)).toEqual(before);
    expect(before.row?.reversedByEntryId).toBeNull();
    expect(await inCompany((tx) => entryReconciledThrough(tx, matched.id))).toBe("2026-09-30");
    expect((await entry(posted.id)).row?.reversedByEntryId).not.toBeNull();
    expect(await inCompany((tx) => getSettlement(tx, id))).toMatchObject({
      entryId: null,
      deposit: null,
      depositEntryId: null,
    });
  });

  it("unmatches a deposit that was reconciled before it was matched", async () => {
    const { id } = await inCompany((tx) => settle(tx, companyId, connectionId, caId, "S-101"));
    await post(id);
    const deposit = await bankDeposit("2026-09-20");
    // It came in late, so it's ticked on the next statement (after the first deposit's 47.05).
    await reconcile(deposit.id, "2026-10-31", "94.10");
    const before = await entry(deposit.id);
    const moved = await match(id, deposit.id);
    expect(moved.id).not.toBe(deposit.id);
    // The deposit shown is the bank's own entry, so it can be unmatched from its page.
    expect(await inCompany((tx) => getSettlement(tx, id))).toMatchObject({
      deposit: { entryId: deposit.id, accountName: "Chequing" },
      depositReconciled: null,
    });
    await inCompany((tx) =>
      unmatchSettlementDeposit(tx, { orgId: companyId, userId: null, settlementId: id }),
    );
    expect((await entry(moved.id)).row?.reversedByEntryId).not.toBeNull();
    expect(await entry(deposit.id)).toEqual(before);
  });

  it("waits while a settlement or a cost month is in the books", async () => {
    // S-101 is still posted.
    await expect(inCompany((tx) => removeAmazonAccount(tx, connectionId))).rejects.toThrow(
      /still has 1 Amazon settlement in your books\. Take it out first/,
    );
    const s101 = await inCompany(
      async (tx) =>
        (
          await tx
            .select()
            .from(schema.settlements)
            .where(eq(schema.settlements.externalId, "S-101"))
        )[0]?.id ?? "",
    );
    await inCompany((tx) =>
      unpostSettlement(tx, { orgId: companyId, userId: null, settlementId: s101 }),
    );
    await inCompany((tx) =>
      tx.insert(schema.cogsPeriods).values({
        organizationId: companyId,
        channelId: caId,
        month: "2026-09",
        units: 1,
        cost: "5.0000",
        currency: "CAD",
      }),
    );
    await expect(inCompany((tx) => removeAmazonAccount(tx, connectionId))).rejects.toThrow(
      ChannelRemovalError,
    );
    await inCompany((tx) => tx.delete(schema.cogsPeriods));
    expect(await inCompany((tx) => amazonAccountBlockers(tx, connectionId))).toEqual({
      settlements: 0,
      reconciled: 0,
      cogsMonths: 0,
    });
  });

  it("can't reach another company's account", async () => {
    await expect(
      scoped((tx) => removeAmazonAccount(tx, connectionId), neighbourId),
    ).rejects.toThrow(/no longer exists/);
    expect(
      await scoped((tx) => amazonAccountContents(tx, connectionId), neighbourId),
    ).toMatchObject({ orders: 0, settlements: 0 });
  });

  it("goes with everything brought in for it, and leaves the books and other companies", async () => {
    const adsId = await inCompany(async (tx) => {
      const ads = await createConnection(tx, {
        orgId: companyId,
        userId: null,
        provider: "amazon_ads",
        name: "Amazon Ads",
        settings: { region: "na" },
      });
      await setConnectionSecret(tx, ads.id, "sealed");
      return ads.id;
    });
    const books = () =>
      inCompany(async (tx) => ({
        entries: await tx.select().from(schema.journalEntries).orderBy(schema.journalEntries.id),
        lines: await tx.select().from(schema.journalLines).orderBy(schema.journalLines.id),
        ticks: await tx.select().from(schema.reconciliationLines),
      }));
    const before = await books();
    const removed = await inCompany((tx) => removeAmazonAccount(tx, connectionId));
    expect(removed).toEqual({
      name: "Amazon Seller Central · North America",
      marketplaces: ["Amazon.ca", "Amazon.com"],
      deleted: {
        orders: 1,
        settlements: 2,
        reviewRequests: 1,
        listingWatches: 1,
        skuLinks: 0,
      },
    });
    expect(await books()).toEqual(before);
    await inCompany(async (tx) => {
      expect(await tx.select().from(schema.salesChannels)).toEqual([]);
      expect(await tx.select().from(schema.orders)).toEqual([]);
      expect(await tx.select().from(schema.reviewRequests)).toEqual([]);
      expect(await tx.select().from(schema.listingWatches)).toEqual([]);
      expect(await tx.select().from(schema.settlements)).toEqual([]);
      // Nothing is left to sync it back; the region's Ads login is disconnected too.
      const left = await tx.select().from(schema.connections);
      expect(left.map((c) => [c.id, c.status, c.secret])).toEqual([[adsId, "disconnected", null]]);
    });
    await scoped(async (tx) => {
      expect(await tx.select().from(schema.salesChannels)).toHaveLength(2);
      expect(await tx.select().from(schema.orders)).toHaveLength(1);
      expect(await tx.select().from(schema.reviewRequests)).toHaveLength(1);
      expect(await tx.select().from(schema.settlements)).toHaveLength(1);
      expect(await tx.select().from(schema.connections)).toHaveLength(1);
    }, neighbourId);
  });
});
