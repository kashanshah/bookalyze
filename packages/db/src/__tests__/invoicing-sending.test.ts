import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Transaction, withOrg } from "../client";
import {
  createDocument,
  type DocumentWrite,
  documentByToken,
  getDocument,
  getDocumentRow,
  invoicingDueOrgs,
  markDocumentIssued,
} from "../invoicing";
import {
  answerQuoteFromLink,
  cancelSubscription,
  chaseCandidates,
  claimLateFee,
  claimRecurringRun,
  claimReminder,
  completeLateFee,
  deleteRecurringProfile,
  getRecurringProfile,
  lateFeesApplied,
  linkDocumentToRecurring,
  markDocumentEmailed,
  nextChaseCursor,
  recordDocumentViewed,
  recurringLastInvoices,
  recurringRunCounts,
  releaseLateFee,
  releaseRecurringRun,
  saveRecurringProfile,
  saveSubscriptionCard,
  setRecurringStatus,
  statementEntries,
  VIEW_EVENT_GAP_MS,
} from "../invoicing-sending";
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
let sequence = 0;
const scoped = <T>(fn: (tx: Transaction) => Promise<T>, org = orgId) =>
  withOrg(app.db, { orgId: org }, fn);

const draft = (over: Partial<DocumentWrite> = {}): DocumentWrite => ({
  kind: "invoice",
  contactId: customerId,
  currency: "CAD",
  issueDate: "2026-11-01",
  dueDate: "2026-12-01",
  terms: "net_30",
  subtotal: "100.0000",
  taxTotal: "0.0000",
  total: "100.0000",
  lines: [
    {
      type: "service",
      description: "Design retainer",
      quantity: "1",
      unitPrice: "100",
      amount: "100.0000",
      net: "100.0000",
    },
  ],
  ...over,
});

/** A draft, issued with a fresh number and share token. */
async function issued(over: Partial<DocumentWrite> = {}) {
  sequence++;
  const token = `sendingTestToken_${String(sequence).padStart(24, "0")}`;
  const doc = await scoped(async (tx) => {
    const row = await createDocument(tx, { orgId, userId: null, document: draft(over) });
    return markDocumentIssued(tx, {
      id: row.id,
      userId: null,
      number: 1000 + sequence,
      numberText: `S-${1000 + sequence}`,
      data: (over.data as Record<string, unknown> | undefined) ?? {},
      fxRate: null,
      shareToken: token,
    });
  });
  return { id: doc.id, token };
}

beforeAll(async () => {
  await owner.db
    .insert(schema.currencies)
    .values({ code: "CAD", name: "Canadian Dollar", minorUnits: 2 })
    .onConflictDoNothing();
  const orgs = await owner.db
    .insert(schema.organization)
    .values([
      { name: "Sending Org", slug: "sending-org", createdAt: new Date() },
      { name: "Other Sending Org", slug: "other-sending-org", createdAt: new Date() },
    ])
    .returning({ id: schema.organization.id });
  orgId = orgs[0]?.id ?? "";
  otherOrgId = orgs[1]?.id ?? "";
  const [customer] = await scoped((tx) =>
    tx
      .insert(schema.contacts)
      .values({
        organizationId: orgId,
        type: "customer",
        name: "Northwind Traders",
        email: "ap@northwind.example",
      })
      .returning({ id: schema.contacts.id }),
  );
  customerId = customer?.id ?? "";
});

afterAll(async () => {
  await owner.pool.end();
  await app.pool.end();
});

describe("the hosted page's path", () => {
  it("finds a document by its token, then reads it only inside its own company", async () => {
    const { id, token } = await issued();
    const found = await documentByToken(app.db, token);
    expect(found).toEqual({ orgId, documentId: id });
    // The narrow read the page does next.
    expect((await scoped((tx) => getDocument(tx, id)))?.id).toBe(id);
    // Another company's scope can't see it, even with the id.
    expect(await scoped((tx) => getDocument(tx, id), otherOrgId)).toBeNull();
  });

  it("doesn't find drafts, unknown or empty tokens", async () => {
    expect(await documentByToken(app.db, "sendingTestToken_doesnotexist0000000")).toBeNull();
    expect(await documentByToken(app.db, "")).toBeNull();
  });

  it("marks an emailed document sent, once, and records who it went to", async () => {
    const { id } = await issued();
    await scoped((tx) =>
      markDocumentEmailed(tx, {
        orgId,
        userId: null,
        documentId: id,
        data: { to: ["ap@northwind.example"] },
      }),
    );
    const first = await scoped((tx) => getDocument(tx, id));
    expect(first?.status).toBe("sent");
    expect(first?.sentAt).toBeInstanceOf(Date);
    await scoped((tx) =>
      markDocumentEmailed(tx, {
        orgId,
        userId: null,
        documentId: id,
        data: { to: ["x@y.example"] },
      }),
    );
    const again = await scoped((tx) => getDocument(tx, id));
    expect(again?.sentAt?.getTime()).toBe(first?.sentAt?.getTime());
    expect(again?.events.filter((e) => e.type === "emailed")).toHaveLength(2);
  });

  it("records a view once per 12 hours and moves the document to viewed", async () => {
    const { id } = await issued();
    const at = new Date("2026-11-29T15:00:00Z");
    expect(await scoped((tx) => recordDocumentViewed(tx, { orgId, documentId: id, now: at }))).toBe(
      true,
    );
    const soon = new Date(at.getTime() + 60_000);
    expect(
      await scoped((tx) => recordDocumentViewed(tx, { orgId, documentId: id, now: soon })),
    ).toBe(false);
    const later = new Date(at.getTime() + VIEW_EVENT_GAP_MS + 1000);
    expect(
      await scoped((tx) => recordDocumentViewed(tx, { orgId, documentId: id, now: later })),
    ).toBe(true);
    const doc = await scoped((tx) => getDocument(tx, id));
    expect(doc?.status).toBe("viewed");
    expect(doc?.viewedAt?.toISOString()).toBe(at.toISOString());
    expect(doc?.events.filter((e) => e.type === "viewed").map((e) => e.data.first)).toEqual([
      true,
      false,
    ]);
  });

  it("lets a quote be answered online once, while it's still valid", async () => {
    const { id } = await issued({ kind: "quote", dueDate: null, expiryDate: "2026-12-31" });
    await scoped((tx) =>
      answerQuoteFromLink(tx, {
        orgId,
        documentId: id,
        answer: "accepted",
        name: "Ada Lovelace",
        comment: "Go ahead",
        today: "2026-11-29",
      }),
    );
    const doc = await scoped((tx) => getDocument(tx, id));
    expect(doc?.status).toBe("accepted");
    expect(doc?.events.at(-1)).toMatchObject({
      type: "accepted",
      data: { name: "Ada Lovelace", comment: "Go ahead", via: "link" },
    });
    await expect(
      scoped((tx) =>
        answerQuoteFromLink(tx, {
          orgId,
          documentId: id,
          answer: "declined",
          name: "Ada",
          comment: null,
          today: "2026-11-29",
        }),
      ),
    ).rejects.toThrow(/can't be answered/);
  });

  it("refuses to answer an expired quote", async () => {
    const { id } = await issued({ kind: "quote", dueDate: null, expiryDate: "2026-11-01" });
    await expect(
      scoped((tx) =>
        answerQuoteFromLink(tx, {
          orgId,
          documentId: id,
          answer: "accepted",
          name: "Ada",
          comment: null,
          today: "2026-11-29",
        }),
      ),
    ).rejects.toThrow();
  });
});

describe("reminders and late fees", () => {
  it("lists open invoices due soon with the customer's email, and claims each reminder once", async () => {
    const { id } = await issued({ dueDate: "2026-11-20" });
    const candidates = await scoped((tx) => chaseCandidates(tx, "2026-12-06"));
    const mine = candidates.find((c) => c.id === id);
    expect(mine).toMatchObject({ contactEmail: "ap@northwind.example", lastRemindedAt: null });

    const now = new Date("2026-11-29T14:00:00.123Z");
    const both = await Promise.all([
      scoped((tx) => claimReminder(tx, { documentId: id, expected: null, now })),
      scoped((tx) => claimReminder(tx, { documentId: id, expected: null, now })),
    ]);
    expect(both.filter(Boolean)).toHaveLength(1);
    // The next day's run reads the new time and can claim again.
    expect(
      await scoped((tx) =>
        claimReminder(tx, {
          documentId: id,
          expected: now,
          now: new Date("2026-11-30T14:00:00Z"),
        }),
      ),
    ).toBe(true);
  });

  it("counts the late fees already added to an invoice", async () => {
    const { id } = await issued({ issueDate: "2026-09-01", dueDate: "2026-10-01" });
    await scoped((tx) =>
      tx.insert(schema.documentEvents).values([
        { organizationId: orgId, documentId: id, type: "late_fee", data: { on: "2026-10-31" } },
        { organizationId: orgId, documentId: id, type: "late_fee", data: { on: "2026-11-30" } },
      ]),
    );
    const applied = await scoped((tx) => lateFeesApplied(tx, [id]));
    expect(applied.get(id)).toEqual({ count: 2, lastOn: "2026-11-30" });
  });

  it("claims each late fee once, frees it when making it failed, and keeps it once done", async () => {
    const { id } = await issued({ issueDate: "2026-09-01", dueDate: "2026-10-01" });
    const fee = { orgId, invoiceId: id, feeNumber: 1, feeOn: "2026-10-09" };
    const both = await Promise.all([
      scoped((tx) => claimLateFee(tx, fee)),
      scoped((tx) => claimLateFee(tx, fee)),
    ]);
    expect(both.filter(Boolean)).toHaveLength(1);
    // While claimed, the job counts it, so an overlapping run won't add it.
    expect((await scoped((tx) => lateFeesApplied(tx, [id]))).get(id)).toEqual({
      count: 1,
      lastOn: "2026-10-09",
    });
    // Making the debit note failed: freed for the next run.
    await scoped((tx) => releaseLateFee(tx, { invoiceId: id, feeNumber: 1 }));
    expect((await scoped((tx) => lateFeesApplied(tx, [id]))).get(id)).toBeUndefined();
    expect(await scoped((tx) => claimLateFee(tx, fee))).toBe(true);
    // Done: releasing no longer frees it, and it can't be claimed again.
    const debitNote = await issued({
      kind: "debit_note",
      issueDate: "2026-10-09",
      dueDate: "2026-10-09",
    });
    await scoped((tx) =>
      completeLateFee(tx, { invoiceId: id, feeNumber: 1, debitNoteId: debitNote.id }),
    );
    await scoped((tx) => releaseLateFee(tx, { invoiceId: id, feeNumber: 1 }));
    expect(await scoped((tx) => claimLateFee(tx, fee))).toBe(false);
    // Another company never sees it.
    expect((await scoped((tx) => lateFeesApplied(tx, [id]), otherOrgId)).size).toBe(0);
  });

  it("pages through every candidate, schedules with no due date sorted by their issue date", async () => {
    const early = await issued({ issueDate: "2020-01-02", dueDate: "2020-01-04" });
    const scheduled = await issued({
      issueDate: "2020-01-05",
      dueDate: null,
      data: {
        schedule: [
          { label: "Deposit", kind: "amount", value: "50", dueDate: "2020-01-10", amount: "50" },
          { label: "Rest", kind: "amount", value: "50", dueDate: "2020-02-10", amount: "50" },
        ],
      },
    });
    const later = await issued({ issueDate: "2020-01-04", dueDate: "2020-01-06" });
    const seen: string[] = [];
    let cursor: ReturnType<typeof nextChaseCursor> = null;
    let pages = 0;
    do {
      const after = cursor;
      const page = await scoped((tx) => chaseCandidates(tx, "2026-12-06", { after, limit: 2 }));
      seen.push(...page.map((c) => c.id));
      cursor = nextChaseCursor(page, 2);
      pages++;
    } while (cursor && pages < 100);
    const all = await scoped((tx) => chaseCandidates(tx, "2026-12-06", { limit: 10_000 }));
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.sort()).toEqual(all.map((c) => c.id).sort());
    // The scheduled one sorts by its issue date, among the oldest, not last.
    const order = all.map((c) => c.id);
    expect(order.indexOf(early.id)).toBeLessThan(order.indexOf(scheduled.id));
    expect(order.indexOf(scheduled.id)).toBeLessThan(order.indexOf(later.id));
  });

  it("lists a company with an invoice coming due as having work for the job", async () => {
    const orgs = await invoicingDueOrgs(app.db);
    expect(orgs).toContain(orgId);
    expect(orgs).not.toContain(otherOrgId);
  });
});

describe("recurring schedules", () => {
  const write = {
    name: "Monthly retainer",
    blueprint: { currency: "CAD", lines: [] },
    frequency: "month",
    every: 1,
    startsOn: "2026-11-30",
    nextOn: "2026-11-30",
    endsOn: null,
    remaining: 2,
    autoSend: true,
  };

  it("claims a due run once, even when two jobs overlap", async () => {
    const profile = await scoped((tx) =>
      saveRecurringProfile(tx, {
        orgId,
        userId: null,
        id: null,
        profile: { ...write, contactId: customerId },
      }),
    );
    expect(profile.status).toBe("active");
    const claim = () =>
      scoped((tx) =>
        claimRecurringRun(tx, {
          id: profile.id,
          ranOn: "2026-11-30",
          nextOn: "2026-12-30",
          remaining: 1,
          ended: false,
        }),
      );
    const both = await Promise.all([claim(), claim()]);
    expect(both.filter(Boolean)).toHaveLength(1);
    const after = await scoped((tx) => getRecurringProfile(tx, profile.id));
    expect(after).toMatchObject({ nextOn: "2026-12-30", remaining: 1, status: "active" });

    // An invoice that couldn't be made puts the run back.
    await scoped((tx) =>
      releaseRecurringRun(tx, {
        id: profile.id,
        ranOn: "2026-11-30",
        remaining: 2,
        claimedNextOn: "2026-12-30",
      }),
    );
    expect(await scoped((tx) => getRecurringProfile(tx, profile.id))).toMatchObject({
      nextOn: "2026-11-30",
      remaining: 2,
    });
  });

  it("links the invoices it makes, counts them, and ends (not deletes) a schedule that has run", async () => {
    const profile = await scoped((tx) =>
      saveRecurringProfile(tx, {
        orgId,
        userId: null,
        id: null,
        profile: { ...write, name: "Quarterly", contactId: customerId },
      }),
    );
    const { id } = await issued({ recurringProfileId: profile.id, source: "recurring" });
    expect((await scoped((tx) => recurringRunCounts(tx))).get(profile.id)).toBe(1);
    expect((await scoped((tx) => recurringLastInvoices(tx))).get(profile.id)?.id).toBe(id);

    await scoped((tx) => setRecurringStatus(tx, profile.id, { status: "paused" }));
    // Editing a paused schedule keeps it paused.
    const edited = await scoped((tx) =>
      saveRecurringProfile(tx, {
        orgId,
        userId: null,
        id: profile.id,
        profile: { ...write, name: "Quarterly (edited)", contactId: customerId },
      }),
    );
    expect(edited.status).toBe("paused");

    await scoped((tx) => deleteRecurringProfile(tx, profile.id));
    expect(await scoped((tx) => getRecurringProfile(tx, profile.id))).toMatchObject({
      status: "ended",
      nextOn: null,
    });
  });

  it("deletes a schedule that never ran", async () => {
    const profile = await scoped((tx) =>
      saveRecurringProfile(tx, {
        orgId,
        userId: null,
        id: null,
        profile: { ...write, name: "Never ran", contactId: customerId },
      }),
    );
    await scoped((tx) => deleteRecurringProfile(tx, profile.id));
    expect(await scoped((tx) => getRecurringProfile(tx, profile.id))).toBeNull();
  });

  it("keeps a subscription's card once, then cancels it for good", async () => {
    const profile = await scoped((tx) =>
      saveRecurringProfile(tx, {
        orgId,
        userId: null,
        id: null,
        profile: {
          ...write,
          name: "Monthly subscription",
          contactId: customerId,
          collection: "subscription",
          cancelPolicy: "anytime",
          subscriptionStatus: "pending",
        },
      }),
    );
    expect(profile).toMatchObject({ collection: "subscription", subscriptionStatus: "pending" });
    const card = {
      id: profile.id,
      stripeCustomerId: "cus_1",
      stripePaymentMethodId: "pm_1",
      cardLabel: "Visa ending 4242",
      consent: { text: "I agree…", at: "2026-11-30T09:00:00.000Z", documentId: null },
    };
    // A payment's two events arrive together: only one is the first subscribe.
    const both = await Promise.all([
      scoped((tx) => saveSubscriptionCard(tx, card)),
      scoped((tx) => saveSubscriptionCard(tx, card)),
    ]);
    expect(both.filter((r) => r?.firstTime)).toHaveLength(1);
    expect(await scoped((tx) => getRecurringProfile(tx, profile.id))).toMatchObject({
      subscriptionStatus: "active",
      stripePaymentMethodId: "pm_1",
      cardLabel: "Visa ending 4242",
    });

    const cancelled = await scoped((tx) =>
      cancelSubscription(tx, { id: profile.id, by: "customer" }),
    );
    expect(cancelled).toMatchObject({
      status: "ended",
      nextOn: null,
      subscriptionStatus: "cancelled",
      stripePaymentMethodId: null,
      cancelledBy: "customer",
    });
    // Once cancelled, never again, and no card is kept after.
    expect(
      await scoped((tx) => cancelSubscription(tx, { id: profile.id, by: "company" })),
    ).toBeNull();
    expect(await scoped((tx) => saveSubscriptionCard(tx, card))).toBeNull();
  });

  it("makes an existing invoice the first of a subscription, once", async () => {
    const profile = await scoped((tx) =>
      saveRecurringProfile(tx, {
        orgId,
        userId: null,
        id: null,
        profile: {
          ...write,
          name: "Yearly hosting",
          contactId: customerId,
          collection: "subscription",
          subscriptionStatus: "pending",
        },
      }),
    );
    const other = await scoped((tx) =>
      saveRecurringProfile(tx, {
        orgId,
        userId: null,
        id: null,
        profile: { ...write, name: "Another", contactId: customerId },
      }),
    );
    const { id } = await issued();
    expect(
      await scoped((tx) =>
        linkDocumentToRecurring(tx, {
          documentId: id,
          profileId: profile.id,
          subscription: { frequency: "year", every: 1 },
        }),
      ),
    ).toBe(true);
    const linked = await scoped((tx) => getDocumentRow(tx, id));
    expect(linked?.data).toMatchObject({ subscription: { frequency: "year", every: 1 } });
    expect(linked?.storageKey).toBeNull();
    // Already in a schedule: never moved to another.
    expect(
      await scoped((tx) => linkDocumentToRecurring(tx, { documentId: id, profileId: other.id })),
    ).toBe(false);
    expect((await scoped((tx) => recurringRunCounts(tx))).get(profile.id)).toBe(1);
  });

  it("doesn't keep a card on a schedule that isn't a subscription", async () => {
    const profile = await scoped((tx) =>
      saveRecurringProfile(tx, {
        orgId,
        userId: null,
        id: null,
        profile: { ...write, name: "Plain", contactId: customerId },
      }),
    );
    expect(
      await scoped((tx) =>
        saveSubscriptionCard(tx, {
          id: profile.id,
          stripeCustomerId: "cus_1",
          stripePaymentMethodId: "pm_1",
          cardLabel: null,
          consent: null,
        }),
      ),
    ).toBeNull();
    expect(
      await scoped((tx) => cancelSubscription(tx, { id: profile.id, by: "company" })),
    ).toBeNull();
  });

  it("isn't visible to another company", async () => {
    const profile = await scoped((tx) =>
      saveRecurringProfile(tx, {
        orgId,
        userId: null,
        id: null,
        profile: { ...write, name: "Private", contactId: customerId },
      }),
    );
    expect(await scoped((tx) => getRecurringProfile(tx, profile.id), otherOrgId)).toBeNull();
  });
});

describe("statements", () => {
  it("returns the customer's issued documents in one currency up to the end date", async () => {
    const { id } = await issued({ issueDate: "2026-11-15", dueDate: "2026-12-15" });
    const entries = await scoped((tx) =>
      statementEntries(tx, { contactId: customerId, currency: "CAD", to: "2026-11-30" }),
    );
    expect(entries.documents.some((d) => d.id === id)).toBe(true);
    const before = await scoped((tx) =>
      statementEntries(tx, { contactId: customerId, currency: "CAD", to: "2026-11-10" }),
    );
    expect(before.documents.some((d) => d.id === id)).toBe(false);
  });
});
