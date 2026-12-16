"use server";

import { gunzipSync } from "node:zlib";
import {
  CONNECTION_AREA,
  checkWebsiteOrder,
  fileProblem,
  ORDERS_FILE_LIMITS,
  readOrdersFile,
} from "@bookalyze/core";
import {
  ChannelKeyError,
  createChannelKey,
  deleteWebsiteOrders,
  disconnectOrdersApi,
  ensureOrdersApiConnection,
  getChannel,
  revokeChannelKey,
  saveWebsiteOrder,
  schema,
  type Transaction,
  WebsiteOrderDeletionError,
} from "@bookalyze/db";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isIsoDate, nowIn } from "@/lib/dates";
import { inOrg } from "@/server/accounting";
import { audit } from "@/server/audit";
import { getCommerceContext } from "@/server/commerce";
import { env } from "@/server/env";
import { isOrgAdmin } from "@/server/org";
import type { CommerceResult } from "./actions";

/**
 * A custom-built site's connection to the Orders API (apps/marketing/src/content/developers/orders-api.md): its start date, its
 * site keys, disconnecting it and deleting the orders it sent while testing. Owners and admins,
 * on a plan that allows changing connections.
 */

const ids = z.object({ channelId: z.string().uuid() });

async function adminContext(slug: string) {
  const ctx = await getCommerceContext(slug, CONNECTION_AREA);
  return {
    ctx,
    denied: isOrgAdmin(ctx)
      ? null
      : ({ ok: false, message: "Only owners and admins can connect a site." } as const),
  };
}

function revalidate(slug: string) {
  revalidatePath(`/o/${slug}/commerce`, "layout");
}

/** The channel's address in the API: what the site sends its orders to. */
function channelUrl(slug: string, host: string) {
  return new URL(`/api/v1/companies/${slug}/channels/${host}`, env().BETTER_AUTH_URL).href;
}

/** A custom site's channel, or a message saying why it isn't one. */
async function customSite(
  tx: Transaction,
  channelId: string,
): Promise<
  { ok: true; channel: typeof schema.salesChannels.$inferSelect } | { ok: false; message: string }
> {
  const channel = await getChannel(tx, channelId);
  if (!channel) return { ok: false, message: "This channel no longer exists." };
  if (channel.kind !== "website" || channel.websitePlatform !== "custom") {
    return { ok: false, message: "Site keys are for custom-built websites." };
  }
  return { ok: true, channel };
}

/**
 * The first day whose orders the site's channel takes. Orders placed before it are answered
 * `skipped`, so a site can send its whole history and Bookalyze keeps what's wanted.
 */
export async function setSiteStartDateAction(
  slug: string,
  channelId: string,
  from: string,
): Promise<CommerceResult> {
  const { ctx, denied } = await adminContext(slug);
  if (denied) return denied;
  if (!ids.safeParse({ channelId }).success) return { ok: false, message: "Unknown channel." };
  const today = nowIn(ctx.profile.timezone).date;
  if (!isIsoDate(from)) {
    return { ok: false, message: "Choose a start date.", errors: { from: "Choose a date." } };
  }
  if (from > today) {
    return {
      ok: false,
      message: "The start date can't be in the future.",
      errors: { from: "Choose today or earlier." },
    };
  }
  const result = await inOrg(ctx, async (tx) => {
    const site = await customSite(tx, channelId);
    if (!site.ok) return site;
    await tx
      .update(schema.salesChannels)
      .set({ ordersFrom: from })
      .where(eq(schema.salesChannels.id, channelId));
    await audit(tx, {
      orgId: ctx.org.id,
      actorUserId: ctx.session.user.id,
      action: "channel.orders_from_changed",
      entityType: "sales_channel",
      entityId: channelId,
      before: { ordersFrom: site.channel.ordersFrom },
      after: { ordersFrom: from },
    });
    return { ok: true as const };
  });
  if (!result.ok) return result;
  revalidate(slug);
  return { ok: true };
}

const keySchema = z.object({
  channelId: z.string().uuid(),
  name: z
    .string()
    .trim()
    .min(1, "Name the key, like Live site.")
    .max(80, "Keep the name under 80 characters."),
});

/**
 * Makes a site key and connects the site (its Orders API connection). The secret is returned
 * once, with the channel URL; Bookalyze keeps only its hash.
 */
export async function createSiteKeyAction(
  slug: string,
  channelId: string,
  name: string,
): Promise<CommerceResult<{ secret: string; prefix: string; channelUrl: string }>> {
  const { ctx, denied } = await adminContext(slug);
  if (denied) return denied;
  const parsed = keySchema.safeParse({ channelId, name });
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Check the key's name.";
    return { ok: false, message, errors: { name: message } };
  }
  try {
    const made = await inOrg(ctx, async (tx) => {
      const site = await customSite(tx, parsed.data.channelId);
      if (!site.ok) return site;
      if (!site.channel.ordersFrom) {
        return { ok: false as const, message: "Choose the start date first." };
      }
      if (!site.channel.marketplaceId) {
        return { ok: false as const, message: "This site has no address. Add it again." };
      }
      await ensureOrdersApiConnection(tx, {
        orgId: ctx.org.id,
        channelId: parsed.data.channelId,
        createdBy: ctx.session.user.id,
      });
      const key = await createChannelKey(tx, {
        orgId: ctx.org.id,
        channelId: parsed.data.channelId,
        name: parsed.data.name,
        createdBy: ctx.session.user.id,
      });
      await audit(tx, {
        orgId: ctx.org.id,
        actorUserId: ctx.session.user.id,
        action: "channel_key.created",
        entityType: "channel_key",
        entityId: key.id,
        after: { channelId: parsed.data.channelId, name: parsed.data.name, prefix: key.prefix },
      });
      return {
        ok: true as const,
        secret: key.secret,
        prefix: key.prefix,
        channelUrl: channelUrl(ctx.org.slug, site.channel.marketplaceId),
      };
    });
    if (!made.ok) return made;
    revalidate(slug);
    return made;
  } catch (error) {
    if (error instanceof ChannelKeyError) return { ok: false, message: error.message };
    throw error;
  }
}

/** Revokes a site key: the site's next request with it is refused. */
export async function revokeSiteKeyAction(
  slug: string,
  channelId: string,
  keyId: string,
): Promise<CommerceResult> {
  const { ctx, denied } = await adminContext(slug);
  if (denied) return denied;
  const parsed = z
    .object({ channelId: z.string().uuid(), keyId: z.string().uuid() })
    .safeParse({ channelId, keyId });
  if (!parsed.success) return { ok: false, message: "Unknown key." };
  const done = await inOrg(ctx, async (tx) => {
    const revoked = await revokeChannelKey(tx, parsed.data.channelId, parsed.data.keyId);
    if (revoked) {
      await audit(tx, {
        orgId: ctx.org.id,
        actorUserId: ctx.session.user.id,
        action: "channel_key.revoked",
        entityType: "channel_key",
        entityId: parsed.data.keyId,
        after: { channelId: parsed.data.channelId },
      });
    }
    return revoked;
  });
  if (!done) return { ok: false, message: "This key is already revoked." };
  revalidate(slug);
  return { ok: true };
}

/**
 * Disconnects a custom site: every key is revoked and what runs the site can change again. Its
 * orders stay.
 */
export async function disconnectSiteAction(
  slug: string,
  channelId: string,
): Promise<CommerceResult<{ revoked: number }>> {
  const { ctx, denied } = await adminContext(slug);
  if (denied) return denied;
  if (!ids.safeParse({ channelId }).success) return { ok: false, message: "Unknown channel." };
  const done = await inOrg(ctx, async (tx) => {
    const result = await disconnectOrdersApi(tx, channelId);
    if (result) {
      await audit(tx, {
        orgId: ctx.org.id,
        actorUserId: ctx.session.user.id,
        action: "connection.disconnected",
        entityType: "connection",
        entityId: result.connectionId,
        after: { provider: "orders_api", channelId, keysRevoked: result.revoked },
      });
    }
    return result;
  });
  if (!done) return { ok: false, message: "This site isn't connected." };
  revalidate(slug);
  return { ok: true, revoked: done.revoked };
}

/**
 * Deletes every order the site sent, keeping the channel, its keys and its start date: for
 * clearing test orders before going live. Refused once a cost of goods sold month counts them.
 */
export async function deleteSiteOrdersAction(
  slug: string,
  channelId: string,
): Promise<CommerceResult<{ deleted: number }>> {
  const { ctx, denied } = await adminContext(slug);
  if (denied) return denied;
  if (!ids.safeParse({ channelId }).success) return { ok: false, message: "Unknown channel." };
  try {
    const deleted = await inOrg(ctx, async (tx) => {
      const n = await deleteWebsiteOrders(tx, channelId);
      if (n) {
        await audit(tx, {
          orgId: ctx.org.id,
          actorUserId: ctx.session.user.id,
          action: "orders.deleted",
          entityType: "sales_channel",
          entityId: channelId,
          after: { source: "orders_api", orders: n },
        });
      }
      return n;
    });
    revalidate(slug);
    return { ok: true, deleted };
  } catch (error) {
    if (error instanceof WebsiteOrderDeletionError) return { ok: false, message: error.message };
    throw error;
  }
}

/** What became of one order in an uploaded file. */
export type FileOrderResult = {
  orderId: string;
  /** The file's row of the order's first line. */
  row: number;
  /**
   * new / existing: what saving would do (checking only). created / updated / unchanged /
   * skipped: what saving did. refused: it isn't saved, and `problem` says why.
   */
  result: "new" | "existing" | "created" | "updated" | "unchanged" | "skipped" | "refused";
  problem: string | null;
  warnings: string[];
};

export type OrdersFileSummary = {
  orders: FileOrderResult[];
  ignoredColumns: string[];
  saved: boolean;
};

/**
 * Checks, or saves, an orders file for a custom site (core `readOrdersFile`): each order goes
 * through the API's own checks and is kept like one the site sent. The browser sends the file
 * gzipped, with `save` "1" to keep the orders (otherwise nothing is written). Orders placed before
 * the channel's start date are skipped, as by the API.
 */
export async function ordersFileAction(
  slug: string,
  form: FormData,
): Promise<CommerceResult<OrdersFileSummary>> {
  const { ctx, denied } = await adminContext(slug);
  if (denied) return denied;
  const channelId = form.get("channelId");
  const fileName = String(form.get("fileName") ?? "").slice(0, 200);
  const save = form.get("save") === "1";
  const packed = form.get("file");
  if (!ids.safeParse({ channelId }).success || !(packed instanceof Blob)) {
    return { ok: false, message: "Choose a file to upload." };
  }
  let text: string;
  try {
    text = gunzipSync(Buffer.from(await packed.arrayBuffer()), {
      maxOutputLength: ORDERS_FILE_LIMITS.bytes,
    }).toString("utf-8");
  } catch {
    return {
      ok: false,
      message: `This file couldn't be read, or is over ${ORDERS_FILE_LIMITS.bytes / 1024 / 1024} MB. Save it as CSV and try again.`,
    };
  }

  const result = await inOrg(ctx, async (tx) => {
    const site = await customSite(tx, String(channelId));
    if (!site.ok) return site;
    const { channel } = site;
    if (!channel.ordersFrom) {
      return { ok: false as const, message: "Choose the date orders start from first." };
    }
    const file = readOrdersFile(text, {
      timeZone: ctx.profile.timezone,
      channelCurrency: channel.currency,
    });
    if (!file.ok) return file;

    const now = new Date();
    const orders: FileOrderResult[] = [];
    for (const entry of file.orders) {
      const row = entry.rows[0] ?? 0;
      const check = checkWebsiteOrder(entry.order, { now, channelCurrency: channel.currency });
      if (!check.ok) {
        const [field, message] = Object.entries(check.fields)[0] ?? ["", "Check the order."];
        const at = fileProblem(field, entry);
        orders.push({
          orderId: entry.orderId,
          row,
          result: "refused",
          problem: `Row ${at.row}${at.column ? `, ${at.column}` : ""}: ${message}`,
          warnings: [],
        });
        continue;
      }
      const saved = await saveWebsiteOrder(tx, {
        orgId: ctx.org.id,
        channelId: channel.id,
        ordersFrom: channel.ordersFrom,
        order: check.order,
        dryRun: !save,
      });
      const warnings = [
        ...check.warnings.map((w) => w.message),
        ...saved.removedRefunds.map(
          (id) => `Refund ${id} was in an earlier copy and isn't in this one, so it's removed.`,
        ),
      ];
      orders.push({
        orderId: entry.orderId,
        row,
        result: saved.result === "valid" ? (saved.id ? "existing" : "new") : saved.result,
        problem:
          saved.reason === "before_start_date"
            ? "Placed before the date orders start from."
            : saved.reason === "older_copy"
              ? "Bookalyze has a newer copy of this order (its updatedAt is later)."
              : null,
        warnings,
      });
    }
    if (save) {
      const count = (r: FileOrderResult["result"]) => orders.filter((o) => o.result === r).length;
      await audit(tx, {
        orgId: ctx.org.id,
        actorUserId: ctx.session.user.id,
        action: "orders.imported",
        entityType: "sales_channel",
        entityId: channel.id,
        after: {
          fileName,
          created: count("created"),
          updated: count("updated"),
          unchanged: count("unchanged"),
          skipped: count("skipped"),
          refused: count("refused"),
        },
      });
    }
    return {
      ok: true as const,
      orders,
      ignoredColumns: file.ignoredColumns,
      saved: save,
    };
  });
  if (result.ok && save) revalidate(slug);
  return result;
}
