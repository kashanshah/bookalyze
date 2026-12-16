import "server-only";
import {
  CONNECTION_AREA,
  can,
  checkWebsiteOrder,
  mayChange,
  type WebsiteOrderCheck,
  type WebsiteOrderWarning,
  websiteHost,
} from "@bookalyze/core";
import {
  ensureOrdersApiConnection,
  getDb,
  getWebsiteOrder,
  listWebsiteOrders,
  looksLikeChannelKey,
  noteOrdersApiActivity,
  resolveChannelKey,
  type SavedWebsiteOrder,
  saveWebsiteOrder,
  schema,
  type Transaction,
  touchChannelKey,
  withOrg,
} from "@bookalyze/db";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { logWarn } from "../log";
import { getOrgContext, isOrgAdmin, loadSystemOrgContext, type OrgContext } from "../org";
import {
  ApiError,
  authenticate,
  bearerToken,
  checkRateLimit,
  keyAllowsOrg,
  requireAccess,
  toApiError,
} from "./core";
import { errorResponse, inputOf, json } from "./http";
import { runAsApiKey } from "./principal";

/**
 * The Orders API (apps/marketing/src/content/developers/orders-api.md): a custom-built website sends its orders to
 * /api/v1/companies/{company}/channels/{channel}/…
 *
 * It answers two kinds of key:
 * - A **site key** (`bkw_…`, `channel_keys`) belongs to one website channel and no person. It
 *   never runs as anyone: the company is loaded with `loadSystemOrgContext` and queried with
 *   `withOrg` for that company only, so it reaches this channel's orders and nothing else. Every
 *   other route refuses it (core `authenticate`).
 * - A **personal API key** (`bka_…`) works too, for a one-off import: it runs as its owner (their
 *   membership, the key's companies); sending orders needs a read and write key and an owner or
 *   admin, like connecting a site.
 *
 * Orders arrive like a marketplace sync's: they're not posted to the books and not audited one
 * by one (keys are, where they're made and revoked).
 */

const BATCH_MAX = 100;

type Action =
  | { kind: "channel" }
  | { kind: "list" }
  | { kind: "batch" }
  | { kind: "get"; orderId: string }
  | { kind: "put"; orderId: string };

export type SiteRoute = { company: string; channel: string; action: Action };

const METHODS: Record<Action["kind"], string> = {
  channel: "GET",
  list: "GET",
  batch: "POST",
  get: "GET",
  put: "PUT",
};

/**
 * The site route these segments name, or null when they aren't one (`companies/{company}/
 * channels/{channel}` and below). Throws 404/405 for a path under a channel that isn't a route.
 */
export function matchSiteRoute(method: string, segments: string[]): SiteRoute | null {
  const [root, company, part, channel, ...rest] = segments;
  if (root !== "companies" || part !== "channels" || !company || !channel) return null;
  const decoded = { company: decodeURIComponent(company), channel: decodeURIComponent(channel) };
  const candidates: Action[] = [];
  if (rest.length === 0) candidates.push({ kind: "channel" });
  else if (rest[0] === "orders" && rest.length === 1) candidates.push({ kind: "list" });
  else if (rest[0] === "orders" && rest.length === 2 && rest[1]) {
    const orderId = decodeURIComponent(rest[1]);
    if (orderId === "batch") candidates.push({ kind: "batch" });
    candidates.push({ kind: "get", orderId }, { kind: "put", orderId });
  }
  if (!candidates.length) {
    throw new ApiError(404, "route_not_found", "No such API route. See /api/v1/openapi.json.");
  }
  const action = candidates.find((a) => METHODS[a.kind] === method);
  if (!action) throw new ApiError(405, "method_not_allowed", `${method} isn't allowed here.`);
  return { ...decoded, action };
}

/** Who is calling and for which channel, once the key, company and channel all agree. */
type Caller = {
  ctx: OrgContext;
  /** The person behind a personal key; null for a site key. */
  userId: string | null;
  channel: typeof schema.salesChannels.$inferSelect;
};

const notFound = () =>
  new ApiError(
    404,
    "not_found",
    "No such channel, or this key can't reach it. Copy the channel URL from the channel's page in Bookalyze.",
  );

async function channelOf(tx: Transaction, host: string) {
  const [row] = await tx
    .select()
    .from(schema.salesChannels)
    .where(
      and(eq(schema.salesChannels.kind, "website"), eq(schema.salesChannels.marketplaceId, host)),
    );
  return row ?? null;
}

/** The channel's state that stops orders: switched off, or now run by Shopify or WooCommerce. */
function refuseInactive(channel: Caller["channel"]) {
  if (!channel.isActive) {
    throw new ApiError(
      409,
      "channel_inactive",
      `${channel.name} is switched off in Bookalyze, so its orders aren't taken. Ask the company's owner to switch it on.`,
    );
  }
  if (channel.websitePlatform !== "custom") {
    throw new ApiError(
      409,
      "channel_inactive",
      `${channel.name} is connected as a ${channel.websitePlatform === "shopify" ? "Shopify" : "WooCommerce"} store, which Bookalyze reads itself. It takes no orders from this API.`,
    );
  }
}

async function siteCaller(token: string, route: SiteRoute, write: boolean): Promise<Caller> {
  const resolved = await resolveChannelKey(getDb(), token);
  if (!resolved.ok && resolved.reason !== "channel_inactive") {
    logWarn("orders_api.auth_refused", { reason: resolved.reason });
    throw new ApiError(
      401,
      "unauthorized",
      "This API key isn't valid. It may have been revoked or have expired.",
    );
  }
  if (!resolved.ok) {
    throw new ApiError(
      409,
      "channel_inactive",
      "This website is switched off in Bookalyze, so its orders aren't taken. Ask the company's owner to switch it on.",
    );
  }
  const { key } = resolved;
  checkRateLimit(key.id);
  const ctx = await loadSystemOrgContext(key.orgId);
  const host = websiteHost(route.channel);
  if (!ctx || ctx.org.slug !== route.company || !host) throw notFound();
  const channel = await withOrg(getDb(), { orgId: ctx.org.id, userId: null }, (tx) =>
    channelOf(tx, host),
  );
  if (!channel || channel.id !== key.channelId) throw notFound();
  touchChannelKey(getDb(), key.id).catch((error) => logWarn("orders_api.touch_failed", {}, error));
  return gate({ ctx, userId: null, channel }, write);
}

async function personCaller(request: Request, route: SiteRoute, write: boolean) {
  const principal = await authenticate(request);
  requireAccess(principal, write ? "write" : "read");
  return runAsApiKey(principal, async () => {
    let ctx: OrgContext;
    try {
      ctx = await getOrgContext(route.company);
    } catch {
      throw notFound();
    }
    if (!keyAllowsOrg(principal, ctx.org.id)) throw notFound();
    if (write && !isOrgAdmin(ctx)) {
      throw new ApiError(
        403,
        "forbidden",
        "Only owners and admins can send a website's orders. A site key, made on the channel's page, doesn't need a person.",
      );
    }
    const host = websiteHost(route.channel);
    if (!host) throw notFound();
    const channel = await withOrg(getDb(), { orgId: ctx.org.id, userId: principal.user.id }, (tx) =>
      channelOf(tx, host),
    );
    if (!channel) throw notFound();
    return gate({ ctx, userId: principal.user.id, channel }, write);
  });
}

/** What the company's modules and plan allow, after the key and channel are known. */
function gate(caller: Caller, write: boolean): Caller {
  const { ctx } = caller;
  if (!ctx.profile || !can(ctx.plan, ctx.enabledModules, "commerce.channels")) {
    throw new ApiError(
      409,
      "channel_inactive",
      `Marketplaces and orders are switched off for ${ctx.org.name}, so orders aren't taken.`,
    );
  }
  if (write && !mayChange(ctx.billing, "commerce", CONNECTION_AREA)) {
    throw new ApiError(
      403,
      "module_read_only",
      `${ctx.org.name}'s plan doesn't include changes to marketplaces and orders. It's read-only until it's added in Settings → Billing.`,
    );
  }
  return caller;
}

// ── Answers ───────────────────────────────────────────────────────────────────────────────────

type OrderResult = {
  orderId: string;
  result: SavedWebsiteOrder["result"];
  reason: SavedWebsiteOrder["reason"];
  id: string | null;
  url: string | null;
  updatedAt: string | null;
  warnings: WebsiteOrderWarning[];
};

type FailedOrder = {
  orderId: string | null;
  result: "failed";
  error: { code: string; message: string; details: { fields: Record<string, string> } };
};

const orderUrl = (origin: string, slug: string, id: string | null) =>
  id ? `${origin}/o/${slug}/commerce/orders/${id}` : null;

function refusal(check: Extract<WebsiteOrderCheck, { ok: false }>) {
  const [first] = Object.entries(check.fields);
  return {
    status: check.status,
    message: first ? `${first[0]}: ${first[1]}` : "Check the order.",
    fields: check.fields,
  };
}

/**
 * Checks and saves one order in its own transaction. A refusal comes back as `failed` (the
 * caller turns it into a 400/422 for a single order).
 */
async function saveOne(
  caller: Caller,
  raw: unknown,
  opts: { orderId?: string; dryRun?: boolean; origin: string },
): Promise<OrderResult | (FailedOrder & { status: 400 | 422 })> {
  const { ctx, channel } = caller;
  const check = checkWebsiteOrder(raw, {
    orderId: opts.orderId,
    now: new Date(),
    channelCurrency: channel.currency,
  });
  const sentId =
    opts.orderId ??
    (raw && typeof raw === "object" && typeof (raw as { orderId?: unknown }).orderId === "string"
      ? (raw as { orderId: string }).orderId
      : null);
  if (!check.ok) {
    const r = refusal(check);
    return {
      orderId: sentId,
      result: "failed",
      status: r.status,
      error: { code: "invalid_request", message: r.message, details: { fields: r.fields } },
    };
  }
  const dryRun = opts.dryRun ?? check.dryRun;
  const saved = await withOrg(getDb(), { orgId: ctx.org.id, userId: caller.userId }, (tx) =>
    saveWebsiteOrder(tx, {
      orgId: ctx.org.id,
      channelId: channel.id,
      ordersFrom: channel.ordersFrom,
      order: check.order,
      dryRun,
    }),
  );
  const warnings = [
    ...check.warnings,
    ...saved.removedRefunds.map(
      (id): WebsiteOrderWarning => ({
        code: "refund_removed",
        field: "refunds",
        message: `Refund ${id} was in an earlier copy and isn't in this one, so it was removed.`,
      }),
    ),
  ];
  return {
    orderId: check.order.orderId,
    result: saved.result,
    reason: saved.reason,
    id: saved.id,
    url: orderUrl(opts.origin, ctx.org.slug, saved.id),
    updatedAt: saved.result === "valid" ? null : saved.updatedAt,
    warnings,
  };
}

/** Notes on the site's connection that orders arrived, or why one was refused. Never fails. */
async function noteActivity(caller: Caller, error: string | null) {
  try {
    await withOrg(getDb(), { orgId: caller.ctx.org.id, userId: caller.userId }, async (tx) => {
      const connectionId =
        caller.channel.connectionId ??
        (await ensureOrdersApiConnection(tx, {
          orgId: caller.ctx.org.id,
          channelId: caller.channel.id,
          createdBy: caller.userId,
        }));
      await noteOrdersApiActivity(tx, connectionId, error);
    });
  } catch (e) {
    logWarn("orders_api.note_failed", { channelId: caller.channel.id }, e);
  }
}

const listQuery = z
  .object({
    placedFrom: z.iso.datetime({ offset: true }).optional(),
    placedBefore: z.iso.datetime({ offset: true }).optional(),
    limit: z.coerce.number().int().min(1).max(500).default(100),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict();

const batchBody = z
  .object({
    orders: z
      .array(z.unknown())
      .min(1, "Send at least one order.")
      .max(BATCH_MAX, `At most ${BATCH_MAX} orders a batch.`),
    dryRun: z.boolean().optional(),
  })
  .strict();

function badRequest(error: z.ZodError): ApiError {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    if (issue.code === "unrecognized_keys") {
      for (const key of issue.keys) fields[key] ??= "Unknown field.";
      continue;
    }
    fields[issue.path.map(String).join(".") || "input"] ??= issue.message;
  }
  const [first] = Object.entries(fields);
  return new ApiError(
    400,
    "invalid_request",
    first ? `${first[0]}: ${first[1]}` : "Check the request.",
    { fields },
  );
}

async function run(request: Request, route: SiteRoute, caller: Caller, origin: string) {
  const { action } = route;
  const { ctx, channel } = caller;
  const method = request.method.toUpperCase();
  const scoped = <T>(fn: (tx: Transaction) => Promise<T>) =>
    withOrg(getDb(), { orgId: ctx.org.id, userId: caller.userId }, fn);

  if (action.kind === "channel") {
    const connectionId = channel.connectionId;
    const [connection] = connectionId
      ? await scoped((tx) =>
          tx
            .select({ lastSyncedAt: schema.connections.lastSyncedAt })
            .from(schema.connections)
            .where(eq(schema.connections.id, connectionId)),
        )
      : [];
    return {
      channel: channel.marketplaceId,
      name: channel.name,
      currency: channel.currency,
      active: channel.isActive && channel.websitePlatform === "custom",
      ordersFrom: channel.ordersFrom,
      lastReceivedAt: connection?.lastSyncedAt?.toISOString() ?? null,
    };
  }

  if (action.kind === "get") {
    const found = await scoped((tx) => getWebsiteOrder(tx, channel.id, action.orderId));
    if (!found) {
      throw new ApiError(404, "not_found", `This channel has no order ${action.orderId}.`);
    }
    return { id: found.id, url: orderUrl(origin, ctx.org.slug, found.id), order: found.order };
  }

  if (action.kind === "list") {
    const parsed = listQuery.safeParse(await inputOf(request, method));
    if (!parsed.success) throw badRequest(parsed.error);
    const q = parsed.data;
    return scoped((tx) =>
      listWebsiteOrders(tx, channel.id, {
        placedFrom: q.placedFrom ? new Date(q.placedFrom) : undefined,
        placedBefore: q.placedBefore ? new Date(q.placedBefore) : undefined,
        limit: q.limit,
        offset: q.offset,
      }),
    );
  }

  refuseInactive(channel);
  const body = await inputOf(request, method);

  if (action.kind === "put") {
    const saved = await saveOne(caller, body, { orderId: action.orderId, origin });
    if (saved.result === "failed") {
      if (body.dryRun !== true) await noteActivity(caller, saved.error.message);
      throw new ApiError(saved.status, "invalid_request", saved.error.message, {
        fields: saved.error.details.fields,
      });
    }
    if (saved.result !== "valid") await noteActivity(caller, null);
    return saved;
  }

  // Batch: each order on its own, so one bad order doesn't stop the rest.
  const parsed = batchBody.safeParse(body);
  if (!parsed.success) throw badRequest(parsed.error);
  const { orders, dryRun = false } = parsed.data;
  const results: (OrderResult | FailedOrder)[] = [];
  for (const entry of orders) {
    if (entry && typeof entry === "object" && "dryRun" in entry) {
      const orderId = (entry as { orderId?: unknown }).orderId;
      results.push({
        orderId: typeof orderId === "string" ? orderId : null,
        result: "failed",
        error: {
          code: "invalid_request",
          message: "dryRun: Put dryRun beside orders, for the whole batch.",
          details: { fields: { dryRun: "Put dryRun beside orders, for the whole batch." } },
        },
      });
      continue;
    }
    const saved = await saveOne(caller, entry, { dryRun, origin });
    if (saved.result === "failed") {
      const { status: _status, ...failed } = saved;
      results.push(failed);
    } else results.push(saved);
  }
  const count = (...kinds: string[]) => results.filter((r) => kinds.includes(r.result)).length;
  const failed = results.filter((r): r is FailedOrder => r.result === "failed");
  if (!dryRun) {
    if (count("created", "updated", "unchanged", "skipped")) await noteActivity(caller, null);
    const [firstFailed] = failed;
    if (firstFailed) {
      await noteActivity(
        caller,
        `Order ${firstFailed.orderId ?? "without a number"}: ${firstFailed.error.message}`,
      );
    }
  }
  return {
    received: results.length,
    saved: count("created", "updated", "valid"),
    unchanged: count("unchanged"),
    skipped: count("skipped"),
    failed: failed.length,
    results,
  };
}

/** Handles a request on a site route (see `matchSiteRoute`). Never throws. */
export async function handleSiteRequest(request: Request, route: SiteRoute): Promise<Response> {
  const origin = new URL(request.url).origin;
  const write = route.action.kind === "put" || route.action.kind === "batch";
  try {
    const token = bearerToken(request);
    if (!token) {
      throw new ApiError(
        401,
        "missing_api_key",
        "Send the site key as `Authorization: Bearer bkw_…`. Make one on the website channel's page in Bookalyze.",
      );
    }
    const caller = looksLikeChannelKey(token)
      ? await siteCaller(token, route, write)
      : await personCaller(request, route, write);
    const data = await run(request, route, caller, origin);
    return json({ data });
  } catch (error) {
    return errorResponse(toApiError(error, { route: "orders_api", action: route.action.kind }));
  }
}
