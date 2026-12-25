import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withOrg } from "../client";
import {
  platformCompanies,
  platformCompanyUsage,
  platformFunnel,
  platformInvoicing,
  platformSignupSources,
  recordSignupSource,
  recordUsage,
} from "../growth";
import * as schema from "../schema";

const ownerUrl =
  process.env.TEST_DATABASE_URL_MIGRATOR ??
  "postgres://bookalyze_owner:bookalyze_owner@localhost:5432/bookalyze_test";
const appUrl =
  process.env.TEST_DATABASE_URL ??
  "postgres://bookalyze_app:bookalyze_app@localhost:5432/bookalyze_test";
const owner = createDb(ownerUrl, { max: 1 });
const app = createDb(appUrl, { max: 2 });

// A month of its own, so other tests' users (signed up today) don't count.
const period = {
  from: new Date("2001-03-01T00:00:00Z"),
  to: new Date("2001-04-01T00:00:00Z"),
  exclude: ["Admin@Growth.test"],
};
const at = new Date("2001-03-10T12:00:00Z");
const ids: Record<string, string> = {};

async function person(key: string, verified: boolean, createdAt = at) {
  const [row] = await owner.db
    .insert(schema.user)
    .values({ name: key, email: `${key}@growth.test`, emailVerified: verified, createdAt })
    .returning({ id: schema.user.id });
  ids[key] = row?.id ?? "";
  return ids[key];
}

async function company(
  userId: string,
  key: string,
  status?: string,
  ending = false,
  items: string[] = [],
) {
  const [org] = await owner.db
    .insert(schema.organization)
    .values({ name: key, slug: `growth-${key}`, createdAt: at })
    .returning({ id: schema.organization.id });
  const orgId = org?.id ?? "";
  await owner.db
    .insert(schema.member)
    .values({ organizationId: orgId, userId, role: "owner", createdAt: at });
  if (status) {
    await owner.db.insert(schema.subscriptions).values({
      organizationId: orgId,
      stripeSubscriptionId: `sub_growth_${key}`,
      status,
      interval: "month",
      cancelAtPeriodEnd: ending,
      stripeUpdatedAt: at,
    });
    for (const itemKey of items) {
      await owner.db.insert(schema.subscriptionItems).values({
        organizationId: orgId,
        itemKey,
        stripeItemId: `si_growth_${key}_${itemKey}`,
        stripePriceId: `price_growth_${itemKey}`,
      });
    }
  }
  ids[`org:${key}`] = orgId;
  return orgId;
}

// Issued documents must carry a number (check documents_numbered_when_issued).
let documentNumber = 0;

async function issued(
  orgId: string,
  issuedAt: Date,
  extra: Partial<typeof schema.documents.$inferInsert> = {},
) {
  documentNumber += 1;
  await owner.db.insert(schema.documents).values({
    organizationId: orgId,
    kind: "invoice",
    status: "sent",
    number: documentNumber,
    numberText: `INV-${String(documentNumber).padStart(4, "0")}`,
    currency: "USD",
    issueDate: issuedAt.toISOString().slice(0, 10),
    issuedAt,
    ...extra,
  });
}

beforeAll(async () => {
  await person("unverified", false);
  await person("verified", true);
  await company(await person("nocard", true), "nocard");
  await company(await person("abandoned", true), "abandoned", "incomplete");
  await company(await person("trial", true), "trial", "trialing");
  await company(await person("trialcancel", true), "trialcancel", "trialing", true);
  await company(await person("paying", true), "paying", "active");
  await company(await person("failed", true), "failed", "past_due");
  await company(await person("gone", true), "gone", "canceled");
  // Free Invoicing: a $0 subscription, no card. It isn't "Gave a card" or "Paying".
  const free = await company(await person("free", true), "free", "active", false, [
    "invoicing_free",
  ]);
  const pro = await company(await person("pro", true), "pro", "trialing", false, ["invoicing_pro"]);
  await issued(free, at, { sentAt: at });
  await issued(free, new Date("2001-03-12T00:00:00Z"), { source: "api", paidAt: at });
  await issued(free, at, { kind: "quote", status: "accepted" });
  await issued(pro, new Date("2001-02-20T00:00:00Z")); // issued its first one the month before
  await issued(pro, at);
  // Amazon order invoices are made automatically: not counted.
  await issued(pro, at, { source: "marketplace_order" });
  // Not counted: a platform admin, and someone from another month.
  await company(await person("admin", true), "admin", "active");
  await person("later", true, new Date("2001-04-02T00:00:00Z"));
});

afterAll(async () => {
  await owner.pool.end();
  await app.pool.end();
});

describe("sign-up analytics", () => {
  it("counts how far each person got with their first company", async () => {
    expect(await platformFunnel(app.db, period)).toEqual({
      signedUp: 11,
      verified: 10,
      withCompany: 9,
      cardGiven: 6,
      trialing: 2,
      paying: 1,
      paymentFailed: 1,
      cancelled: 2,
    });
  });

  it("lets the app add a source but never read one back", async () => {
    await recordSignupSource(app.db, {
      userId: ids.paying ?? "",
      source: "google",
      medium: "cpc",
      campaign: "spring",
      referrer: null,
      landing: "/pricing",
    });
    await recordSignupSource(app.db, {
      userId: ids.trial ?? "",
      source: null,
      medium: null,
      campaign: null,
      referrer: "reddit.com",
      landing: "/",
    });
    // A second source for the same person changes nothing.
    await recordSignupSource(app.db, {
      userId: ids.paying ?? "",
      source: "bing",
      medium: null,
      campaign: null,
      referrer: null,
      landing: "/",
    });
    expect(await app.db.select().from(schema.signupSources)).toEqual([]);
    const kept = await owner.db.select().from(schema.signupSources);
    expect(kept.find((r) => r.userId === ids.paying)?.source).toBe("google");
  });

  it("groups the funnel by where people came from", async () => {
    const rows = await platformSignupSources(app.db, period);
    expect(rows).toEqual([
      { source: "Direct", signedUp: 9, withCompany: 7, cardGiven: 4, paying: 0 },
      { source: "google", signedUp: 1, withCompany: 1, cardGiven: 1, paying: 1 },
      { source: "reddit.com", signedUp: 1, withCompany: 1, cardGiven: 1, paying: 0 },
    ]);
  });

  it("counts invoicing use, leaving out Amazon order invoices and platform admins", async () => {
    const admin = ids["org:admin"] ?? "";
    await issued(admin, at);
    expect(await platformInvoicing(app.db, period)).toEqual({
      freePlan: 1,
      proPlan: 1,
      firstIssued: 1,
      issuing: 2,
      issued: 4,
      invoices: 3,
      byAgent: 1,
      sent: 1,
      paid: 1,
      payNow: 0,
    });
  });
});

describe("company usage", () => {
  it("counts a company's screen visits, changes and records for platform admins", async () => {
    const orgId = ids["org:free"] ?? "";
    const userId = ids.free ?? "";
    await withOrg(app.db, { orgId, userId }, async (tx) => {
      await recordUsage(tx, userId, "invoicing");
      await recordUsage(tx, userId, "invoicing");
      await recordUsage(tx, userId, "accounting/reports");
      await recordUsage(tx, userId, "Not an area/../x"); // ignored
    });
    // The app reads visits only inside its own company.
    expect(await app.db.select().from(schema.usageDays)).toHaveLength(0);
    await owner.db.insert(schema.auditLogs).values([
      {
        organizationId: orgId,
        actorUserId: userId,
        action: "invoicing.document_sent",
        entityType: "document",
      },
      {
        organizationId: orgId,
        actorUserId: userId,
        action: "transaction.created",
        entityType: "journal_entry",
        apiKeyId: "00000000-0000-4000-8000-000000000001",
      },
      {
        // A daily job: no person, no API key. Not activity, so not an active day either.
        organizationId: orgId,
        actorUserId: null,
        action: "noon.synced",
        entityType: "connection",
        createdAt: new Date(Date.now() - 3 * 86_400_000),
      },
    ]);

    const since = new Date(Date.now() - 30 * 86_400_000);
    const { rows, total } = await platformCompanies(app.db, {
      since,
      exclude: [],
      search: "growth-free",
      limit: 10,
      offset: 0,
    });
    expect(total).toBe(1);
    expect(rows[0]).toMatchObject({
      organizationId: orgId,
      ownerEmail: "free@growth.test",
      members: 1,
      planStatus: "active",
      planItems: "invoicing_free",
      activeDays: 1,
      changes: 2,
      apiChanges: 1,
      autoChanges: 1,
      visits: 3,
      areas: ["invoicing", "accounting"],
      invoices: 2,
      otherDocuments: 1,
      bankConnections: 0,
    });

    const usage = await platformCompanyUsage(app.db, orgId, since);
    expect(usage.areas.map((a) => [a.area, a.visits])).toEqual([
      ["invoicing", 2],
      ["accounting/reports", 1],
    ]);
    expect(usage.changes.map((c) => [c.kind, c.count])).toEqual([["invoicing", 1]]);
    expect(usage.apiChanges.map((c) => [c.kind, c.count])).toEqual([["transaction", 1]]);
    expect(usage.autoChanges.map((c) => [c.kind, c.count])).toEqual([["noon", 1]]);
    expect(usage.days.map((d) => d.count)).toEqual([5]);
    expect(usage.people).toMatchObject([{ detail: "free@growth.test · owner", count: 5 }]);
  });

  it("leaves out companies owned by a platform admin", async () => {
    const { total } = await platformCompanies(app.db, {
      since: new Date(Date.now() - 30 * 86_400_000),
      exclude: ["Admin@Growth.test"],
      search: "growth-admin",
      limit: 10,
      offset: 0,
    });
    expect(total).toBe(0);
  });
});
