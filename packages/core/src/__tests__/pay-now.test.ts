import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  accountSnapshot,
  CONNECT_STATE_SECONDS,
  connectEventAction,
  connectStatus,
  decodeConnectState,
  encodeConnectState,
  fromStripeAmount,
  platformFeeAmount,
  platformFeePercent,
  refundStillToRecord,
  stripeDecimals,
  toStripeAmount,
} from "../invoicing";

describe("Stripe amounts", () => {
  it("uses each currency's Stripe decimals", () => {
    expect(stripeDecimals("USD")).toBe(2);
    expect(stripeDecimals("jpy")).toBe(0);
    expect(stripeDecimals("KWD")).toBe(3);
  });

  it("turns a balance into Stripe's integer amount", () => {
    expect(toStripeAmount("12.50", "USD")).toBe(1250n);
    expect(toStripeAmount("12.5000", "CAD")).toBe(1250n);
    expect(toStripeAmount("1500", "JPY")).toBe(1500n);
    expect(toStripeAmount("5.120", "KWD")).toBe(5120n);
  });

  it("refuses what can't be charged exactly", () => {
    expect(toStripeAmount("0", "USD")).toBeNull();
    expect(toStripeAmount("-1", "USD")).toBeNull();
    expect(toStripeAmount("12.345", "USD")).toBeNull();
    expect(toStripeAmount("1500.5", "JPY")).toBeNull();
    // Stripe needs KWD in multiples of 10 fils.
    expect(toStripeAmount("5.124", "KWD")).toBeNull();
    expect(toStripeAmount("nope", "USD")).toBeNull();
  });

  it("reads Stripe's amounts back as decimals", () => {
    expect(fromStripeAmount(1250, "USD")).toBe("12.5000");
    expect(fromStripeAmount(1500, "JPY")).toBe("1500.0000");
    expect(fromStripeAmount(5120n, "KWD")).toBe("5.1200");
  });
});

describe("platform fee", () => {
  it("is 1% on free invoicing and nothing with Pro", () => {
    expect(platformFeePercent(false)).toBe("1");
    expect(platformFeePercent(true)).toBe("0");
  });

  it("takes 1% rounded half away from zero to minor units", () => {
    expect(platformFeeAmount(10_000n, "USD", "1")).toBe(100n); // $100.00 → $1.00
    expect(platformFeeAmount(1250n, "USD", "1")).toBe(13n); // 12.5 cents → 13
    expect(platformFeeAmount(1249n, "USD", "1")).toBe(12n);
    expect(platformFeeAmount(49n, "USD", "1")).toBe(0n);
    expect(platformFeeAmount(50n, "USD", "1")).toBe(1n);
  });

  it("charges whole yen", () => {
    expect(platformFeeAmount(1500n, "JPY", "1")).toBe(15n);
    expect(platformFeeAmount(1550n, "JPY", "1")).toBe(16n); // 15.5 → 16
    expect(platformFeeAmount(149n, "JPY", "1")).toBe(1n);
  });

  it("rounds KWD fees to 10 fils", () => {
    expect(platformFeeAmount(5120n, "KWD", "1")).toBe(50n); // 51.2 fils → 50
    expect(platformFeeAmount(15_000n, "KWD", "1")).toBe(150n);
    expect(platformFeeAmount(1_500n, "KWD", "1")).toBe(20n); // 15 fils → 20
  });

  it("is zero at 0% and never more than the charge", () => {
    expect(platformFeeAmount(10_000n, "USD", "0")).toBe(0n);
    expect(platformFeeAmount(0n, "USD", "1")).toBe(0n);
    expect(platformFeeAmount(100n, "USD", "250")).toBe(100n);
  });

  it("handles big amounts exactly", () => {
    expect(platformFeeAmount(99_999_999_99n, "USD", "1")).toBe(99_999_999n + 1n);
    expect(platformFeeAmount(12_345_678_901_234n, "USD", "1")).toBe(123_456_789_012n);
  });
});

describe("connect state", () => {
  const sign = (p: string) => createHmac("sha256", "test-secret").update(p).digest("base64url");
  const now = 1_800_000_000;
  const state = {
    orgId: "11111111-1111-4111-8111-111111111111",
    userId: "22222222-2222-4222-8222-222222222222",
    slug: "maple",
    nonce: "abc123nonce",
    exp: now + CONNECT_STATE_SECONDS,
  };

  it("round-trips for the browser holding the nonce", () => {
    const value = encodeConnectState(state, sign);
    expect(decodeConnectState(value, sign, { nonce: "abc123nonce", now })).toEqual(state);
  });

  it("refuses a changed payload, another secret, another browser, or an old state", () => {
    const value = encodeConnectState(state, sign);
    const [payload, mac] = value.split(".") as [string, string];
    const other = encodeConnectState(
      { ...state, orgId: "33333333-3333-4333-8333-333333333333" },
      sign,
    );
    const swapped = `${other.split(".")[0]}.${mac}`;
    expect(decodeConnectState(swapped, sign, { nonce: state.nonce, now })).toBeNull();
    const otherSign = (p: string) => createHmac("sha256", "other").update(p).digest("base64url");
    expect(decodeConnectState(value, otherSign, { nonce: state.nonce, now })).toBeNull();
    expect(decodeConnectState(value, sign, { nonce: "different", now })).toBeNull();
    expect(decodeConnectState(value, sign, { nonce: null, now })).toBeNull();
    expect(decodeConnectState(value, sign, { nonce: state.nonce, now: state.exp + 1 })).toBeNull();
    expect(decodeConnectState(`${payload}`, sign, { nonce: state.nonce, now })).toBeNull();
    expect(decodeConnectState(`${value}.x`, sign, { nonce: state.nonce, now })).toBeNull();
    expect(decodeConnectState(null, sign, { nonce: state.nonce, now })).toBeNull();
  });
});

describe("connected account", () => {
  const account = {
    id: "acct_123",
    charges_enabled: false,
    payouts_enabled: false,
    details_submitted: true,
    country: "CA",
    default_currency: "cad",
    email: "owner@maple.example",
    livemode: false,
    business_profile: { name: "Maple & Co." },
    settings: { dashboard: { display_name: "Maple" } },
    requirements: {
      currently_due: ["external_account"],
      past_due: ["individual.verification.document", "external_account"],
      disabled_reason: "requirements.past_due",
    },
  };

  it("keeps what the settings screen shows", () => {
    const s = accountSnapshot(account, new Date("2026-11-29T10:00:00Z"));
    expect(s).toMatchObject({
      chargesEnabled: false,
      detailsSubmitted: true,
      requirementsDue: ["individual.verification.document", "external_account"],
      disabledReason: "requirements.past_due",
      defaultCurrency: "CAD",
      name: "Maple",
      checkedAt: "2026-11-29T10:00:00.000Z",
    });
    expect(connectStatus(s)).toBe("restricted");
    expect(connectStatus({ chargesEnabled: true, detailsSubmitted: true })).toBe("active");
    expect(connectStatus({ chargesEnabled: false, detailsSubmitted: false })).toBe("pending");
  });
});

describe("connect webhook events", () => {
  const meta = {
    organization_id: "11111111-1111-4111-8111-111111111111",
    document_id: "44444444-4444-4444-8444-444444444444",
    document_token: "tok",
    source: "bookalyze_pay_now",
  };
  const base = { id: "evt_1", account: "acct_123", created: 1_800_000_000 };

  it("records a paid Checkout session", () => {
    const action = connectEventAction({
      ...base,
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_1",
          mode: "payment",
          payment_status: "paid",
          payment_intent: "pi_1",
          amount_total: 125_000,
          currency: "cad",
          metadata: meta,
        },
      },
    });
    expect(action).toMatchObject({
      kind: "paid",
      account: "acct_123",
      paymentIntentId: "pi_1",
      checkoutSessionId: "cs_1",
      amountMinor: 125_000n,
      currency: "CAD",
      meta: { documentId: meta.document_id, orgId: meta.organization_id },
    });
  });

  it("waits for a delayed payment method", () => {
    const action = connectEventAction({
      ...base,
      type: "checkout.session.completed",
      data: { object: { mode: "payment", payment_status: "unpaid", metadata: meta } },
    });
    expect(action.kind).toBe("ignore");
  });

  it("records a succeeded PaymentIntent with our metadata, ignores others", () => {
    const pi = {
      id: "pi_2",
      amount_received: 5000,
      currency: "usd",
      latest_charge: "ch_2",
      metadata: meta,
    };
    expect(
      connectEventAction({ ...base, type: "payment_intent.succeeded", data: { object: pi } }),
    ).toMatchObject({ kind: "paid", chargeId: "ch_2", amountMinor: 5000n, currency: "USD" });
    expect(
      connectEventAction({
        ...base,
        type: "payment_intent.succeeded",
        data: { object: { ...pi, metadata: {} } },
      }).kind,
    ).toBe("ignore");
  });

  it("records only Pay now's own payments: our marker and a company, not just a document", () => {
    const pi = { id: "pi_3", amount_received: 5000, currency: "usd", latest_charge: "ch_3" };
    const event = (metadata: Record<string, string>) =>
      connectEventAction({
        ...base,
        type: "payment_intent.succeeded",
        data: { object: { ...pi, metadata } },
      }).kind;
    expect(event(meta)).toBe("paid");
    const { source: _source, ...noSource } = meta;
    expect(event(noSource)).toBe("ignore");
    const { organization_id: _org, ...noOrg } = meta;
    expect(event(noOrg)).toBe("ignore");
    expect(event({ ...meta, source: "someone_else" })).toBe("ignore");
  });

  it("maps refunds, disputes, payouts and account changes", () => {
    expect(
      connectEventAction({
        ...base,
        type: "charge.refunded",
        data: {
          object: { id: "ch_1", payment_intent: "pi_1", amount_refunded: 2500, currency: "cad" },
        },
      }),
    ).toMatchObject({ kind: "refunded", amountRefundedMinor: 2500n, paymentIntentId: "pi_1" });
    expect(
      connectEventAction({
        ...base,
        type: "charge.dispute.created",
        data: {
          object: {
            id: "dp_1",
            charge: "ch_1",
            payment_intent: "pi_1",
            amount: 2500,
            currency: "cad",
            reason: "fraudulent",
          },
        },
      }),
    ).toMatchObject({ kind: "dispute", disputeId: "dp_1", reason: "fraudulent" });
    expect(
      connectEventAction({
        ...base,
        type: "payout.paid",
        data: {
          object: { id: "po_1", amount: 98_765, currency: "cad", arrival_date: 1_800_086_400 },
        },
      }),
    ).toMatchObject({
      kind: "payout",
      payoutId: "po_1",
      amountMinor: 98_765n,
      arrivalDate: "2027-01-16",
      status: "paid",
    });
    expect(
      connectEventAction({
        ...base,
        type: "account.updated",
        data: { object: { id: "acct_123", charges_enabled: true, details_submitted: true } },
      }),
    ).toMatchObject({ kind: "account_updated", snapshot: { chargesEnabled: true } });
    expect(
      connectEventAction({ ...base, type: "account.application.deauthorized", data: {} }),
    ).toEqual({ kind: "deauthorized", account: "acct_123" });
  });

  it("ignores platform events and unknown types", () => {
    expect(connectEventAction({ id: "evt_2", type: "payout.paid", data: {} }).kind).toBe("ignore");
    expect(connectEventAction({ ...base, type: "customer.created", data: {} }).kind).toBe("ignore");
    expect(
      connectEventAction({
        ...base,
        type: "charge.updated",
        data: { object: { id: "ch_1", payment_intent: "pi_1", balance_transaction: null } },
      }).kind,
    ).toBe("ignore");
  });
});

describe("refunds to record", () => {
  it("records only what's new on the running total", () => {
    expect(refundStillToRecord("25.0000", [])).toBe("25.0000");
    expect(refundStillToRecord("25.0000", ["-10.0000"])).toBe("15.0000");
    expect(refundStillToRecord("25.0000", ["-10.0000", "-15.0000"])).toBe("0.0000");
  });
});
