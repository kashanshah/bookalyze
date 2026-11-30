import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Transaction, withOrg } from "../client";
import {
  createDocument,
  type DocumentWrite,
  invoicingDueOrgs,
  markDocumentIssued,
} from "../invoicing";
import {
  customerPortalByToken,
  getInvoicingCustomer,
  listCustomerDocuments,
  saveInvoicingCustomer,
  setPortalToken,
} from "../invoicing-pro";
import { chaseCandidates } from "../invoicing-sending";
import * as schema from "../schema";

// Not run on the owner's machine (no local Postgres); CI runs it against its own database.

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
let customerId: string;
let otherCustomerId: string;
const scoped = <T>(fn: (tx: Transaction) => Promise<T>, org = orgId) =>
  withOrg(app.db, { orgId: org }, fn);

const TOKEN = "portalTestToken_000000000000000000000001";
const OTHER_TOKEN = "portalTestToken_000000000000000000000002";

const draft = (over: Partial<DocumentWrite> = {}): DocumentWrite => ({
  kind: "invoice",
  contactId: customerId,
  currency: "CAD",
  issueDate: "2026-11-01",
  dueDate: "2027-06-01",
  terms: "custom",
  subtotal: "1000.0000",
  taxTotal: "0.0000",
  total: "1000.0000",
  lines: [
    {
      type: "service",
      description: "Kitchen fit-out",
      quantity: "1",
      unitPrice: "1000",
      amount: "1000.0000",
      net: "1000.0000",
    },
  ],
  ...over,
});

beforeAll(async () => {
  await owner.db
    .insert(schema.currencies)
    .values({ code: "CAD", name: "Canadian Dollar", minorUnits: 2 })
    .onConflictDoNothing();
  const orgs = await owner.db
    .insert(schema.organization)
    .values([
      { name: "Portal Org", slug: "portal-org", createdAt: new Date() },
      { name: "Other Portal Org", slug: "other-portal-org", createdAt: new Date() },
    ])
    .returning({ id: schema.organization.id });
  orgId = orgs[0]?.id ?? "";
  otherOrgId = orgs[1]?.id ?? "";
  const [customer] = await scoped((tx) =>
    tx
      .insert(schema.contacts)
      .values({ organizationId: orgId, type: "customer", name: "Harbour Coffee" })
      .returning({ id: schema.contacts.id }),
  );
  customerId = customer?.id ?? "";
  const [other] = await scoped(
    (tx) =>
      tx
        .insert(schema.contacts)
        .values({ organizationId: otherOrgId, type: "customer", name: "Elsewhere Ltd" })
        .returning({ id: schema.contacts.id }),
    otherOrgId,
  );
  otherCustomerId = other?.id ?? "";
});

afterAll(async () => {
  await owner.pool.end();
  await app.pool.end();
});

describe("per-customer settings", () => {
  it("saves a customer's template, labels and custom fields, and changes them", async () => {
    await scoped((tx) =>
      saveInvoicingCustomer(tx, {
        orgId,
        userId: null,
        contactId: customerId,
        patch: { builtinTemplate: "modern", labels: { "Bill to": "Facturer à" } },
      }),
    );
    const saved = await scoped((tx) =>
      saveInvoicingCustomer(tx, {
        orgId,
        userId: null,
        contactId: customerId,
        patch: { customFields: { account_number: "ACC-1" } },
      }),
    );
    expect(saved.builtinTemplate).toBe("modern");
    expect(saved.labels).toEqual({ "Bill to": "Facturer à" });
    expect(saved.customFields).toEqual({ account_number: "ACC-1" });
  });

  it("refuses another company's customer", async () => {
    await expect(
      scoped((tx) =>
        saveInvoicingCustomer(tx, {
          orgId,
          userId: null,
          contactId: otherCustomerId,
          patch: { labels: {} },
        }),
      ),
    ).rejects.toThrow();
  });

  it("isn't visible to another company", async () => {
    expect(await scoped((tx) => getInvoicingCustomer(tx, customerId), otherOrgId)).toBeNull();
  });
});

describe("the customer portal's path", () => {
  it("finds a customer by its portal token, and stops when the link is removed", async () => {
    expect(await customerPortalByToken(app.db, TOKEN)).toBeNull();
    await scoped((tx) =>
      setPortalToken(tx, { orgId, userId: null, contactId: customerId, token: TOKEN }),
    );
    expect(await customerPortalByToken(app.db, TOKEN)).toEqual({ orgId, contactId: customerId });
    await scoped((tx) =>
      setPortalToken(tx, { orgId, userId: null, contactId: customerId, token: null }),
    );
    expect(await customerPortalByToken(app.db, TOKEN)).toBeNull();
  });

  it("ignores malformed tokens and refuses to store one", async () => {
    expect(await customerPortalByToken(app.db, "short")).toBeNull();
    expect(await customerPortalByToken(app.db, "")).toBeNull();
    await expect(
      owner.db.execute(
        `update invoicing_customers set portal_token = 'bad token' where contact_id = '${customerId}'`,
      ),
    ).rejects.toMatchObject({ cause: { constraint: "invoicing_customers_portal_token_format" } });
  });

  it("can't read the portal row's table directly as the app outside a company", async () => {
    const rows = await app.db.select().from(schema.invoicingCustomers);
    expect(rows).toEqual([]);
  });

  it("lists only the customer's issued documents, inside its own company", async () => {
    await scoped((tx) =>
      setPortalToken(tx, { orgId, userId: null, contactId: customerId, token: OTHER_TOKEN }),
    );
    const issuedId = await scoped(async (tx) => {
      const row = await createDocument(tx, { orgId, userId: null, document: draft() });
      await markDocumentIssued(tx, {
        id: row.id,
        userId: null,
        number: 9001,
        numberText: "P-9001",
        data: {},
        fxRate: null,
        shareToken: "portalTestShare_00000000000000000000001",
      });
      return row.id;
    });
    await scoped((tx) => createDocument(tx, { orgId, userId: null, document: draft() }));
    const found = await customerPortalByToken(app.db, OTHER_TOKEN);
    expect(found?.contactId).toBe(customerId);
    const docs = await scoped((tx) => listCustomerDocuments(tx, customerId));
    expect(docs.map((d) => d.id)).toEqual([issuedId]);
    expect(await scoped((tx) => listCustomerDocuments(tx, customerId), otherOrgId)).toEqual([]);
  });
});

describe("payment schedules and the invoicing job", () => {
  it("wakes the job for a milestone due within the week, though the invoice is due later", async () => {
    const soon = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    await scoped(async (tx) => {
      const row = await createDocument(tx, {
        orgId,
        userId: null,
        document: draft({ dueDate: "2027-06-01" }),
      });
      await markDocumentIssued(tx, {
        id: row.id,
        userId: null,
        number: 9002,
        numberText: "P-9002",
        data: {
          schedule: [
            { label: "Deposit", kind: "percent", value: "30", dueDate: soon, amount: "300.0000" },
            {
              label: "Balance",
              kind: "percent",
              value: "70",
              dueDate: "2027-06-01",
              amount: "700.0000",
            },
          ],
        },
        fxRate: null,
        shareToken: "portalTestShare_00000000000000000000002",
      });
    });
    expect(await invoicingDueOrgs(app.db)).toContain(orgId);
    const candidates = await scoped((tx) => chaseCandidates(tx, soon));
    const withSchedule = candidates.find((c) => c.numberText === "P-9002");
    expect(Array.isArray(withSchedule?.schedule)).toBe(true);
  });
});
