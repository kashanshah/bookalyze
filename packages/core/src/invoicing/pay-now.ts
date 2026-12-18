import { AMOUNT_SCALE, divRound, formatDecimal, parseDecimal } from "../money";
import { FREE_PLATFORM_FEE_PERCENT } from "./plans";

/**
 * Pay now through Stripe Connect (docs/INVOICING.md §8, PR 7): the pure parts. Stripe amounts,
 * the platform fee, the signed OAuth state, a connected account's status, and what each Connect
 * webhook event means for the books. The web app does the calls and the writes.
 */

/**
 * Pay now turned off on one document (`data.payNow === false`): no Pay now button on its PDF or
 * hosted page, no "View and pay" in its emails, and its pay link refuses. On by default.
 */
export function payNowTurnedOff(data: unknown): boolean {
  return (
    typeof data === "object" && data !== null && (data as { payNow?: unknown }).payNow === false
  );
}

// ---------------------------------------------------------------------------------------------
// Stripe amounts

/** Currencies Stripe charges in whole units (no minor unit), per Stripe's currency list. */
export const STRIPE_ZERO_DECIMAL = [
  "BIF",
  "CLP",
  "DJF",
  "GNF",
  "JPY",
  "KMF",
  "KRW",
  "MGA",
  "PYG",
  "RWF",
  "UGX",
  "VND",
  "VUV",
  "XAF",
  "XOF",
  "XPF",
] as const;

/**
 * Currencies Stripe counts in thousandths; a charge must be a multiple of 10 (0.010), so the
 * last digit is always 0.
 */
export const STRIPE_THREE_DECIMAL = ["BHD", "JOD", "KWD", "OMR", "TND"] as const;

/** Decimal places in Stripe's integer amounts for a currency (2 unless listed above). */
export function stripeDecimals(currency: string): number {
  const c = currency.toUpperCase();
  if ((STRIPE_ZERO_DECIMAL as readonly string[]).includes(c)) return 0;
  if ((STRIPE_THREE_DECIMAL as readonly string[]).includes(c)) return 3;
  return 2;
}

/** The smallest step a charge can move in, in Stripe's integer units (10 for KWD and co). */
function stripeStep(currency: string): bigint {
  return (STRIPE_THREE_DECIMAL as readonly string[]).includes(currency.toUpperCase()) ? 10n : 1n;
}

/**
 * A decimal amount as Stripe's integer amount ("12.50" USD → 1250n, "1500" JPY → 1500n,
 * "5.120" KWD → 5120n). Null when it's zero or less, or can't be charged exactly (a fraction of
 * a yen, or KWD 5.124, which Stripe would need rounded): Pay now isn't offered then, rather than
 * taking a different amount than what's owed.
 */
export function toStripeAmount(amount: string, currency: string): bigint | null {
  let units: bigint;
  try {
    units = parseDecimal(amount);
  } catch {
    return null;
  }
  if (units <= 0n) return null;
  const decimals = stripeDecimals(currency);
  const per = 10n ** BigInt(AMOUNT_SCALE - decimals);
  if (units % per !== 0n) return null;
  const minor = units / per;
  if (minor % stripeStep(currency) !== 0n) return null;
  return minor;
}

/** Stripe's integer amount back to a decimal string at the amount scale (1250 USD → "12.5000"). */
export function fromStripeAmount(minor: number | bigint | string, currency: string): string {
  const units = BigInt(minor) * 10n ** BigInt(AMOUNT_SCALE - stripeDecimals(currency));
  return formatDecimal(units);
}

/** Bookalyze's share of a card payment: 1% on free invoicing, nothing with Invoicing Pro. */
export function platformFeePercent(noPlatformFee: boolean): string {
  return noPlatformFee ? "0" : FREE_PLATFORM_FEE_PERCENT;
}

/**
 * The platform fee (Checkout's `application_fee_amount`) for a charge, in Stripe's integer units:
 * `percent` of the amount, rounded half away from zero to what the currency can charge (whole
 * yen; KWD to 10 fils). Never more than the charge, never below zero.
 */
export function platformFeeAmount(chargeMinor: bigint, currency: string, percent: string): bigint {
  if (chargeMinor <= 0n) return 0n;
  const pct = parseDecimal(percent);
  if (pct <= 0n) return 0n;
  const step = stripeStep(currency);
  // chargeMinor × pct / (100 × 10^AMOUNT_SCALE), rounded once to the currency's step.
  const fee = divRound(chargeMinor * pct, 100n * 10n ** BigInt(AMOUNT_SCALE) * step) * step;
  return fee > chargeMinor ? chargeMinor : fee;
}

// ---------------------------------------------------------------------------------------------
// The OAuth state: who started connecting, signed, short-lived

export type ConnectState = {
  orgId: string;
  userId: string;
  /** The company's slug, to send the person back to its settings. */
  slug: string;
  /** Random, also kept in a cookie on the browser that started: ties the answer to it. */
  nonce: string;
  /** Unix seconds after which the state is refused. */
  exp: number;
};

/** How long someone has to finish on Stripe's side. */
export const CONNECT_STATE_SECONDS = 30 * 60;

const b64url = {
  encode(text: string): string {
    const bytes = new TextEncoder().encode(text);
    let bin = "";
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  },
  decode(text: string): string | null {
    if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
    try {
      const bin = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
      return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    } catch {
      return null;
    }
  },
};

/** Compares two strings in time that depends only on their length. */
export function sameString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * The `state` for Stripe's consent page: the payload, base64url, then its MAC (`sign`, an
 * HMAC with a server secret the caller supplies). Nothing secret is in it.
 */
export function encodeConnectState(state: ConnectState, sign: (payload: string) => string) {
  const payload = b64url.encode(JSON.stringify(state));
  return `${payload}.${sign(payload)}`;
}

/**
 * The state Stripe sent back, if it's ours, unaltered, unexpired and for the browser holding
 * `nonce` (the cookie). Null otherwise.
 */
export function decodeConnectState(
  value: string | null | undefined,
  sign: (payload: string) => string,
  opts: { nonce: string | null | undefined; now?: number },
): ConnectState | null {
  if (!value || value.length > 2048) return null;
  const [payload, mac, extra] = value.split(".");
  if (!payload || !mac || extra !== undefined) return null;
  if (!sameString(mac, sign(payload))) return null;
  const json = b64url.decode(payload);
  if (!json) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  const s = parsed as Partial<ConnectState>;
  if (
    typeof s.orgId !== "string" ||
    typeof s.userId !== "string" ||
    typeof s.slug !== "string" ||
    typeof s.nonce !== "string" ||
    typeof s.exp !== "number"
  ) {
    return null;
  }
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  if (s.exp < now) return null;
  if (!opts.nonce || !sameString(s.nonce, opts.nonce)) return null;
  return s as ConnectState;
}

// ---------------------------------------------------------------------------------------------
// A connected account

/** What the settings screen shows about a connected account, saved with the settings. */
export type ConnectAccountSnapshot = {
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
  /** Stripe's requirement keys still due now or past due ("individual.verification.document"…). */
  requirementsDue: string[];
  /** Stripe's reason when charges are off ("requirements.past_due"…), or null. */
  disabledReason: string | null;
  country: string | null;
  defaultCurrency: string | null;
  name: string | null;
  email: string | null;
  /** ISO time it was last read from Stripe. */
  checkedAt: string;
};

/** `active` takes payments; `restricted` needs something before it can again; `pending` is new. */
export type ConnectStatus = "pending" | "active" | "restricted";

export function connectStatus(
  s: Pick<ConnectAccountSnapshot, "chargesEnabled" | "detailsSubmitted">,
): ConnectStatus {
  if (s.chargesEnabled) return "active";
  return s.detailsSubmitted ? "restricted" : "pending";
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

/** A Stripe Account object as the snapshot the app keeps. */
export function accountSnapshot(account: unknown, checkedAt: Date): ConnectAccountSnapshot {
  const a = obj(account);
  const req = obj(a.requirements);
  const profile = obj(a.business_profile);
  const dashboard = obj(obj(a.settings).dashboard);
  return {
    chargesEnabled: a.charges_enabled === true,
    payoutsEnabled: a.payouts_enabled === true,
    detailsSubmitted: a.details_submitted === true,
    requirementsDue: [...new Set([...strings(req.past_due), ...strings(req.currently_due)])],
    disabledReason: str(req.disabled_reason),
    country: str(a.country),
    defaultCurrency: str(a.default_currency)?.toUpperCase() ?? null,
    name: str(dashboard.display_name) ?? str(profile.name),
    email: str(a.email),
    checkedAt: checkedAt.toISOString(),
  };
}

/** Plain words for the requirement keys Stripe lists, for the settings screen. */
export function requirementLabel(key: string): string {
  const k = key.toLowerCase();
  if (k.includes("external_account")) return "A bank account for payouts";
  if (k.includes("verification.document")) return "An identity document";
  if (k.includes("tos_acceptance")) return "Accepting Stripe's terms";
  if (k.includes("business_profile")) return "Your business details";
  if (k.includes("representative") || k.includes("individual") || k.includes("person")) {
    return "Details about you";
  }
  if (k.includes("company")) return "Company details";
  return "More details";
}

// ---------------------------------------------------------------------------------------------
// Connect webhook events → what to do

export type PayNowMetadata = {
  orgId: string | null;
  documentId: string | null;
  token: string | null;
  /** Who made the payment: `PAY_NOW_SOURCE` for Pay now's own Checkout. */
  source: string | null;
  /** A subscription's schedule, when the payment is one of its invoices. */
  profileId: string | null;
  /** `start` (the customer subscribed and the card is to be kept) or `renewal`. */
  subscription: string | null;
  /** The terms the customer agreed to when subscribing. */
  consent: string | null;
};

/** The marker Pay now puts in its Checkout's metadata (and so on the PaymentIntent). */
export const PAY_NOW_SOURCE = "bookalyze_pay_now";

/**
 * Whether a payment's metadata is Pay now's own: our marker, a company and a document. Anything
 * else on the connected account (a charge the company made elsewhere that happens to name a
 * document) is never recorded.
 */
export function isPayNowMetadata(meta: PayNowMetadata): boolean {
  return meta.source === PAY_NOW_SOURCE && Boolean(meta.orgId) && Boolean(meta.documentId);
}

export type ConnectAction =
  /** Money arrived for a document (Checkout paid, or its PaymentIntent succeeded). */
  | {
      kind: "paid";
      account: string;
      paymentIntentId: string;
      checkoutSessionId: string | null;
      chargeId: string | null;
      amountMinor: bigint;
      currency: string;
      /** Unix seconds Stripe made the event. */
      at: number;
      meta: PayNowMetadata;
    }
  /** A charge changed; its balance transaction (and so the fee) may be known now. */
  | { kind: "charge_updated"; account: string; chargeId: string; paymentIntentId: string }
  /** `amountRefundedMinor` is the charge's running total refunded, not this refund alone. */
  | {
      kind: "refunded";
      account: string;
      chargeId: string;
      paymentIntentId: string;
      amountRefundedMinor: bigint;
      currency: string;
      at: number;
    }
  | {
      kind: "dispute";
      account: string;
      disputeId: string;
      chargeId: string | null;
      paymentIntentId: string | null;
      amountMinor: bigint;
      currency: string;
      reason: string | null;
      at: number;
    }
  | { kind: "account_updated"; account: string; snapshot: ConnectAccountSnapshot }
  | { kind: "deauthorized"; account: string }
  | {
      kind: "payout";
      account: string;
      payoutId: string;
      amountMinor: bigint;
      currency: string;
      /** The day the money is due in the bank (Stripe's arrival_date), YYYY-MM-DD in UTC. */
      arrivalDate: string;
      status: "paid" | "failed" | "canceled";
    }
  | { kind: "ignore"; reason: string };

/** Unix seconds as a UTC calendar day. */
export function unixDay(seconds: number): string {
  return new Date(seconds * 1000).toISOString().slice(0, 10);
}

function metadataOf(v: unknown): PayNowMetadata {
  const m = obj(v);
  return {
    orgId: str(m.organization_id),
    documentId: str(m.document_id),
    token: str(m.document_token),
    source: str(m.source),
    profileId: str(m.recurring_profile_id),
    subscription: str(m.subscription),
    consent: str(m.consent),
  };
}

const idOf = (v: unknown): string | null => str(v) ?? str(obj(v).id);

const minor = (v: unknown): bigint | null =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? BigInt(v) : null;

/**
 * What a Connect webhook event asks of the app. Pure: it reads only the event. Anything that
 * isn't a Pay now payment (no document metadata), or that the app doesn't act on, is `ignore`.
 */
export function connectEventAction(event: unknown): ConnectAction {
  const e = obj(event);
  const type = str(e.type) ?? "";
  const account = str(e.account);
  const o = obj(obj(e.data).object);
  const at = typeof e.created === "number" ? e.created : 0;
  if (!account) return { kind: "ignore", reason: "not a connected account's event" };
  switch (type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      if (o.mode !== "payment") return { kind: "ignore", reason: "not a payment" };
      if (o.payment_status !== "paid") return { kind: "ignore", reason: "not paid yet" };
      const pi = idOf(o.payment_intent);
      const amount = minor(o.amount_total);
      const currency = str(o.currency);
      const meta = metadataOf(o.metadata);
      if (!pi || amount === null || !currency) return { kind: "ignore", reason: "incomplete" };
      if (!isPayNowMetadata(meta)) return { kind: "ignore", reason: "not a Pay now payment" };
      return {
        kind: "paid",
        account,
        paymentIntentId: pi,
        checkoutSessionId: str(o.id),
        chargeId: null,
        amountMinor: amount,
        currency: currency.toUpperCase(),
        at,
        meta,
      };
    }
    case "payment_intent.succeeded": {
      const pi = str(o.id);
      const amount = minor(o.amount_received);
      const currency = str(o.currency);
      const meta = metadataOf(o.metadata);
      if (!pi || amount === null || !currency) return { kind: "ignore", reason: "incomplete" };
      if (!isPayNowMetadata(meta)) return { kind: "ignore", reason: "not a Pay now payment" };
      return {
        kind: "paid",
        account,
        paymentIntentId: pi,
        checkoutSessionId: null,
        chargeId: idOf(o.latest_charge),
        amountMinor: amount,
        currency: currency.toUpperCase(),
        at,
        meta,
      };
    }
    case "charge.updated":
    case "charge.succeeded": {
      const charge = str(o.id);
      const pi = idOf(o.payment_intent);
      if (!charge || !pi || !o.balance_transaction) {
        return { kind: "ignore", reason: "no balance transaction yet" };
      }
      return { kind: "charge_updated", account, chargeId: charge, paymentIntentId: pi };
    }
    case "charge.refunded": {
      const charge = str(o.id);
      const pi = idOf(o.payment_intent);
      const refunded = minor(o.amount_refunded);
      const currency = str(o.currency);
      if (!charge || !pi || refunded === null || !currency) {
        return { kind: "ignore", reason: "incomplete" };
      }
      return {
        kind: "refunded",
        account,
        chargeId: charge,
        paymentIntentId: pi,
        amountRefundedMinor: refunded,
        currency: currency.toUpperCase(),
        at,
      };
    }
    case "charge.dispute.created": {
      const id = str(o.id);
      const amount = minor(o.amount);
      const currency = str(o.currency);
      if (!id || amount === null || !currency) return { kind: "ignore", reason: "incomplete" };
      return {
        kind: "dispute",
        account,
        disputeId: id,
        chargeId: idOf(o.charge),
        paymentIntentId: idOf(o.payment_intent),
        amountMinor: amount,
        currency: currency.toUpperCase(),
        reason: str(o.reason),
        at,
      };
    }
    case "account.updated":
      return {
        kind: "account_updated",
        account,
        snapshot: accountSnapshot(o, new Date((at || Date.now() / 1000) * 1000)),
      };
    case "account.application.deauthorized":
      return { kind: "deauthorized", account };
    case "payout.paid":
    case "payout.failed":
    case "payout.canceled": {
      const id = str(o.id);
      const amount =
        typeof o.amount === "number" && Number.isSafeInteger(o.amount) ? o.amount : null;
      const currency = str(o.currency);
      const arrival = typeof o.arrival_date === "number" ? o.arrival_date : null;
      if (!id || amount === null || !currency || arrival === null) {
        return { kind: "ignore", reason: "incomplete" };
      }
      return {
        kind: "payout",
        account,
        payoutId: id,
        amountMinor: BigInt(amount),
        currency: currency.toUpperCase(),
        arrivalDate: unixDay(arrival),
        status: type === "payout.paid" ? "paid" : type === "payout.failed" ? "failed" : "canceled",
      };
    }
    default:
      return { kind: "ignore", reason: `not handled: ${type || "unknown"}` };
  }
}

/** The events the Connect webhook endpoint should send (the owner adds them in Stripe). */
export const CONNECT_WEBHOOK_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "payment_intent.succeeded",
  "charge.updated",
  "charge.refunded",
  "charge.dispute.created",
  "account.updated",
  "account.application.deauthorized",
  "payout.paid",
  "payout.failed",
] as const;

/**
 * What's still to refund on a payment: the charge's running refunded total less what's already
 * recorded as refunds (positive amounts at the amount scale). Zero or less means nothing new.
 */
export function refundStillToRecord(
  amountRefunded: string,
  alreadyRecorded: readonly string[],
): string {
  const done = alreadyRecorded.reduce((s, v) => {
    const u = parseDecimal(v);
    return s + (u < 0n ? -u : u);
  }, 0n);
  return formatDecimal(parseDecimal(amountRefunded) - done);
}
