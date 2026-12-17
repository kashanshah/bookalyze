import {
  AMAZON_MARKETPLACES,
  amazonAdsAssignment,
  amazonAdsProfileLabel,
  amazonAdsSavedProfiles,
  amazonAdsStoreOptions,
  CONNECTION_AREA,
  can,
  isFulfilmentMode,
  isWebsitePlatform,
  noonReportInputs,
} from "@bookalyze/core";
import {
  adsBroughtInThrough,
  amazonAccountBlockers,
  amazonAccountContents,
  channelRemovalBlockers,
  countWebsiteOrders,
  describeBlockers,
  getChannel,
  getEbayConnection,
  getNoonConnection,
  getOrdersApiConnection,
  getWalmartConnection,
  getWebsiteConnection,
  listAmazonAdsConnections,
  listAmazonConnections,
  listChannelKeys,
  listWalmartAdsConnections,
  listWalmartSettlements,
  schema,
} from "@bookalyze/db";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { ArrowLeft, ArrowRight, BookCheck, ListOrdered, ReceiptText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { nowIn } from "@/lib/dates";
import { inOrg } from "@/server/accounting";
import { amazonAdsApp } from "@/server/amazon-ads";
import { getCommerceContext } from "@/server/commerce";
import { ebayApp } from "@/server/ebay";
import { env } from "@/server/env";
import { isOrgAdmin } from "@/server/org";
import { walmartAdsApp } from "@/server/walmart-ads";
import { AmazonAccount } from "../amazon";
import { AmazonAdsConnectNotice, AmazonAdsPanel, type AmazonAdsView } from "../amazon-ads";
import { EbayAccount, EbayConnectNotice } from "../ebay";
import { NoonAccount, type NoonConnectionView, NoonFulfilment } from "../noon";
import { PLATFORMS } from "../platforms";
import {
  WalmartAccount,
  type WalmartConnectionView,
  WalmartFulfilment,
  WalmartSettlements,
  WalmartWfsStock,
} from "../walmart";
import { WalmartAdsPanel } from "../walmart-ads";
import { type WebsiteConnectionView, WebsiteSite } from "../website";
import { ChannelSwitch, RemoveAmazonAccount, RemoveChannel, StockSwitch } from "./channel-settings";

export const metadata: Metadata = { title: "Channel" };

/** A website's connection for its page: what's shown, never the key. */
function websiteView(c: {
  provider: string;
  status: string;
  settings: Record<string, unknown>;
  lastSyncedAt: Date | null;
  lastError: string | null;
}): WebsiteConnectionView {
  const text = (v: unknown) => (typeof v === "string" && v ? v : null);
  return {
    provider: c.provider === "shopify" ? "shopify" : "woocommerce",
    status: c.status,
    lastSyncedAt: c.lastSyncedAt?.toISOString() ?? null,
    lastError: c.lastError,
    baseUrl: text(c.settings.baseUrl),
    keyEnding: text(c.settings.keyEnding),
    shop: text(c.settings.shop),
    shopName: text(c.settings.shopName),
    currency: text(c.settings.currency),
    allOrders: c.settings.allOrders === true,
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One channel's own page: switch it on or off, its platform's settings (who ships a Noon
 * country's orders…), and the account behind it with its credentials.
 */
export default async function ChannelPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  /**
   * `ebay` or `ads` (connected, declined, failed) and `message`: eBay's or Amazon Ads' callback
   * sending the admin back.
   */
  searchParams: Promise<{ ebay?: string; ads?: string; message?: string }>;
}) {
  const { slug, id } = await params;
  const sp = await searchParams;
  if (!UUID.test(id)) notFound();
  // Connection screens: a connection action re-renders this page in its own request, so it
  // passes the same area (Review requests only may use it).
  const ctx = await getCommerceContext(slug, CONNECTION_AREA);
  const canManage = isOrgAdmin(ctx);
  const data = await inOrg(ctx, async (tx) => {
    const channel = await getChannel(tx, id);
    if (!channel) return null;
    return {
      channel,
      amazon:
        channel.kind === "amazon"
          ? ((await listAmazonConnections(tx)).find((c) => c.id === channel.connectionId) ?? null)
          : null,
      ads: channel.kind === "amazon" ? await listAmazonAdsConnections(tx) : [],
      amazonChannels:
        channel.kind === "amazon"
          ? await tx
              .select({
                id: schema.salesChannels.id,
                marketplaceId: schema.salesChannels.marketplaceId,
              })
              .from(schema.salesChannels)
              .where(eq(schema.salesChannels.kind, "amazon"))
          : [],
      adsThrough:
        channel.kind === "amazon" || channel.kind === "walmart"
          ? (await adsBroughtInThrough(tx)).get(channel.id)
          : undefined,
      walmartAds:
        channel.kind === "walmart"
          ? ((await listWalmartAdsConnections(tx)).find(
              (c) => c.settings.channelId === channel.id && c.status !== "disconnected",
            ) ?? null)
          : null,
      website: channel.kind === "website" ? await getWebsiteConnection(tx, channel.id) : null,
      // A custom-built site's Orders API connection, live keys and the orders it sent.
      custom:
        channel.kind === "website" && channel.websitePlatform === "custom"
          ? {
              connection: await getOrdersApiConnection(tx, channel.id),
              keys: (await listChannelKeys(tx, channel.id)).filter((k) => !k.revokedAt),
              orders: await countWebsiteOrders(tx, channel.id),
            }
          : null,
      noon: channel.kind === "noon" ? await getNoonConnection(tx) : null,
      ebay: channel.kind === "ebay" ? await getEbayConnection(tx) : null,
      walmart:
        channel.kind === "walmart"
          ? await getWalmartConnection(tx, channel.marketplaceId ?? "")
          : null,
      walmartSettlements:
        channel.kind === "walmart" ? await listWalmartSettlements(tx, channel.id) : [],
      // What WFS holds for the channel, as last brought in.
      wfs:
        channel.kind === "walmart"
          ? (
              await tx
                .select({
                  skus: sql<number>`count(*)::int`,
                  sellable: sql<number>`coalesce(sum(${schema.channelSkus.fulfillable}), 0)::int`,
                  held: sql<number>`coalesce(sum(${schema.channelSkus.reserved}), 0)::int`,
                })
                .from(schema.channelSkus)
                .where(
                  and(
                    eq(schema.channelSkus.channelId, channel.id),
                    isNotNull(schema.channelSkus.fulfillable),
                  ),
                )
            )[0]
          : undefined,
      // What removing the whole Amazon account would take, and what keeps it from going.
      amazonRemoval:
        channel.kind === "amazon" && channel.connectionId && canManage
          ? {
              blockers: await amazonAccountBlockers(tx, channel.connectionId),
              contents: await amazonAccountContents(tx, channel.connectionId),
            }
          : null,
      blockers: channel.kind === "amazon" ? [] : await channelRemovalBlockers(tx, channel.id),
    };
  });
  if (!data) notFound();
  const { channel: ch } = data;
  // A disconnected Amazon account's marketplaces are hidden, like its orders.
  if (ch.kind === "amazon" && (!data.amazon || data.amazon.status === "disconnected")) notFound();

  const { locale } = ctx.profile;
  const base = `/o/${slug}/commerce`;
  const platform = PLATFORMS[ch.kind];
  const country = ch.country
    ? (new Intl.DisplayNames(locale, { type: "region" }).of(ch.country) ?? ch.country)
    : null;
  const money = can(ctx.plan, ctx.enabledModules, "commerce.settlements");

  return (
    <div className="grid gap-6">
      <Link
        href={`${base}/channels`}
        className="-mb-2 inline-flex w-fit items-center gap-1.5 text-muted-foreground text-sm transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4 rtl:rotate-180" />
        All channels
      </Link>
      <PageHeader
        eyebrow={platform.label}
        title={ch.name}
        description={[country, ch.currency, ch.isActive ? null : "Switched off"]
          .filter(Boolean)
          .join(" · ")}
        actions={
          <Button variant="outline" asChild>
            <Link href={`${base}/orders?channel=${ch.id}`}>
              <ListOrdered />
              Its orders
            </Link>
          </Button>
        }
      />

      <section
        aria-labelledby="channel-heading"
        className="fade-in-0 grid animate-in gap-5 rounded-2xl border bg-card px-5 py-5 shadow-xs"
      >
        <div>
          <h2 id="channel-heading" className="font-semibold">
            This channel
          </h2>
          <p className="text-muted-foreground text-sm">
            {ch.kind === "ebay"
              ? "You ship eBay orders yourself."
              : ch.kind === "noon"
                ? "Noon country settings."
                : ch.kind === "walmart"
                  ? "Walmart country settings."
                  : ch.kind === "website"
                    ? "You ship your website's orders yourself."
                    : "Amazon marketplace settings."}
          </p>
        </div>
        <ChannelSwitch
          slug={slug}
          channel={ch}
          canManage={canManage}
          label={ch.kind === "amazon" ? `Bring in orders from ${ch.name}` : `Use ${ch.name}`}
          hint={
            ch.kind === "amazon"
              ? "Switched on, its orders come in by themselves. Switched off, it keeps everything brought in so far."
              : "Switch it off if you stop selling there. It keeps everything brought in so far."
          }
        />
        <StockSwitch
          slug={slug}
          canManage={canManage}
          channel={{ id: ch.id, shipsFromStock: ch.shipsFromStock }}
        />
        {ch.kind === "noon" ? (
          <div className="max-w-sm">
            <NoonFulfilment
              slug={slug}
              canManage={canManage}
              channel={{
                id: ch.id,
                name: ch.name,
                fulfilment: ch.fulfilment && isFulfilmentMode(ch.fulfilment) ? ch.fulfilment : null,
              }}
            />
          </div>
        ) : null}
        {ch.kind === "walmart" ? (
          <div className="max-w-sm">
            <WalmartFulfilment
              slug={slug}
              canManage={canManage}
              channel={{
                id: ch.id,
                name: ch.name,
                fulfilment: ch.fulfilment && isFulfilmentMode(ch.fulfilment) ? ch.fulfilment : null,
              }}
            />
          </div>
        ) : null}
        {canManage && ch.kind !== "amazon" ? (
          <RemoveChannel
            slug={slug}
            channel={{ id: ch.id, name: ch.name, kind: ch.kind }}
            blocked={data.blockers.length ? describeBlockers(data.blockers) : null}
          />
        ) : null}
      </section>

      {ch.kind === "amazon" && data.amazon ? (
        <AmazonAccount
          slug={slug}
          locale={locale}
          canManage={canManage}
          channelId={ch.id}
          connection={{
            id: data.amazon.id,
            name: data.amazon.name,
            status: data.amazon.status,
            region: String(data.amazon.settings.region ?? ""),
            storeName:
              typeof data.amazon.settings.storeName === "string"
                ? data.amazon.settings.storeName
                : null,
            lastSyncedAt: data.amazon.lastSyncedAt?.toISOString() ?? null,
            lastError: data.amazon.lastError,
            channels: data.amazon.channels.map((c) => ({
              id: c.id,
              name: c.name,
              country: c.country,
              currency: c.currency,
              isActive: c.isActive,
            })),
          }}
        />
      ) : null}

      {ch.kind === "amazon" && data.amazon && money ? (
        <>
          <AmazonAdsPanel
            slug={slug}
            locale={locale}
            canManage={canManage}
            channelId={ch.id}
            channelName={ch.name}
            configured={Boolean(amazonAdsApp())}
            connection={adsView(data.ads, ch, data.amazonChannels)}
            through={data.adsThrough?.through ?? null}
            pending={data.adsThrough?.pending ?? 0}
            reportError={data.adsThrough?.lastError ?? null}
            profitHref={`${base}/profit/products?channel=${ch.id}`}
          />
          <AmazonAdsConnectNotice
            result={sp.ads ?? null}
            message={typeof sp.message === "string" ? sp.message : null}
          />
        </>
      ) : null}

      {ch.kind === "amazon" && data.amazon && data.amazonRemoval ? (
        <RemoveAmazonAccount
          slug={slug}
          account={{
            id: data.amazon.id,
            name: data.amazon.name,
            marketplaces: data.amazon.channels.map((c) => c.name),
            anyActive: data.amazon.channels.some((c) => c.isActive),
          }}
          blockers={data.amazonRemoval.blockers}
          contents={data.amazonRemoval.contents}
        />
      ) : null}

      {ch.kind === "noon" ? (
        <>
          <NoonAccount
            slug={slug}
            locale={locale}
            canManage={canManage}
            country={ch.country}
            connection={noonView(data.noon)}
          />
          {money ? (
            <nav
              aria-label="Noon in your books"
              className="overflow-hidden rounded-2xl border bg-card shadow-xs"
            >
              <LinkRow
                href={`${base}/noon`}
                icon={<ReceiptText />}
                title="Noon transactions"
                text="Every sale, fee and subsidy Noon paid or charged, month by month: bring in the past year from Noon's API, or upload the transaction view."
              />
              <LinkRow
                href={`${base}/noon/accounts`}
                icon={<BookCheck />}
                title="How Noon posts"
                text="The accounts each kind of Noon line goes to, and when posting starts."
              />
            </nav>
          ) : null}
        </>
      ) : null}

      {ch.kind === "website" && ch.marketplaceId && isWebsitePlatform(ch.websitePlatform) ? (
        <WebsiteSite
          slug={slug}
          locale={locale}
          canManage={canManage}
          channel={{
            id: ch.id,
            name: ch.name,
            host: ch.marketplaceId,
            platform: ch.websitePlatform,
            currency: ch.currency,
          }}
          connection={data.website ? websiteView(data.website) : null}
          custom={
            data.custom
              ? {
                  isActive: ch.isActive,
                  today: nowIn(ctx.profile.timezone).date,
                  site: {
                    channelUrl: new URL(
                      `/api/v1/companies/${slug}/channels/${ch.marketplaceId}`,
                      env().BETTER_AUTH_URL,
                    ).href,
                    ordersFrom: ch.ordersFrom,
                    connected: Boolean(
                      data.custom.connection && data.custom.connection.status !== "disconnected",
                    ),
                    lastReceivedAt: data.custom.connection?.lastSyncedAt?.toISOString() ?? null,
                    lastError: data.custom.connection?.lastError ?? null,
                    orders: data.custom.orders,
                    keys: data.custom.keys.map((k) => ({
                      id: k.id,
                      name: k.name,
                      prefix: k.prefix,
                      createdBy: k.createdByName,
                      createdAt: k.createdAt.toISOString(),
                      lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
                    })),
                  },
                }
              : null
          }
        />
      ) : null}

      {ch.kind === "walmart" ? (
        <WalmartAccount
          slug={slug}
          locale={locale}
          canManage={canManage}
          channel={{ id: ch.id, name: ch.name }}
          connection={walmartView(data.walmart)}
        />
      ) : null}
      {ch.kind === "walmart" && ch.fulfilment !== "seller" ? (
        <WalmartWfsStock
          slug={slug}
          locale={locale}
          channelId={ch.id}
          canManage={canManage}
          connected={Boolean(data.walmart && data.walmart.status !== "disconnected")}
          broughtInAt={ch.skusSyncedAt?.toISOString() ?? null}
          stock={data.wfs ?? null}
          stockHref={
            can(ctx.plan, ctx.enabledModules, "inventory.cogs")
              ? `/o/${slug}/inventory/stock`
              : null
          }
        />
      ) : null}
      {ch.kind === "walmart" && money ? (
        <WalmartAdsPanel
          slug={slug}
          locale={locale}
          canManage={canManage}
          channelId={ch.id}
          configured={Boolean(walmartAdsApp())}
          connected={Boolean(data.walmart && data.walmart.status !== "disconnected")}
          connection={
            data.walmartAds
              ? {
                  status: data.walmartAds.status,
                  advertiserId: String(data.walmartAds.settings.advertiserId ?? ""),
                  lastSyncedAt: data.walmartAds.lastSyncedAt?.toISOString() ?? null,
                  lastError: data.walmartAds.lastError,
                }
              : null
          }
          through={data.adsThrough?.through ?? null}
          pending={data.adsThrough?.pending ?? 0}
          reportError={data.adsThrough?.lastError ?? null}
          profitHref={`${base}/profit/products?channel=${ch.id}`}
        />
      ) : null}
      {ch.kind === "walmart" && money ? (
        <WalmartSettlements
          slug={slug}
          locale={locale}
          channelId={ch.id}
          canManage={canManage}
          connected={Boolean(data.walmart && data.walmart.status !== "disconnected")}
          settlements={data.walmartSettlements.map((s) => ({
            id: s.id,
            reportDate: s.reportDate,
            periodFrom: s.periodFrom,
            periodTo: s.periodTo,
            currency: s.currency,
            payout: s.payout,
            rows: s.rows,
            uploaded: s.source === "upload",
          }))}
        />
      ) : null}

      {ch.kind === "ebay" ? (
        <>
          <EbayAccount
            slug={slug}
            locale={locale}
            canManage={canManage}
            channelId={ch.id}
            configured={Boolean(ebayApp())}
            connection={
              data.ebay
                ? {
                    status: data.ebay.status,
                    username:
                      typeof data.ebay.settings.username === "string"
                        ? data.ebay.settings.username
                        : null,
                    marketplace:
                      typeof data.ebay.settings.marketplace === "string"
                        ? data.ebay.settings.marketplace
                        : null,
                    lastSyncedAt: data.ebay.lastSyncedAt?.toISOString() ?? null,
                    lastError: data.ebay.lastError,
                  }
                : null
            }
          />
          <EbayConnectNotice
            result={sp.ebay ?? null}
            message={typeof sp.message === "string" ? sp.message : null}
          />
          {money ? (
            <nav
              aria-label="eBay in your books"
              className="overflow-hidden rounded-2xl border bg-card shadow-xs"
            >
              <LinkRow
                href={`${base}/ebay`}
                icon={<ReceiptText />}
                title="eBay money"
                text="Every sale, fee, refund and shipping label on your eBay account, month by month, brought in from eBay a year back."
              />
            </nav>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function LinkRow({
  href,
  icon,
  title,
  text,
}: {
  href: string;
  icon: React.ReactNode;
  title: string;
  text: string;
}) {
  return (
    <Link
      href={href}
      className="group flex items-center gap-3 border-b px-5 py-3.5 text-sm transition-colors last:border-b-0 hover:bg-muted/40"
    >
      <span className="shrink-0 text-primary [&_svg]:size-4">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="font-medium">{title}</span>
        <span className="block text-muted-foreground text-xs">{text}</span>
      </span>
      <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 rtl:rotate-180" />
    </Link>
  );
}

/**
 * What the channel's page says about Amazon Ads: the store this channel takes its ads from (core
 * amazonAdsAssignment), or the stores to choose between when the company's logins see several.
 */
function adsView(
  connections: Awaited<ReturnType<typeof listAmazonAdsConnections>>,
  channel: { id: string; marketplaceId: string | null },
  channels: { id: string; marketplaceId: string | null }[],
): AmazonAdsView | null {
  const region = AMAZON_MARKETPLACES.find((m) => m.id === channel.marketplaceId)?.region;
  const inRegion = connections.filter((x) => x.settings.region === region);
  if (!inRegion.length) return null;
  const a = amazonAdsAssignment(inRegion, channel, channels);
  const c =
    (a.kind === "assigned" ? inRegion.find((x) => x.id === a.connectionId) : undefined) ??
    inRegion.find((x) => x.status !== "disconnected") ??
    inRegion[0];
  if (!c) return null;
  const mine = a.kind === "assigned" ? a.profile : null;
  const options = amazonAdsStoreOptions(inRegion, channel);
  return {
    status: c.status,
    accountName: mine ? amazonAdsProfileLabel(mine) : null,
    matches: a.kind !== "none",
    profileId: mine?.profileId ?? null,
    choices:
      options.length > 1 || a.kind === "choose"
        ? options.map((o) => ({
            value: o.profile.profileId,
            label: amazonAdsProfileLabel(o.profile),
          }))
        : [],
    others: amazonAdsSavedProfiles(c.settings)
      .filter((p) => p.marketplaceId !== channel.marketplaceId && p.accountType === "seller")
      .map((p) => AMAZON_MARKETPLACES.find((m) => m.id === p.marketplaceId)?.name ?? p.countryCode)
      .filter((name, i, all) => all.indexOf(name) === i),
    logins: inRegion.filter((x) => x.status !== "disconnected").length,
    lastSyncedAt: c.lastSyncedAt?.toISOString() ?? null,
    lastError: c.lastError,
  };
}

function noonView(c: Awaited<ReturnType<typeof getNoonConnection>>): NoonConnectionView | null {
  if (!c) return null;
  const reports = Array.isArray(c.settings.reports)
    ? c.settings.reports.filter((r): r is string => typeof r === "string")
    : [];
  const params =
    c.settings.reportParams && typeof c.settings.reportParams === "object"
      ? (c.settings.reportParams as Record<string, unknown>)
      : {};
  return {
    status: c.status,
    projectCode: typeof c.settings.projectCode === "string" ? c.settings.projectCode : null,
    lastSyncedAt: c.lastSyncedAt?.toISOString() ?? null,
    lastError: c.lastError,
    reports: reports.length,
    reportCodes: reports,
    reportInputs: Object.fromEntries(
      Object.entries(params).map(([code, spec]) => [code, noonReportInputs(spec)]),
    ),
    payoutsReport: c.settings.payoutsReport === true,
  };
}

function walmartView(
  c: Awaited<ReturnType<typeof getWalmartConnection>>,
): WalmartConnectionView | null {
  if (!c) return null;
  const scopes =
    c.settings.scopes && typeof c.settings.scopes === "object"
      ? (c.settings.scopes as WalmartConnectionView["scopes"])
      : null;
  return {
    status: c.status,
    clientIdEnding:
      typeof c.settings.clientIdEnding === "string" ? c.settings.clientIdEnding : null,
    scopes,
    lastSyncedAt: c.lastSyncedAt?.toISOString() ?? null,
    lastError: c.lastError,
  };
}
