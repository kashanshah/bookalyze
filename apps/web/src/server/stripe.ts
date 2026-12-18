import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { stripeKeysPair } from "@bookalyze/core";
import { env } from "./env";
import { logError, logInfo, logWarn } from "./log";

/**
 * Stripe's REST API, the few calls billing needs (no SDK). Test mode unless the owner has set
 * STRIPE_LIVE=true; tests point STRIPE_API_URL at a stand-in.
 */

export class StripeError extends Error {
  /** Stripe's HTTP status when it answered and refused; none when it couldn't be reached. */
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/** The secret key, or null when billing is off (none set, or a live key without STRIPE_LIVE). */
export function stripeKey(): string | null {
  const { STRIPE_SECRET_KEY: key, STRIPE_LIVE } = env();
  if (!key) return null;
  if (/^(sk|rk)_live_/.test(key) && !STRIPE_LIVE) {
    logError(
      "stripe.live_key_refused",
      new Error("A live Stripe key is set without STRIPE_LIVE=true"),
    );
    return null;
  }
  return key;
}

/**
 * Whether Bookalyze talks to Stripe in live mode: a live key (allowed by STRIPE_LIVE). A connected
 * account is used in the mode of the key, and Stripe's Account object doesn't say which.
 */
export function stripeLiveMode(): boolean {
  return /^(sk|rk)_live_/.test(stripeKey() ?? "");
}

export function stripeConfigured(): boolean {
  return Boolean(stripeKey());
}

/**
 * The publishable key for the card form on our own page, or null for Stripe's hosted page: when
 * none is set, when it isn't the secret key's mode, or when tests use the stand-in.
 */
export function stripePublishableKey(): string | null {
  const secret = stripeKey();
  const { STRIPE_PUBLISHABLE_KEY: key, STRIPE_API_URL } = env();
  if (!secret || !key || STRIPE_API_URL) return null;
  if (!stripeKeysPair(secret, key)) {
    logError(
      "stripe.publishable_key_mismatch",
      new Error("STRIPE_PUBLISHABLE_KEY isn't the same mode as STRIPE_SECRET_KEY"),
    );
    return null;
  }
  return key;
}

/** Stripe's form encoding: nested keys as a[b][0]=c. */
export function formEncode(value: unknown, prefix = "", out = new URLSearchParams()) {
  if (value === undefined || value === null) return out;
  if (Array.isArray(value)) {
    for (const [i, v] of value.entries()) formEncode(v, `${prefix}[${i}]`, out);
  } else if (typeof value === "object") {
    for (const [k, v] of Object.entries(value)) formEncode(v, prefix ? `${prefix}[${k}]` : k, out);
  } else {
    out.append(prefix, String(value));
  }
  return out;
}

async function call<T>(
  method: "GET" | "POST" | "DELETE",
  path: string,
  params?: unknown,
  /** Pins Stripe's API version for this call; otherwise the account's default applies. */
  version?: string,
  /** A connected account to act on (Stripe Connect's Stripe-Account header). */
  account?: string,
  /** Stripe's Idempotency-Key: a repeated POST with the same key returns the first result. */
  idempotencyKey?: string,
): Promise<T> {
  const key = stripeKey();
  if (!key) throw new StripeError("Billing isn't set up yet.");
  const base = env().STRIPE_API_URL ?? "https://api.stripe.com";
  const body = params ? formEncode(params).toString() : undefined;
  const url = method === "GET" && body ? `${base}${path}?${body}` : `${base}${path}`;
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      ...(version ? { "Stripe-Version": version } : {}),
      ...(account ? { "Stripe-Account": account } : {}),
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      ...(method === "POST" ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    body: method === "POST" ? body : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  }).catch((error: unknown) => {
    logError("stripe.unreachable", error, { path, account });
    throw new StripeError("Stripe couldn't be reached. Try again in a minute.");
  });
  const json = (await response.json().catch(() => null)) as
    | (T & { error?: { message?: string; type?: string } })
    | null;
  if (!response.ok || !json) {
    logError("stripe.failed", new Error(json?.error?.message ?? `HTTP ${response.status}`), {
      path,
      account,
      status: response.status,
      stripeError: json?.error?.type,
    });
    throw new StripeError(
      "Stripe didn't accept that. Try again, or contact support.",
      response.status,
    );
  }
  return json;
}

export type StripePrice = { id: string; lookup_key: string | null; unit_amount: number | null };

/** Prices by lookup key ("seller_month"…), as set up in Stripe's dashboard. */
export async function pricesByLookupKey(keys: string[]): Promise<Map<string, StripePrice>> {
  const result = await call<{ data: StripePrice[] }>("GET", "/v1/prices", {
    lookup_keys: keys,
    active: true,
    limit: 20,
  });
  return new Map(result.data.filter((p) => p.lookup_key).map((p) => [p.lookup_key as string, p]));
}

export async function createCustomer(input: { name: string; email: string; orgId: string }) {
  return call<{ id: string }>("POST", "/v1/customers", {
    name: input.name,
    email: input.email,
    metadata: { organization_id: input.orgId },
  });
}

/**
 * Checkout's look for the app's light or dark theme, on Stripe's own page and the full embedded
 * page (the embedded form is styled in the browser instead): the card colour behind it, the brand
 * button and rounded corners. Stripe keeps the card panel itself white on those pages.
 * Hex versions of `--card` and `--primary` in globals.css (Checkout takes hex only); Geist isn't
 * one of Checkout's fonts, so Inter, the closest. Stripe picks readable text colours itself.
 */
export const CHECKOUT_BRANDING = {
  light: { background_color: "#ffffff", button_color: "#4c55ca" },
  dark: { background_color: "#16171e", button_color: "#7e8ef4" },
} as const;

export type CheckoutTheme = keyof typeof CHECKOUT_BRANDING;

/**
 * Stripe's embedded form (`ui_mode: "form"`, from API "dahlia"): only the payment part of
 * Checkout, drawn by Stripe.js "endive" in the app's colours under our own plan summary
 * (embedded-checkout.tsx). Stripe still treats the form as a beta for some accounts, so when it
 * refuses one, the session is made as the full embedded page instead, as before.
 */
const FORM_CHECKOUT_VERSION = "2026-09-30.endive";
/** The full embedded page ("ui_mode: embedded", Stripe.js "basil"): the fallback. */
const EMBEDDED_PAGE_VERSION = "2025-03-31.basil";

/** Set once Stripe refuses the form, so this server stops asking until it restarts. */
let formRefused = false;

/** Where the card is taken: Stripe's embedded form, its full embedded page, or its own page. */
export type CheckoutUi = "form" | "page" | "hosted";

export async function createCheckoutSession(input: {
  customerId: string;
  orgId: string;
  priceIds: string[];
  /** Unix seconds: no charge before then (chosen during early access). */
  trialEnd?: number | null;
  /**
   * "always" takes the card now (a paid package, even with a trial); "if_required" asks for none
   * when nothing is due (free invoicing's $0 price). `checkoutTerms` in core decides.
   */
  paymentMethodCollection: "always" | "if_required";
  /** A free subscription this one replaces: cancelled once this one starts (billing-webhook). */
  replacesSubscriptionId?: string | null;
  /** The upgrade prompt that led here (a Books Pro feature), kept for the `plan_upgraded` event. */
  upgradeFrom?: string | null;
  /** The app's theme where the form opens, so Checkout matches it. */
  theme?: CheckoutTheme;
  /**
   * On our page (Stripe's embedded form, returns a client secret) or on Stripe's (returns a URL).
   * Embedded has no cancel button: people just choose another plan.
   */
  page:
    | { embedded: true; returnUrl: string }
    | { embedded: false; successUrl: string; cancelUrl: string };
}): Promise<{ id: string; url: string | null; client_secret: string | null; ui: CheckoutUi }> {
  type Session = { id: string; url: string | null; client_secret: string | null };
  const subscriptionData = {
    metadata: {
      organization_id: input.orgId,
      ...(input.replacesSubscriptionId
        ? { replaces_subscription: input.replacesSubscriptionId }
        : {}),
      ...(input.upgradeFrom ? { upgrade_from: input.upgradeFrom } : {}),
    },
    ...(input.trialEnd ? { trial_end: input.trialEnd } : {}),
  };
  const params = {
    mode: "subscription",
    customer: input.customerId,
    client_reference_id: input.orgId,
    line_items: input.priceIds.map((price) => ({ price, quantity: 1 })),
    payment_method_collection: input.paymentMethodCollection,
    metadata: { organization_id: input.orgId },
    subscription_data: subscriptionData,
  };
  // Stripe fills in the session; the app doesn't need it, but Stripe wants the placeholder.
  const returnUrl = input.page.embedded
    ? `${input.page.returnUrl}${input.page.returnUrl.includes("?") ? "&" : "?"}session_id={CHECKOUT_SESSION_ID}`
    : null;

  if (input.page.embedded && !formRefused) {
    try {
      const session = await call<Session>(
        "POST",
        "/v1/checkout/sessions",
        {
          ...params,
          // Billed like the subscriptions made before the form (newer APIs default to flexible).
          subscription_data: { ...subscriptionData, billing_mode: { type: "classic" } },
          ui_mode: "form",
          return_url: returnUrl,
        },
        FORM_CHECKOUT_VERSION,
      );
      return { ...session, ui: "form" };
    } catch (error) {
      // Refused (a 4xx: not enabled for the account): the full page below. Anything else stops.
      if (!(error instanceof StripeError) || !error.status || error.status >= 500) throw error;
      formRefused = true;
      logWarn("stripe.checkout_form_refused", { status: error.status });
    }
  }

  const where = input.page.embedded
    ? { ui_mode: "embedded", return_url: returnUrl }
    : { success_url: input.page.successUrl, cancel_url: input.page.cancelUrl };
  const ui: CheckoutUi = input.page.embedded ? "page" : "hosted";
  const version = input.page.embedded ? EMBEDDED_PAGE_VERSION : undefined;
  const pageParams = { ...params, ...where };
  if (!input.theme) {
    const session = await call<Session>("POST", "/v1/checkout/sessions", pageParams, version);
    return { ...session, ui };
  }
  const branding = {
    ...CHECKOUT_BRANDING[input.theme],
    border_style: "rounded",
    font_family: "inter",
  };
  try {
    const session = await call<Session>(
      "POST",
      "/v1/checkout/sessions",
      { ...pageParams, branding_settings: branding },
      version,
    );
    return { ...session, ui };
  } catch (error) {
    // Looks are never worth a failed payment: without them, Checkout uses the dashboard's.
    if (!(error instanceof StripeError)) throw error;
    logWarn("stripe.branding_rejected", { theme: input.theme });
    const session = await call<Session>("POST", "/v1/checkout/sessions", pageParams, version);
    return { ...session, ui };
  }
}

export async function createPortalSession(input: { customerId: string; returnUrl: string }) {
  return call<{ url: string }>("POST", "/v1/billing_portal/sessions", {
    customer: input.customerId,
    return_url: input.returnUrl,
  });
}

export type StripeSubscription = {
  id: string;
  customer: string;
  status: string;
  cancel_at_period_end: boolean;
  current_period_end?: number | null;
  metadata?: Record<string, string>;
  items: {
    data: {
      id: string;
      current_period_end?: number | null;
      price: { id: string; lookup_key: string | null; recurring?: { interval?: string } | null };
    }[];
  };
};

export async function getSubscription(id: string) {
  return call<StripeSubscription>("GET", `/v1/subscriptions/${encodeURIComponent(id)}`);
}

/**
 * Starts a subscription without Checkout: free invoicing's $0 price needs no card and no
 * payment page, so it is created straight away.
 */
export async function createSubscription(input: {
  customerId: string;
  orgId: string;
  priceIds: readonly string[];
  idempotencyKey: string;
}) {
  return call<StripeSubscription>(
    "POST",
    "/v1/subscriptions",
    {
      customer: input.customerId,
      items: input.priceIds.map((price) => ({ price, quantity: 1 })),
      metadata: { organization_id: input.orgId },
    },
    undefined,
    undefined,
    input.idempotencyKey,
  );
}

/**
 * Changes a subscription's prices in place (the plan picker, once a company has a plan): items
 * whose price stays are kept, the rest are removed and the new prices added, in one call. Stripe
 * prorates the difference; a payment it can't take refuses the change rather than half-making it.
 */
export async function changeSubscriptionPrices(input: {
  subscription: StripeSubscription;
  priceIds: readonly string[];
  idempotencyKey: string;
}) {
  const keep = new Set(input.priceIds);
  const current = input.subscription.items.data;
  const stays = new Set(current.filter((i) => keep.has(i.price.id)).map((i) => i.price.id));
  const items = [
    ...current.filter((i) => !keep.has(i.price.id)).map((i) => ({ id: i.id, deleted: true })),
    ...input.priceIds.filter((id) => !stays.has(id)).map((price) => ({ price, quantity: 1 })),
  ];
  return call<StripeSubscription>(
    "POST",
    `/v1/subscriptions/${encodeURIComponent(input.subscription.id)}`,
    {
      items,
      proration_behavior: "create_prorations",
      payment_behavior: "error_if_incomplete",
      cancel_at_period_end: false,
    },
    undefined,
    undefined,
    input.idempotencyKey,
  );
}

/** A customer's subscriptions, newest first (every status). */
export async function listSubscriptions(customerId: string) {
  const result = await call<{ data: StripeSubscription[] }>("GET", "/v1/subscriptions", {
    customer: customerId,
    status: "all",
    limit: 10,
  });
  return result.data;
}

/** Cancels a subscription now, e.g. free invoicing once a paid plan replaces it. */
export async function cancelSubscription(id: string) {
  return call<StripeSubscription>("DELETE", `/v1/subscriptions/${encodeURIComponent(id)}`);
}

export type StripeInvoice = {
  id: string;
  number: string | null;
  status: string | null;
  total: number;
  currency: string;
  created: number;
  hosted_invoice_url: string | null;
};

export async function listInvoices(customerId: string) {
  const result = await call<{ data: StripeInvoice[] }>("GET", "/v1/invoices", {
    customer: customerId,
    limit: 12,
  });
  return result.data;
}

/**
 * Checks the Stripe-Signature header: "t=…,v1=…", HMAC-SHA256 of "t.body" with the webhook
 * secret, within five minutes.
 */
export function verifyStripeSignature(
  secret: string,
  header: string | null,
  body: string,
  now = Date.now(),
): boolean {
  if (!header) return false;
  const parts = header.split(",").map((p) => p.trim().split("="));
  const t = parts.find(([k]) => k === "t")?.[1];
  const signatures = parts.filter(([k]) => k === "v1").map(([, v]) => v ?? "");
  const seconds = Number(t);
  if (!t || !Number.isFinite(seconds) || Math.abs(now / 1000 - seconds) > 300) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${body}`).digest();
  return signatures.some((sig) => {
    const given = Buffer.from(sig, "hex");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

// ---------------------------------------------------------------------------------------------
// Stripe Connect (Invoicing's Pay now): calls on a company's own connected account

/** Pins the API version Connect calls are written against, whatever the account's default. */
const CONNECT_VERSION = "2025-03-31.basil";

export type StripeAccount = Record<string, unknown> & { id: string };

/** A connected account, as Stripe sees it now. */
export async function getConnectedAccount(account: string) {
  return call<StripeAccount>(
    "GET",
    `/v1/accounts/${encodeURIComponent(account)}`,
    undefined,
    CONNECT_VERSION,
  );
}

/**
 * Where a Pay now card is taken: our own form on the document's page (Stripe Elements on a
 * `ui_mode: "elements"` session), Stripe's full embedded page, or Stripe's own page.
 */
export type ConnectCheckoutUi = "elements" | "page" | "hosted";

/** Set once Stripe refuses the embedded form for connected accounts: the full page from then on. */
let connectFormRefused = false;

type ConnectSessionJson = {
  id?: string;
  url?: string | null;
  client_secret?: string | null;
  error?: { message?: string; type?: string; code?: string; param?: string };
};

/** Options that only shape the form: dropped and tried again if Stripe doesn't know one. */
const COSMETIC_PARAMS = ["wallet_options"];

async function postConnectSession(
  account: string,
  params: Record<string, unknown>,
  version: string,
  idempotencyKey: string,
): Promise<{ ok: boolean; status: number; json: ConnectSessionJson | null }> {
  const key = stripeKey();
  if (!key) throw new StripeError("Pay now isn't set up yet.");
  const base = env().STRIPE_API_URL ?? "https://api.stripe.com";
  const send = async (body: Record<string, unknown>, idem: string) => {
    const response = await fetch(`${base}/v1/checkout/sessions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Stripe-Version": version,
        "Stripe-Account": account,
        "Idempotency-Key": idem,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: formEncode(body).toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    }).catch((error: unknown) => {
      logError("stripe.unreachable", error, { path: "/v1/checkout/sessions", account });
      throw new StripeError("Stripe couldn't be reached. Try again in a minute.");
    });
    const json = (await response.json().catch(() => null)) as ConnectSessionJson | null;
    return { ok: response.ok, status: response.status, json };
  };
  const first = await send(params, idempotencyKey);
  const param = first.json?.error?.param ?? "";
  if (first.ok || first.status !== 400 || !COSMETIC_PARAMS.some((p) => param.startsWith(p))) {
    return first;
  }
  // An option this API version doesn't know: the payment matters more than the looks.
  logWarn("stripe.checkout_option_refused", { account, param });
  const plain = Object.fromEntries(
    Object.entries(params).filter(([k]) => !COSMETIC_PARAMS.includes(k)),
  );
  return send(plain, `${idempotencyKey}:plain`);
}

/**
 * Checkout on the connected account (a direct charge): one line for what's owed, the platform
 * fee as `application_fee_amount`, our metadata on both the session and its PaymentIntent.
 *
 * On the document's page it's our own form (`ui_mode: "elements"`: Stripe's wallet buttons and
 * card fields in our layout and colours, Stripe.js "endive", pay-now-form.tsx); if Stripe refuses
 * that for the account, its full embedded page. Cards only, with Apple Pay and Google Pay: no Link button or
 * "save my information" sign-up, and an address only when the card needs one. The
 * customer may pay in their own currency (Stripe's Adaptive Pricing, if the account has it on);
 * the session, its events and the payout stay in the document's currency.
 */
export async function createConnectCheckoutSession(input: {
  account: string;
  currency: string;
  amountMinor: bigint;
  applicationFeeMinor: bigint;
  productName: string;
  description: string | null;
  customerEmail: string | null;
  metadata: Record<string, string>;
  /**
   * A subscription's payment: the card is kept on the connected account for the next invoices
   * (`setup_future_usage: off_session`), on the customer it already has there or a new one.
   * `terms` is what the customer agreed to, shown again above Stripe's own Pay button.
   */
  saveCard?: { customer: string | null; terms: string };
  /** On the document's own page (returns a client secret), or on Stripe's (returns a URL). */
  page:
    | { embedded: true; returnUrl: string }
    | { embedded: false; successUrl: string; cancelUrl: string };
  /** Repeat clicks within a few minutes get the same session. */
  idempotencyKey: string;
}): Promise<{
  id: string;
  url: string | null;
  clientSecret: string | null;
  ui: ConnectCheckoutUi;
}> {
  const base: Record<string, unknown> = {
    mode: "payment",
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: input.currency.toLowerCase(),
          unit_amount: input.amountMinor.toString(),
          product_data: {
            name: input.productName,
            ...(input.description ? { description: input.description } : {}),
          },
        },
      },
    ],
    ...(input.saveCard?.customer
      ? { customer: input.saveCard.customer }
      : {
          ...(input.customerEmail ? { customer_email: input.customerEmail } : {}),
          ...(input.saveCard ? { customer_creation: "always" } : {}),
        }),
    payment_intent_data: {
      ...(input.applicationFeeMinor > 0n
        ? { application_fee_amount: input.applicationFeeMinor.toString() }
        : {}),
      ...(input.saveCard ? { setup_future_usage: "off_session" } : {}),
      description: input.productName,
      metadata: input.metadata,
    },
    metadata: input.metadata,
    billing_address_collection: "auto",
    wallet_options: { link: { display: "never" } },
    // On the same 5-minute grid as the idempotency key: a repeat click inside it sends the same
    // parameters, so Stripe hands back the same session instead of refusing the key.
    expires_at: Math.floor(Date.now() / 300_000) * 300 + 65 * 60,
  };

  let result: Awaited<ReturnType<typeof postConnectSession>> | null = null;
  let ui: ConnectCheckoutUi = input.page.embedded ? "elements" : "hosted";
  if (input.page.embedded && !connectFormRefused) {
    result = await postConnectSession(
      input.account,
      {
        ...base,
        // Renamed in the newer API the form needs (`payment_method_types` is refused there).
        allowed_payment_method_types: ["card"],
        ui_mode: "elements",
        return_url: input.page.returnUrl,
      },
      FORM_CHECKOUT_VERSION,
      `${input.idempotencyKey}:elements`,
    );
    if (!result.ok && result.status >= 400 && result.status < 500) {
      const param = result.json?.error?.param ?? "";
      // Not this account's fault (an amount Stripe won't take) stops below with its message.
      if (result.json?.error?.code !== "amount_too_small" && !param.startsWith("line_items")) {
        if (param === "ui_mode") connectFormRefused = true;
        logWarn("stripe.connect_form_refused", {
          account: input.account,
          param,
          code: result.json?.error?.code ?? result.json?.error?.type,
          message: result.json?.error?.message,
        });
        result = null;
      }
    }
  }
  if (!result) {
    ui = input.page.embedded ? "page" : "hosted";
    result = await postConnectSession(
      input.account,
      {
        ...base,
        payment_method_types: ["card"],
        // Stripe's own page shows the terms above its Pay button (our form shows them itself).
        ...(input.saveCard
          ? { custom_text: { submit: { message: input.saveCard.terms.slice(0, 1200) } } }
          : {}),
        ...(input.page.embedded
          ? { ui_mode: "embedded", return_url: input.page.returnUrl }
          : { success_url: input.page.successUrl, cancel_url: input.page.cancelUrl }),
      },
      CONNECT_VERSION,
      `${input.idempotencyKey}:${ui}`,
    );
  }

  const { json } = result;
  if (!result.ok || !(input.page.embedded ? json?.client_secret : json?.url)) {
    logError("stripe.checkout_failed", new Error(json?.error?.message ?? `HTTP ${result.status}`), {
      account: input.account,
      status: result.status,
      stripeError: json?.error?.code ?? json?.error?.type,
      param: json?.error?.param,
    });
    throw new StripeError(
      json?.error?.code === "amount_too_small"
        ? "This amount is below the smallest card payment Stripe takes."
        : json?.error?.param === "line_items[0][price_data][currency]"
          ? "Card payments aren't available in this currency."
          : "Payment couldn't be started. Try again in a minute.",
    );
  }
  return {
    id: json?.id ?? "",
    url: json?.url ?? null,
    clientSecret: json?.client_secret ?? null,
    ui,
  };
}

export type StripeBalanceTransaction = {
  id: string;
  amount: number;
  fee: number;
  currency: string;
  fee_details?: { amount: number; currency: string; type: string }[];
};

export type StripeChargeWithFee = {
  id: string;
  payment_intent: string | null;
  balance_transaction: StripeBalanceTransaction | string | null;
};

/**
 * Registers our domain on a connected account, so Apple Pay (and Google Pay) show in the card
 * form on the document page: Stripe asks each account that takes the payment to list the
 * domains its embedded form runs on. Already listed is fine.
 */
export async function registerConnectedPaymentDomain(account: string, domain: string) {
  try {
    await call(
      "POST",
      "/v1/payment_method_domains",
      { domain_name: domain },
      CONNECT_VERSION,
      account,
    );
  } catch (error) {
    if (error instanceof StripeError && error.status && error.status < 500) {
      logInfo("stripe_connect.domain_not_added", { account, domain, status: error.status });
      return;
    }
    throw error;
  }
}

/** A charge on a connected account, with its balance transaction (the fees) when known. */
export async function getConnectedCharge(account: string, chargeId: string) {
  return call<StripeChargeWithFee>(
    "GET",
    `/v1/charges/${encodeURIComponent(chargeId)}`,
    { expand: ["balance_transaction"] },
    CONNECT_VERSION,
    account,
  );
}

/** A PaymentIntent on a connected account, with its latest charge. */
export async function getConnectedPaymentIntent(account: string, paymentIntentId: string) {
  return call<{ id: string; latest_charge: StripeChargeWithFee | string | null }>(
    "GET",
    `/v1/payment_intents/${encodeURIComponent(paymentIntentId)}`,
    { expand: ["latest_charge.balance_transaction"] },
    CONNECT_VERSION,
    account,
  );
}

/** The card a PaymentIntent was paid with, and the customer it's kept on (for subscriptions). */
export async function getConnectedPaymentCard(account: string, paymentIntentId: string) {
  const pi = await call<{
    id: string;
    customer: string | { id: string } | null;
    payment_method: {
      id: string;
      customer?: string | { id: string } | null;
      card?: { brand?: string; last4?: string } | null;
    } | null;
  }>(
    "GET",
    `/v1/payment_intents/${encodeURIComponent(paymentIntentId)}`,
    { expand: ["payment_method"] },
    CONNECT_VERSION,
    account,
  );
  const idOf = (v: string | { id: string } | null | undefined) =>
    typeof v === "string" ? v : (v?.id ?? null);
  const pm = pi.payment_method;
  return {
    customer: idOf(pi.customer) ?? idOf(pm?.customer),
    paymentMethod: pm?.id ?? null,
    brand: pm?.card?.brand ?? null,
    last4: pm?.card?.last4 ?? null,
  };
}

export type SavedCardCharge =
  | { status: "succeeded" | "processing"; paymentIntentId: string }
  | { status: "failed"; paymentIntentId: string | null; message: string; code: string | null };

/**
 * Charges a subscription's saved card for one invoice, while the customer is away
 * (`off_session`), on the company's connected account with the platform fee. Stripe's
 * `payment_intent.succeeded` then records it like any Pay now payment (same metadata). A decline,
 * or a bank asking the customer to confirm, comes back as `failed` with Stripe's own words.
 */
export async function chargeSavedCard(input: {
  account: string;
  customer: string;
  paymentMethod: string;
  currency: string;
  amountMinor: bigint;
  applicationFeeMinor: bigint;
  description: string;
  metadata: Record<string, string>;
  idempotencyKey: string;
}): Promise<SavedCardCharge> {
  const key = stripeKey();
  if (!key) throw new StripeError("Card payments aren't set up.");
  const base = env().STRIPE_API_URL ?? "https://api.stripe.com";
  const params = {
    amount: input.amountMinor.toString(),
    currency: input.currency.toLowerCase(),
    customer: input.customer,
    payment_method: input.paymentMethod,
    payment_method_types: ["card"],
    off_session: "true",
    confirm: "true",
    description: input.description,
    metadata: input.metadata,
    ...(input.applicationFeeMinor > 0n
      ? { application_fee_amount: input.applicationFeeMinor.toString() }
      : {}),
  };
  const response = await fetch(`${base}/v1/payment_intents`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Stripe-Version": CONNECT_VERSION,
      "Stripe-Account": input.account,
      "Idempotency-Key": input.idempotencyKey,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: formEncode(params).toString(),
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  }).catch((error: unknown) => {
    logError("stripe.unreachable", error, { path: "/v1/payment_intents", account: input.account });
    throw new StripeError("Stripe couldn't be reached. Try again in a minute.");
  });
  const json = (await response.json().catch(() => null)) as {
    id?: string;
    status?: string;
    error?: {
      type?: string;
      code?: string;
      decline_code?: string;
      message?: string;
      payment_intent?: { id?: string };
    };
  } | null;
  if (response.ok && json?.id) {
    if (json.status === "succeeded" || json.status === "processing") {
      return { status: json.status, paymentIntentId: json.id };
    }
    return {
      status: "failed",
      paymentIntentId: json.id,
      code: json.status ?? null,
      message: "The bank asked the customer to confirm this payment.",
    };
  }
  // 402: the card was declined or needs the customer (Stripe's message is written for people).
  if (response.status === 402 && json?.error) {
    return {
      status: "failed",
      paymentIntentId: json.error.payment_intent?.id ?? null,
      code: json.error.decline_code ?? json.error.code ?? null,
      message:
        json.error.code === "authentication_required"
          ? "The bank asked the customer to confirm this payment."
          : (json.error.message ?? "The card was declined."),
    };
  }
  logError(
    "stripe.saved_card_failed",
    new Error(json?.error?.message ?? `HTTP ${response.status}`),
    {
      account: input.account,
      status: response.status,
      stripeError: json?.error?.code ?? json?.error?.type,
    },
  );
  // A Stripe hiccup (5xx, rate limit): not the customer's card. The idempotency key makes a later
  // try safe.
  if (response.status >= 500 || response.status === 429) {
    throw new StripeError("Stripe couldn't take the payment just now.", response.status);
  }
  return {
    status: "failed",
    paymentIntentId: null,
    code: json?.error?.code ?? null,
    message: "The saved card couldn't be charged.",
  };
}

/** Connect's OAuth host (connect.stripe.com), or the tests' stand-in. */
export function connectHost(): string {
  return env().STRIPE_CONNECT_URL ?? "https://connect.stripe.com";
}

/** Stripe's consent page for linking a Standard account (an existing one, or a new one). */
export function connectAuthorizeUrl(input: {
  clientId: string;
  state: string;
  redirectUri: string;
  email?: string | null;
}) {
  const url = new URL("/oauth/authorize", connectHost());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", input.clientId);
  url.searchParams.set("scope", "read_write");
  url.searchParams.set("state", input.state);
  url.searchParams.set("redirect_uri", input.redirectUri);
  if (input.email) url.searchParams.set("stripe_user[email]", input.email);
  return url.toString();
}

async function connectOAuth<T>(path: string, params: Record<string, string>): Promise<T> {
  const key = stripeKey();
  if (!key) throw new StripeError("Pay now isn't set up yet.");
  const response = await fetch(new URL(path, connectHost()), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(params).toString(),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  }).catch((error: unknown) => {
    logError("stripe.connect_unreachable", error, { path });
    throw new StripeError("Stripe couldn't be reached. Try again in a minute.");
  });
  const json = (await response.json().catch(() => null)) as
    | (T & { error?: string; error_description?: string })
    | null;
  if (!response.ok || !json || json.error) {
    logError(
      "stripe.connect_failed",
      new Error(json?.error_description ?? `HTTP ${response.status}`),
      {
        path,
        status: response.status,
        stripeError: json?.error,
      },
    );
    throw new StripeError("Stripe didn't accept that. Try connecting again.");
  }
  return json;
}

/** Trades the consent page's code for the connected account's id. Tokens aren't kept. */
export async function exchangeConnectCode(code: string) {
  return connectOAuth<{ stripe_user_id: string; livemode?: boolean; scope?: string }>(
    "/oauth/token",
    { grant_type: "authorization_code", code },
  );
}

/** Unlinks a connected account from the platform (it keeps its Stripe account). */
export async function deauthorizeConnectAccount(clientId: string, account: string) {
  return connectOAuth<{ stripe_user_id: string }>("/oauth/deauthorize", {
    client_id: clientId,
    stripe_user_id: account,
  });
}
