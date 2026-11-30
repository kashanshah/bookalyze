import "server-only";
import { arAging, invoiceTaxSummary, salesByCustomer, salesByItem } from "@bookalyze/core";
import {
  agingDocuments,
  hasMarketplaceDocuments,
  salesDocuments,
  salesLines,
  taxDocuments,
} from "@bookalyze/db";
import { resolveDate, resolveRange } from "@/app/o/[slug]/accounting/reports/periods";
import { nowIn } from "@/lib/dates";
import { inOrg } from "@/server/accounting";
import type { InvoicingContext } from "@/server/invoicing";
import { fiscalConfigOf } from "@/server/org";

/**
 * Invoicing reports' data, shared by the pages, their CSV downloads and the API so all three show
 * the same numbers for the same parameters. Worked out from documents (not the ledger), so a free
 * company without Accounting has them too. Amounts are in the main currency.
 */

export type InvoicingReportKey = "ar-aging" | "sales-by-customer" | "sales-by-item" | "tax-summary";

export type InvoicingReportQuery = {
  from?: string;
  to?: string;
  date?: string;
  /** "1" counts documents made from marketplace orders too. */
  marketplace?: string;
};

function setup(ctx: InvoicingContext, query: InvoicingReportQuery) {
  return {
    today: nowIn(ctx.profile.timezone).date,
    cfg: fiscalConfigOf(ctx.profile),
    includeMarketplace: query.marketplace === "1" || query.marketplace === "true",
  };
}

/** What customers owe on a day, by how late it is. */
export async function loadArAging(ctx: InvoicingContext, query: InvoicingReportQuery) {
  const { today, cfg, includeMarketplace } = setup(ctx, query);
  const { date, presets } = resolveDate(query, today, cfg);
  const { rows, marketplace } = await inOrg(ctx, async (tx) => ({
    rows: await agingDocuments(tx, { asOf: date, includeMarketplace }),
    marketplace: await hasMarketplaceDocuments(tx),
  }));
  const aging = arAging(rows, { asOf: date, baseCurrency: ctx.profile.baseCurrency });
  return { date, today, presets, includeMarketplace, hasMarketplace: marketplace, aging };
}

export async function loadSalesByCustomer(ctx: InvoicingContext, query: InvoicingReportQuery) {
  const { today, cfg, includeMarketplace } = setup(ctx, query);
  const { from, to, presets } = resolveRange(query, today, cfg);
  const { docs, marketplace } = await inOrg(ctx, async (tx) => ({
    docs: await salesDocuments(tx, { from, to, includeMarketplace }),
    marketplace: await hasMarketplaceDocuments(tx),
  }));
  const report = salesByCustomer(docs, ctx.profile.baseCurrency);
  return { from, to, presets, includeMarketplace, hasMarketplace: marketplace, report };
}

export async function loadSalesByItem(ctx: InvoicingContext, query: InvoicingReportQuery) {
  const { today, cfg, includeMarketplace } = setup(ctx, query);
  const { from, to, presets } = resolveRange(query, today, cfg);
  const { docs, lines, marketplace } = await inOrg(ctx, async (tx) => ({
    docs: await salesDocuments(tx, { from, to, includeMarketplace }),
    lines: await salesLines(tx, { from, to, includeMarketplace }),
    marketplace: await hasMarketplaceDocuments(tx),
  }));
  const report = salesByItem(docs, lines, ctx.profile.baseCurrency);
  return { from, to, presets, includeMarketplace, hasMarketplace: marketplace, report };
}

export async function loadInvoiceTaxSummary(ctx: InvoicingContext, query: InvoicingReportQuery) {
  const { today, cfg, includeMarketplace } = setup(ctx, query);
  const { from, to, presets } = resolveRange(query, today, cfg);
  const { docs, marketplace } = await inOrg(ctx, async (tx) => ({
    docs: await taxDocuments(tx, { from, to, includeMarketplace }),
    marketplace: await hasMarketplaceDocuments(tx),
  }));
  const report = invoiceTaxSummary(docs, ctx.profile.baseCurrency);
  return { from, to, presets, includeMarketplace, hasMarketplace: marketplace, report };
}

/** Where a report's CSV download is, for the same parameters as the page. */
export function invoicingExportHref(
  slug: string,
  report: InvoicingReportKey,
  params: Record<string, string | undefined>,
): string {
  const clean = Object.fromEntries(
    Object.entries(params).filter((e): e is [string, string] => Boolean(e[1])),
  );
  return `/api/o/${slug}/invoicing/reports/${report}?${new URLSearchParams(clean)}`;
}
