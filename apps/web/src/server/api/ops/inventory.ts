import "server-only";
import { listChannelStock } from "@bookalyze/db";
import { z } from "zod";
import { syncAmazonSkusAction } from "@/app/o/[slug]/inventory/products/actions";
import { inOrg } from "@/server/accounting";
import { getInventoryContext } from "@/server/inventory";
import { defineOperation, unwrap } from "../core";
import { company } from "./shared";

export const inventoryOperations = [
  defineOperation({
    name: "list_channel_stock",
    title: "List marketplace stock",
    description:
      'What each marketplace last reported holding for each SKU (Amazon FBA from its inventory report): channel, SKU, ASIN, title, units it can sell now (`fulfillable`), reserved for orders, inbound, unfulfillable, and when it was last seen (`seenAt`). Only SKUs with a reported count. `channel` narrows to one channel by name ("Amazon.ca") or marketplace ID. Run sync_channel_stock first for fresh numbers.',
    access: "read",
    http: "GET /companies/{company}/channel-stock",
    input: z.object({
      company,
      channel: z
        .string()
        .trim()
        .max(100)
        .optional()
        .describe('A channel\'s name ("Amazon.ca") or marketplace ID (A2EUQ1WTGCTBG2).'),
    }),
    run: async ({ input }) => {
      const ctx = await getInventoryContext(input.company);
      const rows = await inOrg(ctx, (tx) => listChannelStock(tx, { channel: input.channel }));
      return rows.map((r) => ({ ...r, seenAt: r.seenAt.toISOString() }));
    },
  }),

  defineOperation({
    name: "sync_channel_stock",
    title: "Bring in marketplace stock",
    description:
      "Asks Amazon for every SKU it holds stock for on each active marketplace and saves the counts, as the Products page's Amazon SKUs button does. Takes up to a minute. Answers how many SKUs and channels were brought in.",
    access: "write",
    module: "inventory",
    http: "POST /companies/{company}/channel-stock/sync",
    input: z.object({ company }),
    run: async ({ input }) => unwrap(await syncAmazonSkusAction(input.company)),
  }),
];
