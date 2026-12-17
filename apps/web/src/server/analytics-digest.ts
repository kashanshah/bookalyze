import "server-only";
import {
  addDaysIso,
  can,
  digestDue,
  formatMoney,
  newlyFlagged,
  planReorder,
  verdictSnapshot,
  weekChange,
  weekStartOf,
} from "@bookalyze/core";
import {
  analyticsDigestOrgIds,
  digestOptOutUserIds,
  getAnalyticsDigest,
  getDb,
  getReorderSettings,
  reorderProducts,
  saveAnalyticsDigest,
  schema,
  withOrg,
} from "@bookalyze/db";
import { and, eq, inArray } from "drizzle-orm";
import {
  AnalyticsDigest,
  type DigestHeadline,
  type DigestProduct,
} from "@/emails/analytics-digest";
import { formatDate, nowIn } from "@/lib/dates";
import { skuReason } from "@/lib/sku-reasons";
import type { CommerceContext } from "./commerce";
import { sendEmail } from "./email";
import { env } from "./env";
import { logError } from "./log";
import { loadSystemOrgContext } from "./org";
import { productProfit } from "./product-profit";
import { type ActRow, productsToActOn } from "./sku-analytics";

/**
 * The weekly analytics email (feature `analytics.alerts`, core `analytics/digest.ts`): on Monday
 * morning in each company's time zone, to its owners and admins who haven't switched it off. Only
 * what's new since the last one: products newly Discontinue or Watch, and what to reorder now,
 * under the last seven days against the seven before. Nothing new, no email.
 */

/** Owners and admins of the company, with their user ids (for opting out). */
async function adminRecipients(orgId: string) {
  return getDb()
    .select({ userId: schema.member.userId, email: schema.user.email })
    .from(schema.member)
    .innerJoin(schema.user, eq(schema.user.id, schema.member.userId))
    .where(
      and(eq(schema.member.organizationId, orgId), inArray(schema.member.role, ["owner", "admin"])),
    );
}

function changeLabel(change: number | null, locale: string): string | null {
  if (change === null) return null;
  const pct = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 });
  if (Math.abs(change) < 0.005) return "No change";
  return `${change > 0 ? "▲" : "▼"} ${pct.format(Math.abs(change))}`;
}

async function headlineFor(ctx: CommerceContext, today: string): Promise<DigestHeadline[]> {
  const locale = ctx.profile.locale;
  const [now, before] = [
    await productProfit(ctx, { from: addDaysIso(today, -7), to: addDaysIso(today, -1) }),
    await productProfit(ctx, { from: addDaysIso(today, -14), to: addDaysIso(today, -8) }),
  ];
  const a = now.all;
  const b = before.all;
  if (a.sales === "0" && b.sales === "0" && a.adSpend === "0") return [];
  const money = (v: string | null) => (v === null ? "—" : formatMoney(v, a.currency, locale));
  const rise = (x: string | null, y: string | null) => weekChange(x, y);
  const sales = rise(a.sales, b.sales);
  const profit = rise(a.profitAfterAds, b.profitAfterAds);
  const ads = rise(a.adSpend, b.adSpend);
  return [
    {
      label: "Sales",
      value: money(a.sales),
      change: changeLabel(sales, locale),
      good: sales === null ? null : sales >= 0,
    },
    {
      label: "Profit after ads",
      value: money(a.profitAfterAds),
      change: changeLabel(profit, locale),
      good: profit === null ? null : profit >= 0,
    },
    // More ad spend isn't good or bad on its own.
    { label: "Ad spend", value: money(a.adSpend), change: changeLabel(ads, locale), good: null },
  ];
}

function digestProduct(
  row: ActRow,
  ctx: CommerceContext,
  thresholds: Parameters<typeof skuReason>[2],
): DigestProduct {
  const [first] = row.assessment.flags;
  return {
    name: row.name,
    detail: row.channel ? `${row.channel.name} · ${row.sku}` : "Not sold anywhere in the period",
    reason: first ? skuReason(row, first, thresholds, ctx.profile.locale) : "",
    more: Math.max(0, row.assessment.flags.length - 1),
  };
}

export type DigestResult = "not_due" | "nothing_new" | "no_recipients" | "sent" | "failed";

/** One company's weekly email, if it's due. `force` sends now (for a test from the page). */
export async function sendAnalyticsDigest(
  orgId: string,
  options: { force?: boolean; onlyTo?: string } = {},
): Promise<{ result: DigestResult; emails: number }> {
  const loaded = await loadSystemOrgContext(orgId);
  if (!loaded?.profile || !can(loaded.plan, loaded.enabledModules, "analytics.alerts")) {
    return { result: "not_due", emails: 0 };
  }
  const ctx = loaded as CommerceContext;
  const { timezone, locale } = ctx.profile;
  const { date: today, hour } = nowIn(timezone);
  const scope = { orgId, userId: null };
  const db = getDb();
  const state = await withOrg(db, scope, (tx) => getAnalyticsDigest(tx));
  if (!options.force && !digestDue({ today, hour, lastWeekOf: state?.lastWeekOf ?? null })) {
    return { result: "not_due", emails: 0 };
  }
  const weekOf = weekStartOf(today);

  const act = await productsToActOn(ctx, { from: addDaysIso(today, -89), to: today });
  const flagged = newlyFlagged(
    state?.verdicts ?? null,
    act.rows.map((row) => ({ key: row.key, verdict: row.assessment.verdict, row })),
  );
  const { settings, stock } = await withOrg(db, scope, async (tx) => ({
    settings: await getReorderSettings(tx),
    stock: await reorderProducts(tx, { timezone, today }),
  }));
  const n = new Intl.NumberFormat(locale);
  const reorder = stock
    .map((p) => ({
      name: p.name,
      plan: planReorder({
        today,
        dailyUnits: p.dailyUnits,
        inStock: p.inStock,
        onOrder: p.onOrder,
        leadTimeDays: p.leadTimeDays ?? settings.leadTimeDays,
        coverDays: settings.coverDays,
        minimumOrder: p.minimumOrder,
        casePack: p.casePack,
      }),
    }))
    .filter((p) => p.plan.status === "order_now" && p.plan.orderQuantity > 0)
    .sort((a, b) => (a.plan.orderBy ?? "").localeCompare(b.plan.orderBy ?? ""))
    .map((p) => ({
      name: p.name,
      quantity: `${n.format(p.plan.orderQuantity)} ${p.plan.orderQuantity === 1 ? "unit" : "units"}`,
      orderBy: p.plan.orderBy ? formatDate(p.plan.orderBy, locale, "medium") : "now",
    }));

  const snapshot = verdictSnapshot(
    act.rows.map((r) => ({ key: r.key, verdict: r.assessment.verdict })),
  );
  const done = (sent: boolean) =>
    withOrg(db, scope, (tx) =>
      saveAnalyticsDigest(tx, { orgId, weekOf, verdicts: snapshot, sent }),
    );

  if (!flagged.discontinue.length && !flagged.watch.length && !reorder.length) {
    if (!options.force) await done(false);
    return { result: "nothing_new", emails: 0 };
  }

  const optedOut = await withOrg(db, scope, (tx) => digestOptOutUserIds(tx));
  const recipients = (await adminRecipients(orgId)).filter(
    (r) => !optedOut.has(r.userId) && (!options.onlyTo || r.userId === options.onlyTo),
  );
  if (!recipients.length) {
    if (!options.force) await done(false);
    return { result: "no_recipients", emails: 0 };
  }

  const base = `${env().BETTER_AUTH_URL}/o/${ctx.org.slug}`;
  const range = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
  const props = {
    organizationName: ctx.org.name,
    weekLabel: range.formatRange(day(addDaysIso(today, -7)), day(addDaysIso(today, -1))),
    url: `${base}/analytics`,
    reorderUrl: `${base}/inventory/reorder`,
    headline: await headlineFor(ctx, today),
    discontinue: flagged.discontinue.map((f) => digestProduct(f.row, ctx, act.thresholds)),
    watch: flagged.watch.map((f) => digestProduct(f.row, ctx, act.thresholds)),
    reorder,
  };
  const subject = [
    props.discontinue.length ? `${props.discontinue.length} to discontinue` : null,
    props.watch.length ? `${props.watch.length} to watch` : null,
    reorder.length ? `${reorder.length} to reorder` : null,
  ]
    .filter(Boolean)
    .join(", ");

  let sent = 0;
  for (const r of recipients) {
    try {
      await sendEmail({
        to: r.email,
        subject: `Your week: ${subject}`,
        react: AnalyticsDigest(props),
      });
      sent += 1;
    } catch (error) {
      // One bad address mustn't stop the others.
      logError("analytics_digest.email_failed", error, { orgId });
    }
  }
  // Nobody reached: try again on the next run rather than skipping the week.
  if (!sent) return { result: "failed", emails: 0 };
  // A test send from the page doesn't count as this week's email.
  if (!options.force) await done(true);
  return { result: "sent", emails: sent };
}

/** Every company whose weekly email is due, within a time budget. */
export async function sendDueAnalyticsDigests(budgetMs: number) {
  const started = Date.now();
  let checked = 0;
  let sent = 0;
  for (const orgId of await analyticsDigestOrgIds(getDb())) {
    if (Date.now() - started > budgetMs) break;
    try {
      const result = await sendAnalyticsDigest(orgId);
      checked += 1;
      sent += result.emails;
    } catch (error) {
      // One company's failure mustn't stop the others.
      logError("analytics_digest.company_failed", error, { orgId });
    }
  }
  return { checked, sent };
}
