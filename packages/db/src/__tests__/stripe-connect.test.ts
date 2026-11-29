import { prepareJournalEntry } from "@bookalyze/core";
import { and, eq, isNotNull } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Transaction, withOrg } from "../client";
import { ensureSystemAccount } from "../cogs";
import { createDocument, type DocumentWrite } from "../invoicing";
import {
  computeDocumentTotals,
  issueDocument,
  linesWithTotals,
  removeDocumentPayment,
  storedTotals,
  voidDocument,
} from "../invoicing-books";
import { createDefaultChart, postJournalEntry } from "../ledger";
import * as schema from "../schema";
import {
  autoMatchStripePayouts,
  claimConnectEvent,
  connectStripeAccount,
  hasStripeNotice,
  invoicingOrgForStripeAccount,
  postStripeFee,
  recordStripePayment,
  recordStripeRefund,
  saveStripePayout,
} from "../stripe-connect";

/**
 * Stripe Connect in the books: Pay now payments land in Stripe clearing once per PaymentIntent,
 * fees post once, refunds come in as negative payments, and each webhook event is applied once.
 */

const ownerUrl =
  process.env.TEST_DATABASE_URL_MIGRATOR ??
  "postgres://bookalyze_owner:bookalyze_owner@localhost:5432/bookalyze_test";
const appUrl =
  process.env.TEST_DATABASE_URL ??
  "postgres://bookalyze_app:bookalyze_app@localhost:5432/bookalyze_test";
const owner = createDb(ownerUrl, { max: 1 });
const app = createDb(appUrl, { max: 2 });

let orgId: string;
let customerId: string;
let tokenSeq = 0;
const ACCOUNT = "acct_TestConnect123";

const scoped = <T>(fn: (tx: Transaction) => Promise<T>) => withOrg(app.db, { orgId }, fn);
const ctx = () => ({ orgId, userId: null, baseCurrency: "CAD" });
const token = () => `connectTestToken_${String(++tokenSeq).padStart(24, "0")}`;

/** An issued CAD invoice for `amount` (no tax). */
async function invoice(amount: string) {
  const id = await scoped(async (tx) => {
    const lines = [
      {
        type: "service" as const,
        description: "Design work",
        quantity: "1",
        unitPrice: amount,
        discount: null,
        taxRateIds: [] as string[],
      },
    ];
    const totals = await computeDocumentTotals(tx, {
      currency: "CAD",
      taxMode: "exclusive",
      discount: null,
      shipping: null,
      shippingTaxRateIds: [],
      lines,
    });
    const doc = await createDocument(tx, {
      orgId,
      userId: null,
      document: {
        kind: "invoice",
        contactId: customerId,
        currency: "CAD",
        issueDate: "2026-11-02",
        dueDate: "2026-12-02",
        terms: "net_30",
        taxMode: "exclusive",
        discount: null,
        shipping: null,
        shippingTaxRateIds: [],
        ...storedTotals(totals),
        lines: linesWithTotals(lines, totals),
      } as DocumentWrite,
    });
    return doc.id;
  });
  await scoped((tx) =>
    issueDocument(tx, { ...ctx(), documentId: id, data: {}, fxRate: "1", shareToken: token() }),
  );
  return id;
}

const pay = (documentId: string, pi: string, amount: string) =>
  scoped((tx) =>
    recordStripePayment(tx, {
      ...ctx(),
      documentId,
      amount,
      paidOn: "2026-11-10",
      fxRate: null,
      paymentIntentId: pi,
      chargeId: `ch_${pi.slice(3)}`,
      checkoutSessionId: null,
    }),
  );

async function systemAccount(key: string) {
  const [row] = await scoped((tx) =>
    tx.select().from(schema.accounts).where(eq(schema.accounts.systemKey, key)),
  );
  return row ?? null;
}

beforeAll(async () => {
  await owner.db
    .insert(schema.currencies)
    .values({ code: "CAD", name: "Canadian Dollar", minorUnits: 2 })
    .onConflictDoNothing();
  await owner.db
    .insert(schema.countries)
    .values({ code: "CA", name: "Canada", currencyCode: "CAD" })
    .onConflictDoNothing();
  const [org] = await owner.db
    .insert(schema.organization)
    .values({ name: "Connect Books", slug: "connect-books", createdAt: new Date() })
    .returning({ id: schema.organization.id });
  orgId = org?.id ?? "";
  await owner.db.insert(schema.organizationProfiles).values({
    organizationId: orgId,
    legalName: "Connect Books Inc.",
    countryCode: "CA",
    baseCurrency: "CAD",
    timezone: "America/Toronto",
    locale: "en-CA",
  });
  await scoped((tx) => createDefaultChart(tx, { orgId, baseCurrency: "CAD" }));
  const [customer] = await scoped((tx) =>
    tx
      .insert(schema.contacts)
      .values({ organizationId: orgId, type: "customer", name: "Harbour Café" })
      .returning({ id: schema.contacts.id }),
  );
  customerId = customer?.id ?? "";
});

afterAll(async () => {
  await owner.pool.end();
  await app.pool.end();
});

describe("connected account", () => {
  it("finds the company from its Stripe account, outside any tenant", async () => {
    expect(await invoicingOrgForStripeAccount(app.db, ACCOUNT)).toBeNull();
    await scoped((tx) =>
      connectStripeAccount(tx, {
        orgId,
        userId: null,
        accountId: ACCOUNT,
        snapshot: null,
        status: "active",
      }),
    );
    expect(await invoicingOrgForStripeAccount(app.db, ACCOUNT)).toBe(orgId);
    expect(await invoicingOrgForStripeAccount(app.db, "not-an-account")).toBeNull();
  });
});

describe("system accounts", () => {
  it("creates Stripe clearing on first use and adopts the existing processing-fee account", async () => {
    expect(await systemAccount("stripe_clearing")).toBeNull();
    const clearing = await scoped((tx) => ensureSystemAccount(tx, orgId, "stripe_clearing"));
    const again = await scoped((tx) => ensureSystemAccount(tx, orgId, "stripe_clearing"));
    expect(again).toBe(clearing);
    const row = await systemAccount("stripe_clearing");
    expect(row).toMatchObject({ type: "asset", subtype: "money_in_transit" });

    const [processing] = await scoped((tx) =>
      tx
        .select()
        .from(schema.accounts)
        .where(eq(schema.accounts.subtype, "payment_processing_fee")),
    );
    const fees = await scoped((tx) => ensureSystemAccount(tx, orgId, "stripe_fees"));
    if (processing) expect(fees).toBe(processing.id);
    expect((await systemAccount("stripe_fees"))?.type).toBe("expense");
  });
});

describe("webhook events", () => {
  it("claims each event once", async () => {
    const first = await scoped((tx) =>
      claimConnectEvent(tx, { orgId, eventId: "evt_once_1", type: "checkout.session.completed" }),
    );
    const second = await scoped((tx) =>
      claimConnectEvent(tx, { orgId, eventId: "evt_once_1", type: "checkout.session.completed" }),
    );
    expect([first, second]).toEqual([true, false]);
  });

  it("frees the event when the work fails, for Stripe's retry", async () => {
    await expect(
      scoped(async (tx) => {
        await claimConnectEvent(tx, { orgId, eventId: "evt_retry_1", type: "charge.refunded" });
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(
      await scoped((tx) =>
        claimConnectEvent(tx, { orgId, eventId: "evt_retry_1", type: "charge.refunded" }),
      ),
    ).toBe(true);
  });
});

describe("Pay now payments", () => {
  it("records a payment into Stripe clearing once per PaymentIntent", async () => {
    const id = await invoice("250");
    const first = await pay(id, "pi_once_1", "250.0000");
    const second = await pay(id, "pi_once_1", "250.0000");
    expect(first.duplicate).toBe(false);
    expect(second.duplicate).toBe(true);
    const rows = await scoped((tx) =>
      tx.select().from(schema.documentPayments).where(eq(schema.documentPayments.documentId, id)),
    );
    expect(rows).toHaveLength(1);
    const clearing = await systemAccount("stripe_clearing");
    expect(rows[0]).toMatchObject({
      method: "stripe",
      accountId: clearing?.id,
      stripePaymentIntentId: "pi_once_1",
    });
    const [doc] = await scoped((tx) =>
      tx.select().from(schema.documents).where(eq(schema.documents.id, id)),
    );
    expect(doc?.status).toBe("paid");
  });

  it("records a payment once when Checkout's and the PaymentIntent's events arrive together", async () => {
    const id = await invoice("120");
    // Without serialising on the PaymentIntent, the second would find the invoice paid and
    // throw (the money would be called unapplied).
    const results = await Promise.all([
      pay(id, "pi_race_1", "120.0000"),
      pay(id, "pi_race_1", "120.0000"),
    ]);
    expect(results.map((r) => r.duplicate).sort()).toEqual([false, true]);
    const rows = await scoped((tx) =>
      tx.select().from(schema.documentPayments).where(eq(schema.documentPayments.documentId, id)),
    );
    expect(rows).toHaveLength(1);
  });

  it("finds an earlier notice for the same PaymentIntent", async () => {
    const id = await invoice("15");
    const notice = { documentId: id, type: "payment_unapplied", paymentIntentId: "pi_notice_1" };
    expect(await scoped((tx) => hasStripeNotice(tx, notice))).toBe(false);
    await scoped((tx) =>
      tx.insert(schema.documentEvents).values({
        organizationId: orgId,
        documentId: id,
        type: "payment_unapplied",
        data: { paymentIntentId: "pi_notice_1" },
      }),
    );
    expect(await scoped((tx) => hasStripeNotice(tx, notice))).toBe(true);
    expect(
      await scoped((tx) => hasStripeNotice(tx, { ...notice, paymentIntentId: "pi_other" })),
    ).toBe(false);
  });

  it("posts the Stripe fee once", async () => {
    const id = await invoice("100");
    const recorded = await pay(id, "pi_fee_1", "100.0000");
    const paymentId = recorded.payment.id;
    const input = { ...ctx(), paymentId, fee: "3.2000", feeCurrency: "CAD" };
    expect(await scoped((tx) => postStripeFee(tx, input))).toBe("posted");
    expect(await scoped((tx) => postStripeFee(tx, input))).toBe("already");
    const [row] = await scoped((tx) =>
      tx
        .select()
        .from(schema.documentPayments)
        .where(
          and(
            eq(schema.documentPayments.id, paymentId),
            isNotNull(schema.documentPayments.feeEntryId),
          ),
        ),
    );
    expect(row?.feeCurrency).toBe("CAD");
  });

  it("records refunds from the running total, as negative payments", async () => {
    const id = await invoice("80");
    await pay(id, "pi_refund_1", "80.0000");
    const refund = (amountRefunded: string) =>
      scoped((tx) =>
        recordStripeRefund(tx, {
          ...ctx(),
          paymentIntentId: "pi_refund_1",
          amountRefunded,
          refundedOn: "2026-11-12",
        }),
      );
    expect((await refund("30.0000"))?.recorded).toBe("30.0000");
    expect((await refund("30.0000"))?.recorded).toBeNull();
    expect((await refund("80.0000"))?.recorded).toBe("50.0000");
    // More than was paid is capped at the payment.
    expect((await refund("95.0000"))?.recorded).toBeNull();
    const rows = await scoped((tx) =>
      tx.select().from(schema.documentPayments).where(eq(schema.documentPayments.documentId, id)),
    );
    expect(rows.map((r) => r.amount).sort()).toEqual(["-30.0000", "-50.0000", "80.0000"]);
    const [doc] = await scoped((tx) =>
      tx.select().from(schema.documents).where(eq(schema.documents.id, id)),
    );
    expect(doc?.status).not.toBe("paid");
  });

  it("won't remove a Stripe payment by hand", async () => {
    const id = await invoice("40");
    const recorded = await pay(id, "pi_manual_1", "40.0000");
    await expect(
      scoped((tx) => removeDocumentPayment(tx, { ...ctx(), paymentId: recorded.payment.id })),
    ).rejects.toThrow(/Stripe/);
  });
});

describe("voiding a document paid through Stripe", () => {
  it("refuses while Stripe money is on it, and voids once it's refunded in full", async () => {
    const id = await invoice("60");
    await pay(id, "pi_void_1", "60.0000");
    const voidIt = () =>
      scoped((tx) => voidDocument(tx, { ...ctx(), documentId: id, reason: "Duplicate" }));
    await expect(voidIt()).rejects.toThrow(/Refund it in Stripe first/);
    const refund = (amountRefunded: string) =>
      scoped((tx) =>
        recordStripeRefund(tx, {
          ...ctx(),
          paymentIntentId: "pi_void_1",
          amountRefunded,
          refundedOn: "2026-11-12",
        }),
      );
    // Refunded in part: still refused.
    await refund("20.0000");
    await expect(voidIt()).rejects.toThrow(/Refund it in Stripe first/);
    await refund("60.0000");
    const voided = await voidIt();
    expect(voided.status).toBe("void");
  });
});

describe("payouts", () => {
  it("auto-matches payout by payout: one that fails doesn't undo the rest, and old ones wait", async () => {
    await owner.db
      .insert(schema.currencies)
      .values({ code: "CHF", name: "Swiss Franc", minorUnits: 2 })
      .onConflictDoNothing();
    const [chf] = await scoped((tx) =>
      tx
        .insert(schema.accounts)
        .values({
          organizationId: orgId,
          code: "1015",
          name: "CHF account",
          type: "asset",
          subtype: "cash_bank",
          currency: "CHF",
        })
        .returning({ id: schema.accounts.id }),
    );
    const [cad] = await scoped((tx) =>
      tx
        .insert(schema.accounts)
        .values({
          organizationId: orgId,
          code: "1016",
          name: "CAD chequing",
          type: "asset",
          subtype: "cash_bank",
          currency: "CAD",
        })
        .returning({ id: schema.accounts.id }),
    );
    const income = await systemAccount("uncategorized_income");
    /** A bank deposit still waiting for its category, as a bank feed would bring it in. */
    const deposit = (bank: string, currency: string, amount: string, date: string) =>
      scoped(async (tx) => {
        const rows = await tx
          .select({
            id: schema.accounts.id,
            name: schema.accounts.name,
            currency: schema.accounts.currency,
            isArchived: schema.accounts.isArchived,
          })
          .from(schema.accounts);
        const prepared = prepareJournalEntry(
          {
            currency,
            baseCurrency: "CAD",
            fxRate: currency === "CAD" ? undefined : "0.65",
            lines: [
              { accountId: bank, description: "STRIPE PAYOUT", debit: amount },
              { accountId: income?.id ?? "", description: "STRIPE PAYOUT", credit: amount },
            ],
          },
          new Map(rows.map((r) => [r.id, r])),
        );
        if (!prepared.ok) throw new Error(JSON.stringify(prepared.errors));
        return postJournalEntry(tx, {
          orgId,
          userId: null,
          date,
          memo: "STRIPE PAYOUT",
          entry: prepared.entry,
        });
      });
    const payout = (payoutId: string, currency: string, amount: string, arrivalDate: string) =>
      scoped((tx) =>
        saveStripePayout(tx, {
          orgId,
          stripeAccountId: ACCOUNT,
          payoutId,
          status: "paid",
          currency,
          amount,
          arrivalDate,
        }),
      );
    // No CHF rate on file: matching this one fails.
    await deposit(chf?.id ?? "", "CHF", "211.11", "2026-11-18");
    await payout("po_chf_norate", "CHF", "211.1100", "2026-11-18");
    // Matches.
    await deposit(cad?.id ?? "", "CAD", "123.45", "2026-11-20");
    const good = await payout("po_cad_good", "CAD", "123.4500", "2026-11-20");
    // Over two weeks old: left for a person.
    await deposit(cad?.id ?? "", "CAD", "77.77", "2026-10-01");
    const old = await payout("po_cad_old", "CAD", "77.7700", "2026-10-01");

    const result = await scoped((tx) =>
      autoMatchStripePayouts(tx, { ...ctx(), today: "2026-11-25" }),
    );
    expect(result).toEqual({ matched: 1, failed: 1 });
    const rows = await scoped((tx) => tx.select().from(schema.stripePayouts));
    expect(rows.find((r) => r.id === good.id)?.depositEntryId).toBeTruthy();
    expect(rows.find((r) => r.id === old.id)?.depositEntryId).toBeNull();
  });

  it("saves a payout once and updates its status", async () => {
    const base = {
      orgId,
      stripeAccountId: ACCOUNT,
      payoutId: "po_test_1",
      currency: "CAD",
      amount: "96.8000",
      arrivalDate: "2026-11-14",
    };
    const a = await scoped((tx) => saveStripePayout(tx, { ...base, status: "paid" }));
    const b = await scoped((tx) => saveStripePayout(tx, { ...base, status: "failed" }));
    expect(b.id).toBe(a.id);
    expect(b.status).toBe("failed");
  });
});
