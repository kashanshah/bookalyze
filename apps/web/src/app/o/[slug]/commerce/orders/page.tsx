import {
  BUYER_CLAIMS,
  type BuyerClaim,
  CONNECTION_AREA,
  can,
  DEFAULT_PAGE_SIZE,
  fiscalYearFor,
  ORDER_STATUS_GROUPS,
  type OrderStatusGroup,
  orderStatusLabel,
  parseDecimal,
  readPaging,
} from "@bookalyze/core";
import {
  countOrdersNeedingItems,
  hasOrders,
  listOrderConnections,
  listOrders,
  orderFilterChannels,
  orderSyncChannels,
} from "@bookalyze/db";
import { ChevronRight, PackageSearch, Search, Star, Store, X } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Amount } from "@/components/accounting/amount";
import { PageHeader } from "@/components/shell/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { isIsoDate, nowIn } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { inOrg } from "@/server/accounting";
import { getCommerceContext } from "@/server/commerce";
import { fiscalConfigOf, isOrgAdmin } from "@/server/org";
import { OrderDate } from "./order-date";
import { MarketplaceFilter } from "./order-filters";
import { IncludeChannels, StartOrders, SyncOrdersButton } from "./order-sync";
import { refundBadge, statusVariant } from "./status";

export const metadata: Metadata = { title: "Orders" };
/** "Bring in new orders" runs inside this page's server actions. */
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TABS: { key: "" | OrderStatusGroup | "refunded"; label: string }[] = [
  { key: "", label: "All orders" },
  { key: "open", label: "Open" },
  { key: "shipped", label: "Shipped" },
  { key: "cancelled", label: "Cancelled" },
  { key: "refunded", label: "Refunded" },
];

export default async function OrdersPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    status?: string;
    channel?: string;
    q?: string;
    from?: string;
    to?: string;
    page?: string;
    per?: string;
  }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  // Connection screens: a connection action re-renders this page in its own request, so it
  // passes the same area (Review requests only may use it).
  const ctx = await getCommerceContext(slug, CONNECTION_AREA);
  const reviewsOn = can(ctx.plan, ctx.enabledModules, "reviews.manual");
  const { locale, timezone } = ctx.profile;
  const today = nowIn(timezone).date;
  const status = TABS.some((t) => t.key === sp.status)
    ? (sp.status as OrderStatusGroup | "refunded")
    : "";
  const q = (sp.q ?? "").trim().slice(0, 100);
  const from = isIsoDate(sp.from) ? sp.from : "";
  const to = isIsoDate(sp.to) ? sp.to : "";
  const { page, perPage, offset } = readPaging(sp);

  const data = await inOrg(ctx, async (tx) => {
    const { connections, channels } = await listOrderConnections(tx);
    const syncing = await orderSyncChannels(tx);
    const withOrders = await orderFilterChannels(tx);
    const channel = sp.channel && UUID.test(sp.channel) ? sp.channel : "";
    const list = await listOrders(tx, {
      channelId: channel || null,
      statuses: status && status !== "refunded" ? ORDER_STATUS_GROUPS[status] : null,
      refunded: status === "refunded",
      search: q || null,
      from: from || null,
      to: to || null,
      timezone,
      limit: perPage,
      offset,
    });
    // Switched-on channels, plus any channel that has orders (Noon's come in by upload).
    const filterChannels = [
      ...channels.map((c) => ({ id: c.id, name: c.name })),
      ...withOrders.filter((w) => !channels.some((c) => c.id === w.id)),
    ].sort((a, b) => a.name.localeCompare(b.name));
    return {
      connections,
      channels,
      filterChannels,
      syncing,
      channel,
      list,
      any: list.count > 0 || (await hasOrders(tx)),
      waiting: syncing.length ? await countOrdersNeedingItems(tx) : 0,
    };
  });
  const { connections, channels, filterChannels, syncing, channel, list, any, waiting } = data;
  const notStarted = channels.filter((ch) => !syncing.some((s) => s.id === ch.id));
  const canManage = isOrgAdmin(ctx);

  const base = `/o/${slug}/commerce/orders`;
  const href = (over: Record<string, string | number>) => {
    const p = new URLSearchParams();
    const values = {
      status,
      channel,
      q,
      from,
      to,
      per: perPage === DEFAULT_PAGE_SIZE ? "" : perPage,
      page: 1,
      ...over,
    };
    for (const [k, v] of Object.entries(values)) {
      if (v && !(k === "page" && v === 1)) p.set(k, String(v));
    }
    return `${base}${p.size ? `?${p}` : ""}`;
  };
  const filtered = Boolean(status || channel || q || from || to);
  /** Filters beyond the status tab, which "Clear filters" resets. */
  const narrowed = Boolean(channel || q || from || to);
  const clearHref = href({ channel: "", q: "", from: "", to: "" });
  const now = new Date();
  const lastSynced = syncing
    .map((s) => s.ordersSyncedThrough)
    .filter((d): d is Date => Boolean(d))
    .sort((a, b) => a.getTime() - b.getTime())[0];

  const header = (
    <PageHeader
      eyebrow="Commerce"
      title="Orders"
      description="Every order from the places you sell, brought up to date a few times a day. Orders don't change your books: payouts do."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {ctx.activeModules.includes("invoicing") ? (
            <Button asChild variant="outline" size="sm">
              <Link href={`/o/${slug}/invoicing/amazon-requests`}>Amazon requests</Link>
            </Button>
          ) : null}
          {syncing.length ? <SyncOrdersButton slug={slug} /> : null}
        </div>
      }
    />
  );

  // These screens are only for a company with no orders yet: a custom-built site sends its own
  // (apps/marketing/src/content/developers/orders-api.md), with no connection Bookalyze reads from or start date to choose here.
  if ((!connections || !channels.length) && !any) {
    return (
      <div className="grid gap-8">
        {header}
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed p-10 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Store className="size-6" />
          </span>
          <p className="font-medium">
            {connections ? "No marketplace is switched on" : "Connect a marketplace first"}
          </p>
          <p className="max-w-sm text-muted-foreground text-sm">
            {connections
              ? "Switch on the marketplaces you sell in, and their orders can come in."
              : "Connect Amazon Seller Central or eBay, and your orders can come in here."}
          </p>
          <Button asChild variant="outline">
            <Link href={`/o/${slug}/commerce/channels`}>Go to Channels</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (!syncing.length && channels.length && !any) {
    const fy = fiscalYearFor(today, fiscalConfigOf(ctx.profile));
    const earliest = `${Number(today.slice(0, 4)) - 2}${today.slice(4)}`;
    return (
      <div className="grid gap-8">
        {header}
        <StartOrders
          slug={slug}
          defaultFrom={fy.start < earliest ? earliest : fy.start}
          earliest={earliest}
          today={today}
          locale={locale}
          channels={channels.map((c) => c.name)}
          canManage={canManage}
        />
      </div>
    );
  }

  return (
    <div className="grid gap-6">
      {header}

      {syncing.length ? (
        <p className="-mt-2 text-muted-foreground text-sm">
          {[
            lastSynced
              ? `Up to date as of ${new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: timezone }).format(lastSynced)}`
              : "The first orders are on their way",
            waiting
              ? `item details still coming for ${waiting} ${waiting === 1 ? "order" : "orders"}, on their own (Amazon allows about 30 a minute)`
              : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      ) : null}
      {notStarted.length ? (
        <div className="-mt-2 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-primary/5 px-4 py-3 text-sm">
          <span>
            {notStarted.map((c) => c.name).join(", ")}{" "}
            {syncing.length
              ? `${notStarted.length === 1 ? "was" : "were"} switched on later and ${notStarted.length === 1 ? "isn't" : "aren't"} bringing orders in yet.`
              : `${notStarted.length === 1 ? "isn't" : "aren't"} bringing orders in yet.`}
          </span>
          {canManage ? <IncludeChannels slug={slug} /> : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav
          aria-label="Filter orders"
          className="-mx-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0"
        >
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={href({ status: t.key })}
              scroll={false}
              aria-current={t.key === status ? "page" : undefined}
              className={cn(
                "shrink-0 rounded-lg px-3 py-2 font-medium text-sm transition-colors",
                t.key === status
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        <Form
          key={`${channel}|${q}|${from}|${to}`}
          className="grid w-full grid-cols-2 items-center gap-2 sm:flex sm:w-auto sm:flex-wrap"
          action={base}
          scroll={false}
        >
          {status ? <input type="hidden" name="status" value={status} /> : null}
          {filterChannels.length > 1 ? (
            <MarketplaceFilter channels={filterChannels} value={channel} />
          ) : null}
          <Input
            type="date"
            name="from"
            defaultValue={from}
            aria-label="Placed from"
            className="h-9 sm:w-[9.5rem]"
          />
          <span className="hidden text-muted-foreground text-sm sm:inline">to</span>
          <Input
            type="date"
            name="to"
            defaultValue={to}
            aria-label="Placed to"
            className="h-9 sm:w-[9.5rem]"
          />
          <div className="relative col-span-2 row-start-1 min-w-0 sm:row-start-auto sm:w-64">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              name="q"
              defaultValue={q}
              placeholder="Order number, SKU or product"
              aria-label="Search orders"
              className="h-9 ps-9"
            />
          </div>
          <Button type="submit" variant="outline" size="sm" className="col-span-2 h-9">
            Show
          </Button>
          {narrowed ? (
            <Button asChild variant="ghost" size="sm" className="col-span-2 h-9">
              <Link href={clearHref} scroll={false}>
                <X />
                Clear filters
              </Link>
            </Button>
          ) : null}
        </Form>
      </div>

      {list.totals.length ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {list.totals.map((t) => {
            const active = channel === t.channelId;
            const clickable = filterChannels.length > 1;
            const body = (
              <>
                <p className="flex items-center justify-between gap-2 text-muted-foreground text-xs">
                  <span>
                    {t.channelName} sales, not counting cancelled
                    {list.totals.some((o) => o.channelId === t.channelId && o !== t)
                      ? ` (${t.currency})`
                      : ""}
                  </span>
                  {active ? <X className="size-3.5 shrink-0" aria-hidden /> : null}
                </p>
                <p className="mt-1 font-semibold text-xl tracking-tight">
                  <Amount value={t.sales} currency={t.currency} locale={locale} />
                </p>
                <p className="mt-0.5 text-muted-foreground text-xs">
                  {t.sold} {t.sold === 1 ? "order" : "orders"} · {t.units}{" "}
                  {t.units === 1 ? "unit" : "units"}
                  {parseDecimal(t.refunded) > 0n ? (
                    <>
                      {" · "}
                      <span className="text-destructive">
                        <Amount value={t.refunded} currency={t.currency} locale={locale} /> refunded
                      </span>
                    </>
                  ) : null}
                </p>
              </>
            );
            const card = "rounded-2xl border bg-card px-5 py-4 shadow-xs";
            return clickable ? (
              <Link
                key={`${t.channelId}:${t.currency}`}
                href={href({ channel: active ? "" : t.channelId })}
                scroll={false}
                aria-current={active ? "true" : undefined}
                title={active ? "Show every marketplace" : `Show only ${t.channelName}`}
                className={cn(
                  card,
                  "transition-[border-color,box-shadow] hover:border-primary/30 hover:shadow-md",
                  active && "border-primary/50 ring-2 ring-primary/15",
                )}
              >
                {body}
              </Link>
            ) : (
              <div key={`${t.channelId}:${t.currency}`} className={card}>
                {body}
              </div>
            );
          })}
        </div>
      ) : null}

      {list.rows.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed p-10 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <PackageSearch className="size-6" />
          </span>
          <p className="font-medium">{filtered && any ? "No orders match." : "No orders yet"}</p>
          <p className="max-w-sm text-muted-foreground text-sm">
            {filtered && any
              ? "Try another search, dates or tab."
              : "Orders placed since the start date show up here as they come in."}
          </p>
          {narrowed && any ? (
            <Button asChild variant="outline" size="sm">
              <Link href={clearHref} scroll={false}>
                Clear filters
              </Link>
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-xs">
          <div className="hidden gap-4 border-b bg-muted/30 px-5 py-2.5 font-medium text-muted-foreground text-xs uppercase tracking-wider md:grid md:grid-cols-[9.25rem_minmax(0,1fr)_8rem_8rem_1.25rem] xl:grid-cols-[9.25rem_minmax(0,1fr)_8rem_7rem_8rem_1.25rem]">
            <span>Order date</span>
            <span>Order</span>
            <span>Status</span>
            <span className="hidden xl:block">Shipped by</span>
            <span className="text-end">Total</span>
            <span />
          </div>
          <ul className="divide-y">
            {list.rows.map((o, i) => {
              const cancelled = (ORDER_STATUS_GROUPS.cancelled as readonly string[]).includes(
                o.status,
              );
              const refund = refundBadge(o.total, o.refunded);
              const what = o.firstTitle
                ? `${o.firstTitle}${o.lines > 1 ? ` + ${o.lines - 1} more` : ""}`
                : cancelled
                  ? "Cancelled order"
                  : o.units
                    ? `${o.units} ${o.units === 1 ? "item" : "items"}`
                    : "Order";
              return (
                <li
                  key={o.id}
                  className="fade-in-0 animate-in fill-mode-both"
                  style={{ animationDelay: `${Math.min(i, 12) * 20}ms` }}
                >
                  <Link
                    href={`${base}/${o.id}`}
                    className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3.5 transition-colors hover:bg-muted/40 sm:px-5 md:grid-cols-[9.25rem_minmax(0,1fr)_8rem_8rem_1.25rem] xl:grid-cols-[9.25rem_minmax(0,1fr)_8rem_7rem_8rem_1.25rem]"
                  >
                    <OrderDate
                      at={o.purchasedAt}
                      now={now}
                      locale={locale}
                      timezone={timezone}
                      className="hidden md:flex"
                    />
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-sm">{what}</span>
                      <span className="block truncate text-muted-foreground text-xs">
                        <span className="tabular">{o.externalId}</span>
                        {filterChannels.length > 1 ? ` · ${o.channelName}` : ""}
                      </span>
                      <OrderDate
                        at={o.purchasedAt}
                        now={now}
                        locale={locale}
                        timezone={timezone}
                        className="mt-1.5 md:hidden"
                      />
                    </span>
                    <span className="col-start-1 flex flex-wrap gap-1 md:col-start-auto">
                      <Badge variant={statusVariant(o.status)}>
                        {orderStatusLabel(o.status).label}
                      </Badge>
                      {refund ? (
                        <Badge variant="destructive" title={refund.hint}>
                          {refund.label}
                        </Badge>
                      ) : null}
                      {o.buyerClaim ? (
                        <Badge
                          variant="destructive"
                          title={BUYER_CLAIMS[o.buyerClaim as BuyerClaim]?.hint}
                        >
                          {BUYER_CLAIMS[o.buyerClaim as BuyerClaim]?.label ?? "Claim"}
                        </Badge>
                      ) : null}
                      {o.replaced ? (
                        <Badge
                          variant="warning"
                          title="Amazon sent the buyer a replacement for this order"
                        >
                          Replaced
                        </Badge>
                      ) : o.isReplacement ? (
                        <Badge variant="warning" title="Sent to replace another order">
                          Replacement
                        </Badge>
                      ) : null}
                      {reviewsOn && o.reviewStatus === "sent" ? (
                        <Badge variant="outline" title="Amazon sent the buyer its review request">
                          <Star />
                          Review requested
                        </Badge>
                      ) : reviewsOn && !o.reviewStatus && o.reviewEligible ? (
                        <Badge
                          variant="primary"
                          title="Amazon is taking a review request for this order"
                        >
                          <Star />
                          Ready for review
                        </Badge>
                      ) : null}
                    </span>
                    <span className="hidden text-muted-foreground text-sm xl:block">
                      {o.fulfillment === "merchant"
                        ? "You"
                        : o.channelKind === "noon"
                          ? "Noon (FBN)"
                          : o.channelKind === "walmart"
                            ? "Walmart (WFS)"
                            : "Amazon (FBA)"}
                    </span>
                    <span
                      className={cn(
                        "col-start-2 row-span-2 row-start-1 self-start text-end font-medium text-sm md:col-start-auto md:row-span-1 md:row-start-auto md:self-auto",
                        cancelled && "text-muted-foreground line-through",
                      )}
                    >
                      <Amount value={o.total} currency={o.currency} locale={locale} />
                    </span>
                    <ChevronRight className="hidden size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 md:block rtl:rotate-180" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <Pagination
        page={page}
        perPage={perPage}
        total={list.count}
        noun={["order", "orders"]}
        locale={locale}
        query={{ status, channel, q, from, to }}
      />
    </div>
  );
}
