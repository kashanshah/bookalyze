import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import {
  accountSnapshot,
  CONNECT_STATE_SECONDS,
  type ConnectAccountSnapshot,
  type ConnectAction,
  type ConnectStatus,
  connectEventAction,
  connectStatus,
  decodeConnectState,
  documentEarlyPayAmount,
  documentKindInfo,
  encodeConnectState,
  formatDecimal,
  formatDocumentDate,
  formatMoneyText,
  fromStripeAmount,
  INVOICING_PRO_FEATURES,
  type InvoiceDocumentKind,
  isOpen,
  nextMilestoneDue,
  PAY_NOW_SOURCE,
  parseDecimal,
  payNowTurnedOff,
  platformFeeAmount,
  platformFeePercent,
  readSchedule,
  SUBSCRIPTION_START,
  subscriptionConsentText,
  toStripeAmount,
} from "@bookalyze/core";
import {
  addDocumentEvent,
  autoMatchStripePayouts,
  claimConnectEvent,
  connectStripeAccount,
  type DocumentRow,
  disconnectStripeAccount,
  getDb,
  getDocument,
  getDocumentRow,
  getInvoicingSettings,
  hasStripeNotice,
  InvoicingError,
  type InvoicingSettingsRow,
  invoicingOrgForStripeAccount,
  LedgerError,
  listStripePayouts,
  lockPaymentIntent,
  paymentByIntent,
  postStripeFee,
  recordStripePayment,
  recordStripeRefund,
  type StripePayoutListRow,
  saveStripePayout,
  setConnectEventResult,
  unmatchStripePayout,
  updateStripeAccountSnapshot,
} from "@bookalyze/db";
import { createElement } from "react";
import { PaymentNotice, type PaymentNoticeProps } from "@/emails/invoicing/payment-notice";
import { ReceiptEmail } from "@/emails/invoicing/receipt-email";
import { nowIn } from "@/lib/dates";
import { inOrg } from "./accounting";
import { productEvent } from "./analytics";
import { audit } from "./audit";
import { loadDocumentBrand } from "./brand";
import { sendEmail } from "./email";
import { env } from "./env";
import { suggestRate } from "./fx";
import {
  fail,
  friendly,
  hasInvoicingPro,
  type InvoicingContext,
  type InvoicingResult,
  showsBadge,
} from "./invoicing";
import { emailBrandOf, hostedUrl, scheduleAmount, sellerName } from "./invoicing-send";
import {
  rememberSubscriptionCard,
  subscribesOnPayment,
  subscriptionProfileOf,
  termsFor,
} from "./invoicing-subscriptions";
import { logError, logInfo, logWarn } from "./log";
import { isOrgAdmin, loadSystemOrgContext, orgAdminEmails } from "./org";
import {
  connectAuthorizeUrl,
  createConnectCheckoutSession,
  deauthorizeConnectAccount,
  exchangeConnectCode,
  getConnectedAccount,
  getConnectedCharge,
  getConnectedPaymentIntent,
  registerConnectedPaymentDomain,
  type StripeBalanceTransaction,
  type StripeChargeWithFee,
  StripeError,
  stripeKey,
  stripeLiveMode,
  stripePublishableKey,
} from "./stripe";

/**
 * Pay now through Stripe Connect (docs/INVOICING.md §8, PR 7).
 *
 * - **Connecting**: a company links its own Standard Stripe account through Stripe's OAuth consent
 *   page (an existing account, or a new one made there). The state is signed and tied to the
 *   company, the person and their browser (a cookie). Only the account id is kept; every call
 *   uses the platform key with the `Stripe-Account` header.
 * - **Paying**: the customer's page sends them to Checkout on the company's account (a direct
 *   charge) for what's still owed, with Bookalyze's 1% as `application_fee_amount` on free
 *   invoicing and none with Invoicing Pro.
 * - **The webhook** (`/api/stripe/connect/webhook`, its own secret) records payments into Stripe
 *   clearing, posts fees, records refunds, tells the company about disputes, keeps the account's
 *   status, and saves payouts so their bank deposits can be matched. Each event is handled once.
 *
 * Everything is off until STRIPE_SECRET_KEY and STRIPE_CONNECT_CLIENT_ID are set.
 */

// ---------------------------------------------------------------------------------------------
// Set up?

/** Whether connecting accounts and Pay now are available on this server. */
export function connectReady(): boolean {
  return Boolean(stripeKey() && env().STRIPE_CONNECT_CLIENT_ID);
}

/** Whether payments come back (the Connect webhook's secret is set). */
export function connectWebhookReady(): boolean {
  return Boolean(env().STRIPE_CONNECT_WEBHOOK_SECRET);
}

/** Where Stripe sends people back after its consent page (registered in Stripe's settings). */
export function connectRedirectUri(): string {
  return new URL("/api/stripe/connect/callback", env().BETTER_AUTH_URL).href;
}

// ---------------------------------------------------------------------------------------------
// Connecting

/** The cookie holding the state's nonce, so only the browser that started can finish. */
export const CONNECT_STATE_COOKIE = "bk_stripe_connect";

const stateMac = (payload: string) =>
  createHmac("sha256", `stripe-connect-state:${env().BETTER_AUTH_SECRET}`)
    .update(payload)
    .digest("base64url");

/** Stripe's consent page for this company and person, and the nonce for the cookie. */
export function startConnect(ctx: InvoicingContext): { url: string; nonce: string } {
  const clientId = env().STRIPE_CONNECT_CLIENT_ID;
  if (!clientId) throw new StripeError("Pay now isn't set up yet.");
  const nonce = randomBytes(18).toString("base64url");
  const state = encodeConnectState(
    {
      orgId: ctx.org.id,
      userId: ctx.session.user.id,
      slug: ctx.org.slug,
      nonce,
      exp: Math.floor(Date.now() / 1000) + CONNECT_STATE_SECONDS,
    },
    stateMac,
  );
  return {
    url: connectAuthorizeUrl({
      clientId,
      state,
      redirectUri: connectRedirectUri(),
      email: ctx.session.user.email || null,
    }),
    nonce,
  };
}

/** The state Stripe sent back, if it's ours, unaltered, unexpired and for this browser. */
export function readConnectState(state: string | null, nonce: string | null | undefined) {
  return decodeConnectState(state, stateMac, { nonce });
}

/** Our host, registered for wallets on each connected account (not for local development). */
function walletDomain(): string | null {
  const host = new URL(env().BETTER_AUTH_URL).hostname;
  return host === "localhost" || host.endsWith(".localhost") || /^[\d.]+$/.test(host) ? null : host;
}

/** Accounts this server has listed our domain on, so it's asked for once per start. */
const domainListed = new Set<string>();

async function ensureWalletDomain(account: string) {
  const domain = walletDomain();
  if (!domain || domainListed.has(account)) return;
  await registerConnectedPaymentDomain(account, domain)
    .then(() => domainListed.add(account))
    .catch((error: unknown) => logWarn("stripe_connect.domain_failed", { account, domain }, error));
}

/** Read on connect and on Refresh; also makes sure the account lists our domain for wallets. */
async function snapshotOf(account: string): Promise<ConnectAccountSnapshot | null> {
  domainListed.delete(account);
  await ensureWalletDomain(account);
  try {
    return accountSnapshot(await getConnectedAccount(account), new Date());
  } catch (error) {
    logWarn("stripe_connect.account_read_failed", { account }, error);
    return null;
  }
}

/** Finishes connecting: the consent page's code becomes the company's connected account. */
export async function finishConnect(
  ctx: InvoicingContext,
  code: string,
): Promise<InvoicingResult<{ status: ConnectStatus }>> {
  if (!isOrgAdmin(ctx)) return fail("Only the company's owners and admins can connect Stripe.");
  let account: string;
  try {
    account = (await exchangeConnectCode(code)).stripe_user_id;
  } catch (error) {
    return fail(error instanceof StripeError ? error.message : "Stripe couldn't be connected.");
  }
  if (!/^acct_[A-Za-z0-9]+$/.test(account)) return fail("Stripe didn't say which account it was.");
  const snapshot = await snapshotOf(account);
  const status = snapshot ? connectStatus(snapshot) : "pending";
  try {
    await inOrg(ctx, async (tx) => {
      const before = await getInvoicingSettings(tx);
      await connectStripeAccount(tx, {
        orgId: ctx.org.id,
        userId: ctx.session.user.id,
        accountId: account,
        snapshot,
        status,
      });
      await audit(tx, {
        orgId: ctx.org.id,
        actorUserId: ctx.session.user.id,
        action: "invoicing.stripe_connected",
        entityType: "invoicing_settings",
        before: before?.stripeAccountId ? { stripeAccountId: before.stripeAccountId } : null,
        after: { stripeAccountId: account, status },
      });
    });
  } catch (error) {
    const cause = (error as { cause?: { code?: string } }).cause;
    if (cause?.code === "23505" || (error as { code?: string }).code === "23505") {
      return fail(
        "That Stripe account is already connected to another company in Bookalyze. Disconnect it there first.",
      );
    }
    return friendly(error);
  }
  return { ok: true, status };
}

/** Reads the account's status from Stripe again (the Refresh button). */
export async function refreshConnect(
  ctx: InvoicingContext,
): Promise<InvoicingResult<{ status: ConnectStatus }>> {
  const settings = await inOrg(ctx, (tx) => getInvoicingSettings(tx));
  const account = settings?.stripeAccountId;
  if (!account) return fail("Stripe isn't connected.");
  const snapshot = await snapshotOf(account);
  if (!snapshot) return fail("Stripe couldn't be reached. Try again in a minute.");
  const status = connectStatus(snapshot);
  await inOrg(ctx, (tx) =>
    updateStripeAccountSnapshot(tx, { accountId: account, snapshot, status }),
  );
  return { ok: true, status };
}

/** Disconnects the company's Stripe account: Pay now stops, payments already taken stay. */
export async function disconnectStripe(ctx: InvoicingContext): Promise<InvoicingResult> {
  if (!isOrgAdmin(ctx)) return fail("Only the company's owners and admins can disconnect Stripe.");
  const settings = await inOrg(ctx, (tx) => getInvoicingSettings(tx));
  const account = settings?.stripeAccountId;
  if (!account) return { ok: true };
  const clientId = env().STRIPE_CONNECT_CLIENT_ID;
  if (clientId && stripeKey()) {
    try {
      await deauthorizeConnectAccount(clientId, account);
    } catch (error) {
      // Already removed on Stripe's side, or Stripe is down: forget it here either way.
      logWarn("stripe_connect.deauthorize_failed", { orgId: ctx.org.id }, error);
    }
  }
  await inOrg(ctx, async (tx) => {
    await disconnectStripeAccount(tx, { accountId: account, userId: ctx.session.user.id });
    await audit(tx, {
      orgId: ctx.org.id,
      actorUserId: ctx.session.user.id,
      action: "invoicing.stripe_disconnected",
      entityType: "invoicing_settings",
      before: { stripeAccountId: account },
    });
  });
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// The settings panel

export type PaymentsPanel = {
  /** Connect isn't set up on this server: the section says it's coming. */
  available: boolean;
  /** Payments won't come back without the webhook secret (shown to admins as a note). */
  webhookReady: boolean;
  /** Stripe is used in live mode (else "Test mode" shows on the account). */
  livemode: boolean;
  account: {
    id: string;
    status: ConnectStatus;
    snapshot: ConnectAccountSnapshot | null;
    connectedOn: string | null;
  } | null;
  feePercent: string;
  payouts: StripePayoutListRow[];
};

export async function loadPaymentsPanel(ctx: InvoicingContext): Promise<PaymentsPanel> {
  const { settings, payouts } = await inOrg(ctx, async (tx) => ({
    settings: await getInvoicingSettings(tx),
    payouts: await listStripePayouts(tx, 8),
  }));
  return {
    available: connectReady(),
    webhookReady: connectWebhookReady(),
    livemode: stripeLiveMode(),
    account: settings?.stripeAccountId
      ? {
          id: settings.stripeAccountId,
          status: (settings.stripeAccountStatus as ConnectStatus | null) ?? "pending",
          snapshot: settings.stripeAccount ?? null,
          connectedOn: settings.stripeConnectedAt
            ? settings.stripeConnectedAt.toISOString().slice(0, 10)
            : null,
        }
      : null,
    feePercent: platformFeePercent(hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.noPlatformFee)),
    payouts,
  };
}

const sysCtx = (ctx: InvoicingContext) => ({
  orgId: ctx.org.id,
  userId: (ctx.session.user.id as string | null) ?? null,
  baseCurrency: ctx.profile.baseCurrency,
});

/** Matches each payout with exactly one deposit of its amount (the button, and the hourly job). */
export async function matchStripePayoutsNow(
  ctx: InvoicingContext,
): Promise<InvoicingResult<{ matched: number }>> {
  try {
    const { matched, failed } = await inOrg(ctx, (tx) =>
      autoMatchStripePayouts(tx, { ...sysCtx(ctx), today: nowIn(ctx.profile.timezone).date }),
    );
    if (failed) logWarn("stripe_connect.payout_match_skipped", { orgId: ctx.org.id, failed });
    return { ok: true, matched };
  } catch (error) {
    return friendly(error);
  }
}

export async function unmatchStripePayoutNow(
  ctx: InvoicingContext,
  payoutRowId: string,
): Promise<InvoicingResult> {
  try {
    await inOrg(ctx, async (tx) => {
      await unmatchStripePayout(tx, { ...sysCtx(ctx), payoutRowId });
      await audit(tx, {
        orgId: ctx.org.id,
        actorUserId: ctx.session.user.id,
        action: "invoicing.stripe_payout_unmatched",
        entityType: "stripe_payout",
        entityId: payoutRowId,
      });
    });
    return { ok: true };
  } catch (error) {
    return friendly(error);
  }
}

// ---------------------------------------------------------------------------------------------
// Pay now

/** What's still owed on a document. */
export function payNowAmount(doc: Pick<DocumentRow, "total" | "amountPaid">): string {
  return formatDecimal(parseDecimal(String(doc.total)) - parseDecimal(String(doc.amountPaid)));
}

/**
 * What Pay now charges: what's still owed, or, when the document has a payment schedule
 * (Invoicing Pro), what's left of the next milestone.
 */
export function payNowCharge(doc: Pick<DocumentRow, "total" | "amountPaid" | "data">): string {
  const data = doc.data as { schedule?: unknown } | null;
  const milestones = readSchedule(data?.schedule);
  if (milestones.length) {
    const next = nextMilestoneDue(milestones, String(doc.amountPaid));
    if (next) return next.balance;
  }
  return payNowAmount(doc);
}

/** Whether a document can be paid online now, given the company's settings. */
export function payNowOpen(
  doc: Pick<DocumentRow, "kind" | "status" | "total" | "amountPaid" | "currency" | "data">,
  settings: Pick<InvoicingSettingsRow, "stripeAccountId" | "stripeAccountStatus"> | null,
): boolean {
  if (!connectReady() || !settings?.stripeAccountId) return false;
  if (settings.stripeAccountStatus !== "active") return false;
  if (payNowTurnedOff(doc.data)) return false;
  const info = documentKindInfo(doc.kind as InvoiceDocumentKind);
  if (!info.payable || !isOpen(doc.status as never)) return false;
  return toStripeAmount(payNowCharge(doc), doc.currency) !== null;
}

/** The link that starts paying (Checkout), for the hosted page, emails and the API. */
export function payNowUrl(token: string): string {
  return `${hostedUrl(token)}/pay`;
}

/**
 * Starts Checkout for a document's link: on the company's connected account, for what's owed,
 * with the platform fee. Returns Stripe's page to send the customer to.
 */
export type PayNowStart =
  | { ok: true; url: string }
  | {
      ok: true;
      embedded: {
        clientSecret: string;
        publishableKey: string;
        account: string;
        /** Stripe's embedded form, or its full embedded page when the form was refused. */
        ui: "elements" | "page";
      };
    }
  | { ok: false; message: string };

/**
 * Starts paying a document: Stripe's embedded page on the document's own page when the
 * publishable key is set (`embedded`), else a link to Stripe's own page.
 */
export async function startPayNow(
  ctx: InvoicingContext,
  documentId: string,
  token: string,
  options: { embedded?: boolean; agreed?: boolean } = {},
): Promise<PayNowStart> {
  const loaded = await inOrg(ctx, async (tx) => ({
    doc: await getDocument(tx, documentId),
    settings: await getInvoicingSettings(tx),
  }));
  const { doc, settings } = loaded;
  if (!doc || !settings?.stripeAccountId || !payNowOpen(doc, settings)) {
    return { ok: false, message: "This can't be paid online right now." };
  }
  // Within an early-payment window, Pay now asks for what's left less the discount; the webhook's
  // payment then settles the invoice and books the discount.
  const amount =
    documentEarlyPayAmount({
      data: doc.data,
      total: String(doc.total),
      amountPaid: String(doc.amountPaid),
      currency: doc.currency,
      issueDate: doc.issueDate,
      today: nowIn(ctx.profile.timezone).date,
      payments: doc.payments,
    }) ?? payNowCharge(doc);
  const amountMinor = toStripeAmount(amount, doc.currency);
  if (amountMinor === null) return { ok: false, message: "This can't be paid online right now." };
  // A subscription's invoice: paying it subscribes (the card is kept for the next ones), so the
  // customer must have ticked the terms first. The terms go with the payment as their consent.
  const profile = await subscriptionProfileOf(ctx, doc.recurringProfileId);
  const subscribe = subscribesOnPayment(profile) ? profile : null;
  const consent = subscribe
    ? subscriptionConsentText(
        termsFor(
          subscribe,
          doc,
          sellerName(doc, ctx),
          amount,
          await scheduleAmount(ctx, subscribe),
        ),
      )
    : null;
  if (subscribe && !options.agreed) {
    return { ok: false, message: "Tick the box to agree to the subscription first." };
  }

  const fee = platformFeeAmount(
    amountMinor,
    doc.currency,
    platformFeePercent(hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.noPlatformFee)),
  );
  const info = documentKindInfo(doc.kind as InvoiceDocumentKind);
  const label = `${info.label} ${doc.numberText ?? ""}`.trim();
  const page = hostedUrl(token);
  const publishableKey = options.embedded ? stripePublishableKey() : null;
  // Companies connected before the card form was on our page: list the domain now.
  if (publishableKey) await ensureWalletDomain(settings.stripeAccountId);
  try {
    const session = await createConnectCheckoutSession({
      account: settings.stripeAccountId,
      currency: doc.currency,
      amountMinor,
      applicationFeeMinor: fee,
      productName: `${label} from ${sellerName(doc, ctx)}`.slice(0, 250),
      description: doc.dueDate ? `Due ${formatDocumentDate(doc.dueDate)}` : null,
      customerEmail: doc.contact?.email ?? null,
      metadata: {
        organization_id: ctx.org.id,
        document_id: doc.id,
        document_token: token,
        document_number: doc.numberText ?? "",
        source: PAY_NOW_SOURCE,
        ...(subscribe && consent
          ? {
              recurring_profile_id: subscribe.id,
              subscription: SUBSCRIPTION_START,
              // Stripe keeps up to 500 characters a value; the full text is in the audit log too.
              consent: consent.slice(0, 500),
            }
          : {}),
      },
      ...(subscribe && consent
        ? { saveCard: { customer: subscribe.stripeCustomerId, terms: consent } }
        : {}),
      page: publishableKey
        ? { embedded: true, returnUrl: `${page}?paid=1` }
        : { embedded: false, successUrl: `${page}?paid=1`, cancelUrl: `${page}?cancelled=1` },
      // The same click within five minutes (a double tap, a back button) reuses the session.
      idempotencyKey: `paynow:${publishableKey ? "e" : "h"}${subscribe ? "s" : ""}:${doc.id}:${amountMinor}:${Math.floor(Date.now() / 300_000)}`,
    });
    logInfo("stripe_connect.checkout", {
      orgId: ctx.org.id,
      documentId: doc.id,
      embedded: Boolean(publishableKey),
    });
    if (publishableKey && session.clientSecret) {
      return {
        ok: true,
        embedded: {
          clientSecret: session.clientSecret,
          publishableKey,
          account: settings.stripeAccountId,
          ui: session.ui === "page" ? "page" : "elements",
        },
      };
    }
    if (!session.url) return { ok: false, message: "Payment couldn't be started. Try again." };
    return { ok: true, url: session.url };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof StripeError ? error.message : "Payment couldn't be started. Try again.",
    };
  }
}

// ---------------------------------------------------------------------------------------------
// The webhook

export type ConnectWebhookResult =
  | "applied"
  | "duplicate"
  | "ignored"
  | "unknown_account"
  | "unapplied";

type PaidAction = Extract<ConnectAction, { kind: "paid" }>;

/** The company's calendar day at a Stripe time (unix seconds), or today. */
function dayOf(ctx: InvoicingContext, seconds: number): string {
  if (!seconds) return nowIn(ctx.profile.timezone).date;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: ctx.profile.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(seconds * 1000));
}

/**
 * One Connect event. The company is found from the connected account (never from metadata
 * alone); a payment's metadata must name that same company. Throws on a database or Stripe
 * hiccup so the route answers 500 and Stripe retries.
 */
export async function handleConnectEvent(event: unknown): Promise<ConnectWebhookResult> {
  const eventId = (event as { id?: unknown }).id;
  const type = String((event as { type?: unknown }).type ?? "");
  const action = connectEventAction(event);
  if (action.kind === "ignore" || typeof eventId !== "string") return "ignored";
  const orgId = await invoicingOrgForStripeAccount(getDb(), action.account);
  if (!orgId) {
    logWarn("stripe_connect.unknown_account", { type });
    return "unknown_account";
  }
  const system = await loadSystemOrgContext(orgId);
  if (!system?.profile) return "ignored";
  const ctx = system as InvoicingContext;
  switch (action.kind) {
    case "paid":
      return paid(ctx, eventId, type, action);
    case "charge_updated": {
      try {
        const posted = await postFeeFor(
          ctx,
          action.account,
          action.paymentIntentId,
          action.chargeId,
        );
        return posted ? "applied" : "ignored";
      } catch (error) {
        if (!(error instanceof LedgerError && error.code === "period_locked")) throw error;
        // The payment's day is in closed books now: the fee can't post there. Noted once on the
        // document and answered 200, so Stripe stops retrying.
        await inOrg(ctx, async (tx) => {
          if (!(await claimConnectEvent(tx, { orgId, eventId, type, result: "fee_locked" }))) {
            return;
          }
          const payment = await paymentByIntent(tx, action.paymentIntentId);
          if (!payment) return;
          const notice = {
            documentId: payment.documentId,
            type: "fee_unapplied",
            paymentIntentId: action.paymentIntentId,
          };
          if (await hasStripeNotice(tx, notice)) return;
          await addDocumentEvent(tx, {
            orgId,
            documentId: payment.documentId,
            type: "fee_unapplied",
            userId: null,
            data: {
              reason: `${error.message} Add Stripe's fee on an open day.`.slice(0, 200),
              paymentIntentId: action.paymentIntentId,
            },
          });
        });
        logWarn("stripe_connect.fee_period_locked", { orgId });
        return "unapplied";
      }
    }
    case "refunded":
      return refunded(ctx, eventId, type, action);
    case "dispute": {
      let documentId: string | null = null;
      const fresh = await inOrg(ctx, async (tx) => {
        if (!(await claimConnectEvent(tx, { orgId, eventId, type }))) return false;
        const payment = action.paymentIntentId
          ? await paymentByIntent(tx, action.paymentIntentId)
          : null;
        if (!payment) return true;
        documentId = payment.documentId;
        await addDocumentEvent(tx, {
          orgId,
          documentId: payment.documentId,
          type: "disputed",
          userId: null,
          data: {
            amount: fromStripeAmount(action.amountMinor, action.currency),
            currency: action.currency,
            reason: action.reason,
          },
        });
        return true;
      });
      if (!fresh) return "duplicate";
      if (documentId) {
        await notifyCompany(ctx, documentId, {
          kind: "dispute",
          amount: formatMoneyText(
            fromStripeAmount(action.amountMinor, action.currency),
            action.currency,
          ),
          reason: action.reason ? action.reason.replace(/_/g, " ") : null,
        });
      }
      return "applied";
    }
    case "account_updated": {
      const fresh = await inOrg(ctx, async (tx) => {
        if (!(await claimConnectEvent(tx, { orgId, eventId, type }))) return false;
        await updateStripeAccountSnapshot(tx, {
          accountId: action.account,
          snapshot: action.snapshot,
          status: connectStatus(action.snapshot),
        });
        return true;
      });
      return fresh ? "applied" : "duplicate";
    }
    case "deauthorized": {
      const fresh = await inOrg(ctx, async (tx) => {
        if (!(await claimConnectEvent(tx, { orgId, eventId, type }))) return false;
        await disconnectStripeAccount(tx, { accountId: action.account, userId: null });
        await audit(tx, {
          orgId,
          actorUserId: null,
          action: "invoicing.stripe_disconnected",
          entityType: "invoicing_settings",
          before: { stripeAccountId: action.account },
          after: { by: "stripe" },
        });
        return true;
      });
      return fresh ? "applied" : "duplicate";
    }
    case "payout": {
      const fresh = await inOrg(ctx, async (tx) => {
        if (!(await claimConnectEvent(tx, { orgId, eventId, type }))) return false;
        await saveStripePayout(tx, {
          orgId,
          stripeAccountId: action.account,
          payoutId: action.payoutId,
          status: action.status,
          currency: action.currency,
          amount: fromStripeAmount(action.amountMinor, action.currency),
          arrivalDate: action.arrivalDate,
        });
        return true;
      });
      if (!fresh) return "duplicate";
      // The deposit is often already in the bank feed by the arrival day; if not, the hourly
      // invoicing job tries again for two weeks.
      if (action.status === "paid") {
        await matchStripePayoutsNow(ctx).catch((error) =>
          logWarn("stripe_connect.payout_match_failed", { orgId }, error),
        );
      }
      return "applied";
    }
  }
}

/** A payment arrived: record it into Stripe clearing, then the fee, then tell both sides. */
async function paid(
  ctx: InvoicingContext,
  eventId: string,
  type: string,
  action: PaidAction,
): Promise<ConnectWebhookResult> {
  const orgId = ctx.org.id;
  // Only Pay now's own Checkout, for this very company (core already checked the marker).
  if (action.meta.orgId !== orgId || action.meta.source !== PAY_NOW_SOURCE) {
    logWarn("stripe_connect.org_mismatch", { orgId, type });
    return "ignored";
  }
  const documentId = action.meta.documentId;
  if (!documentId || !/^[0-9a-f-]{36}$/i.test(documentId)) return "ignored";
  const head = await inOrg(ctx, (tx) => getDocumentRow(tx, documentId));
  if (!head) return "ignored";
  if (action.currency !== head.currency) {
    logWarn("stripe_connect.currency_mismatch", { orgId, documentId });
    return "ignored";
  }
  // A subscription's payment: keep the card first (Stripe retries the event if it can't be read,
  // and the payment below is recorded only once either way).
  const subscribed =
    action.meta.profileId && action.meta.subscription === SUBSCRIPTION_START
      ? await rememberSubscriptionCard(ctx, {
          account: action.account,
          profileId: action.meta.profileId,
          paymentIntentId: action.paymentIntentId,
          documentId,
          consent: action.meta.consent,
          at: action.at,
        })
      : null;
  const amount = fromStripeAmount(action.amountMinor, action.currency);
  const paidOn = dayOf(ctx, action.at);
  const day = paidOn < head.issueDate ? head.issueDate : paidOn;
  const rate =
    head.currency === ctx.profile.baseCurrency
      ? "1"
      : ((await suggestRate(ctx.profile.baseCurrency, head.currency, day))?.rate ?? null);

  let outcome: { status: string; duplicate: boolean } | null;
  try {
    outcome = await inOrg(ctx, async (tx) => {
      if (!(await claimConnectEvent(tx, { orgId, eventId, type }))) return null;
      const result = await recordStripePayment(tx, {
        ...sysCtx(ctx),
        documentId,
        amount,
        paidOn: day,
        fxRate: rate,
        paymentIntentId: action.paymentIntentId,
        chargeId: action.chargeId,
        checkoutSessionId: action.checkoutSessionId,
      });
      if (!result.duplicate) {
        await audit(tx, {
          orgId,
          actorUserId: null,
          action: "invoicing.payment_recorded",
          entityType: "invoicing_document",
          entityId: documentId,
          after: { amount, paidOn: day, method: "stripe", status: result.status },
        });
      }
      return { status: result.duplicate ? "" : result.status, duplicate: result.duplicate };
    });
  } catch (error) {
    const locked = error instanceof LedgerError && error.code === "period_locked";
    if (!(error instanceof InvoicingError) && !locked) throw error;
    // Paid meanwhile, cancelled, more than owed, or dated in closed books: the money is in
    // Stripe, not in the books. Answered 200 so Stripe stops retrying; the company is told.
    const reason = locked
      ? `${(error as LedgerError).message} Record this payment on an open day.`
      : (error as Error).message;
    const fresh = await inOrg(ctx, async (tx) => {
      // The same PaymentIntent's other event may have recorded it a moment ago: then this one
      // is only a duplicate, never "unapplied".
      await lockPaymentIntent(tx, action.paymentIntentId);
      const notice = {
        documentId,
        type: "payment_unapplied",
        paymentIntentId: action.paymentIntentId,
      };
      if (
        (await paymentByIntent(tx, action.paymentIntentId)) ||
        (await hasStripeNotice(tx, notice))
      ) {
        await claimConnectEvent(tx, { orgId, eventId, type, result: "duplicate" });
        return "duplicate" as const;
      }
      if (!(await claimConnectEvent(tx, { orgId, eventId, type, result: "unapplied" }))) {
        return false;
      }
      await addDocumentEvent(tx, {
        orgId,
        documentId,
        type: "payment_unapplied",
        userId: null,
        data: {
          amount,
          method: "stripe",
          reason: reason.slice(0, 200),
          paymentIntentId: action.paymentIntentId,
        },
      });
      return true;
    });
    if (fresh === "duplicate") return "duplicate";
    if (fresh) {
      logWarn("stripe_connect.payment_unapplied", { orgId, documentId });
      await notifyCompany(ctx, documentId, {
        kind: "unapplied",
        amount: formatMoneyText(amount, head.currency),
        reason: locked ? reason : null,
      });
    }
    return fresh ? "unapplied" : "duplicate";
  }
  if (!outcome) return "duplicate";
  if (outcome.duplicate) return "duplicate";
  productEvent(ctx, "invoice_paid_online", { kind: head.kind, status: outcome.status });

  await postFeeFor(ctx, action.account, action.paymentIntentId, action.chargeId).catch((error) =>
    logWarn("stripe_connect.fee_failed", { orgId, documentId }, error),
  );
  await sendReceipt(ctx, documentId, amount).catch((error) =>
    logError("stripe_connect.receipt_failed", error, { orgId, documentId }),
  );
  await notifyCompany(
    ctx,
    documentId,
    subscribed?.firstTime
      ? {
          kind: "subscribed",
          amount: formatMoneyText(amount, head.currency),
          reason: subscribed.card ? `paying with ${subscribed.card}` : null,
        }
      : { kind: "paid", amount: formatMoneyText(amount, head.currency) },
  );
  return "applied";
}

function balanceTransactionOf(charge: StripeChargeWithFee | string | null | undefined) {
  if (!charge || typeof charge === "string") return null;
  const bt = charge.balance_transaction;
  return bt && typeof bt === "object" ? (bt as StripeBalanceTransaction) : null;
}

/**
 * Posts Stripe's fee on a payment when its balance transaction is known (Stripe's processing
 * fee plus our application fee, together in `fee`). True when it posted now.
 */
async function postFeeFor(
  ctx: InvoicingContext,
  account: string,
  paymentIntentId: string,
  chargeId: string | null,
): Promise<boolean> {
  const payment = await inOrg(ctx, (tx) => paymentByIntent(tx, paymentIntentId));
  if (!payment || payment.feeEntryId || payment.voidedAt) return false;
  let bt: StripeBalanceTransaction | null = null;
  let charge = chargeId;
  if (chargeId) {
    bt = balanceTransactionOf(await getConnectedCharge(account, chargeId));
  } else {
    const pi = await getConnectedPaymentIntent(account, paymentIntentId);
    bt = balanceTransactionOf(pi.latest_charge);
    charge =
      typeof pi.latest_charge === "string" ? pi.latest_charge : (pi.latest_charge?.id ?? null);
  }
  if (!bt) return false;
  const currency = bt.currency.toUpperCase();
  const result = await inOrg(ctx, async (tx) => {
    const r = await postStripeFee(tx, {
      ...sysCtx(ctx),
      paymentId: payment.id,
      fee: fromStripeAmount(bt.fee, currency),
      feeCurrency: currency,
    });
    if (charge && !payment.stripeChargeId) {
      await recordStripePayment(tx, {
        ...sysCtx(ctx),
        documentId: payment.documentId,
        amount: payment.amount,
        paidOn: payment.paidOn,
        fxRate: payment.fxRate,
        paymentIntentId,
        chargeId: charge,
        checkoutSessionId: null,
      });
    }
    return r;
  });
  if (result === "no_rate") {
    logWarn("stripe_connect.fee_no_rate", { orgId: ctx.org.id, currency });
  }
  return result === "posted";
}

async function refunded(
  ctx: InvoicingContext,
  eventId: string,
  type: string,
  action: Extract<ConnectAction, { kind: "refunded" }>,
): Promise<ConnectWebhookResult> {
  const orgId = ctx.org.id;
  const refundedOn = dayOf(ctx, action.at);
  const result = await inOrg(ctx, async (tx) => {
    if (!(await claimConnectEvent(tx, { orgId, eventId, type }))) return "duplicate" as const;
    const r = await recordStripeRefund(tx, {
      ...sysCtx(ctx),
      paymentIntentId: action.paymentIntentId,
      amountRefunded: fromStripeAmount(action.amountRefundedMinor, action.currency),
      refundedOn,
    });
    if (!r?.recorded) {
      await setConnectEventResult(
        tx,
        eventId,
        (r && "reason" in r ? r.reason : null) ?? "no payment",
      );
      return null;
    }
    await audit(tx, {
      orgId,
      actorUserId: null,
      action: "invoicing.payment_refunded",
      entityType: "invoicing_document",
      entityId: r.documentId,
      after: { amount: r.recorded, refundedOn, status: r.status },
    });
    return r;
  });
  if (result === "duplicate") return "duplicate";
  if (!result?.recorded) return "ignored";
  await notifyCompany(ctx, result.documentId, {
    kind: "refunded",
    amount: formatMoneyText(result.recorded, action.currency),
  });
  return "applied";
}

/** Thanks the customer: a short receipt with the link to the (now paid) invoice. */
async function sendReceipt(ctx: InvoicingContext, documentId: string, amount: string) {
  const loaded = await inOrg(ctx, async (tx) => ({
    doc: await getDocument(tx, documentId),
    settings: await getInvoicingSettings(tx),
    brand: await loadDocumentBrand(tx),
  }));
  const { doc, settings, brand } = loaded;
  const to = doc?.contact?.email;
  if (!doc || !to || !doc.shareToken) return;
  const { company, attachments } = emailBrandOf(brand, sellerName(doc, ctx));
  const info = documentKindInfo(doc.kind as InvoiceDocumentKind);
  const label = `${info.label} ${doc.numberText ?? ""}`.trim();
  const money = formatMoneyText(amount, doc.currency);
  const left = payNowAmount(doc);
  const today = nowIn(ctx.profile.timezone).date;
  await sendEmail({
    to: [to],
    subject: `Payment received: ${label}`,
    react: createElement(ReceiptEmail, {
      company,
      message: `Hi ${doc.contact?.name ?? "there"},\n\nThank you for your payment of ${money} for ${label}.${
        parseDecimal(left) > 0n
          ? ` ${formatMoneyText(left, doc.currency)} is still to pay.`
          : " It's now paid in full."
      }`,
      documentLabel: label,
      summary: {
        label: "Paid",
        amount: money,
        rows: [
          { label: "Date", value: formatDocumentDate(today) },
          { label: info.label, value: doc.numberText ?? "" },
          { label: "Paid by", value: "Card, through Stripe" },
        ],
      },
      tone: "good",
      url: hostedUrl(doc.shareToken),
      cta: `View ${info.label.toLowerCase()}`,
      pdfAttached: false,
      badge: showsBadge(ctx, settings),
      replyTo: settings?.sellerEmail ?? null,
    }),
    fromName: `${company.name} via Bookalyze`,
    ...(settings?.sellerEmail ? { replyTo: settings.sellerEmail } : {}),
    attachments,
  });
}

/** Tells the company (its billing email, else owners and admins) what happened. */
export async function notifyCompany(
  ctx: InvoicingContext,
  documentId: string,
  input: Pick<PaymentNoticeProps, "kind" | "amount"> & { reason?: string | null },
) {
  try {
    const loaded = await inOrg(ctx, async (tx) => ({
      doc: await getDocument(tx, documentId),
      settings: await getInvoicingSettings(tx),
    }));
    const { doc, settings } = loaded;
    if (!doc) return;
    const to = settings?.sellerEmail ? [settings.sellerEmail] : await orgAdminEmails(ctx.org.id);
    if (!to.length) return;
    const info = documentKindInfo(doc.kind as InvoiceDocumentKind);
    const label = `${info.label} ${doc.numberText ?? ""}`.trim();
    const left = payNowAmount(doc);
    const props: PaymentNoticeProps = {
      organizationName: ctx.org.name,
      kind: input.kind,
      documentLabel: label,
      customerName: doc.contact?.name ?? "Your customer",
      amount: input.amount,
      balance:
        input.kind === "paid" && parseDecimal(left) > 0n && isOpen(doc.status as never)
          ? formatMoneyText(left, doc.currency)
          : null,
      reason: input.reason ?? null,
      url: new URL(`/o/${ctx.org.slug}/invoicing/documents/${doc.id}`, env().BETTER_AUTH_URL).href,
    };
    const subject =
      input.kind === "paid"
        ? `${props.customerName} paid ${label} (${input.amount})`
        : input.kind === "refunded"
          ? `Refund recorded on ${label}`
          : input.kind === "dispute"
            ? `Payment disputed on ${label}`
            : input.kind === "subscribed"
              ? `${props.customerName} subscribed (${input.amount})`
              : input.kind === "subscription_cancelled"
                ? `${props.customerName} cancelled their subscription`
                : input.kind === "charge_failed"
                  ? `${props.customerName}'s subscription payment didn't go through`
                  : `A payment for ${label} needs you`;
    await sendEmail({ to, subject, react: createElement(PaymentNotice, props) });
  } catch (error) {
    logError("stripe_connect.notice_failed", error, { orgId: ctx.org.id, documentId });
  }
}
