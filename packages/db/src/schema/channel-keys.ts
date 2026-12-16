import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { organization, user } from "./auth";
import { salesChannels } from "./commerce";
import { tenantIsolationPolicy } from "./tenancy";

/**
 * Site keys: how a custom-built website sends its orders to the Orders API
 * (docs/ORDERS-API.md). Unlike API keys (`api_keys`), a site key belongs to one website channel,
 * not to a person: it keeps working when the person who made it leaves, and it can only send and
 * read that channel's orders.
 *
 * The secret looks like `bkw_` + 43 URL-safe characters. Only its SHA-256 hash is stored; the
 * secret is shown once, when it's made. Keys are revoked, not deleted, so the list shows what
 * was used when; removing the channel deletes them with its orders.
 *
 * Checking a key on a request goes through `channel_key_lookup()` (SECURITY DEFINER), which finds
 * one key by its hash before the company is known.
 */
export const channelKeys = pgTable(
  "channel_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    channelId: uuid("channel_id").notNull(),
    /** What it's for, e.g. "Live site" or "Staging". */
    name: text("name").notNull(),
    /** The start of the secret ("bkw_" and a few characters), to recognise it in a list. */
    prefix: text("prefix").notNull(),
    /** SHA-256 of the whole secret, hex. */
    keyHash: text("key_hash").notNull().unique("channel_keys_key_hash_key"),
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("channel_keys_org_id_key").on(t.organizationId, t.id),
    index("channel_keys_channel_idx").on(t.channelId),
    foreignKey({
      name: "channel_keys_channel_fk",
      columns: [t.organizationId, t.channelId],
      foreignColumns: [salesChannels.organizationId, salesChannels.id],
    }).onDelete("cascade"),
    check("channel_keys_name_present", sql`length(trim(${t.name})) between 1 and 80`),
    tenantIsolationPolicy("channel_keys", t.organizationId),
  ],
);
