"use client";

import {
  guessWebsitePlatform,
  WEBSITE_PLATFORM_INFO,
  WEBSITE_PLATFORMS,
  type WebsitePlatform,
  websiteHost,
  websiteUrl,
} from "@bookalyze/core";
import {
  CircleAlert,
  ExternalLink,
  Globe,
  KeyRound,
  PlugZap,
  Plus,
  RefreshCw,
  Unplug,
} from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
  addWebsiteChannelAction,
  connectShopifyAction,
  connectWooAction,
  disconnectWebsiteAction,
  setWebsitePlatformAction,
  testWebsiteAction,
} from "../actions";
import { CustomSite, type CustomSiteView } from "./custom-site";
import type { ExistingChannel } from "./ebay";

const platformOptions = WEBSITE_PLATFORMS.map((p) => ({
  value: p,
  label: WEBSITE_PLATFORM_INFO[p].label,
  description: WEBSITE_PLATFORM_INFO[p].hint,
}));

/** Adds the company's own website as a channel: its address, what runs it and its currency. */
export function AddWebsiteForm({
  slug,
  channels,
  currencies,
  onDone,
  onBack,
}: {
  slug: string;
  /** Websites already added, by host. */
  channels: ExistingChannel[];
  /** Every currency, the company's main one first. */
  currencies: { code: string; name: string }[];
  onDone: (channelId: string) => void;
  onBack: () => void;
}) {
  const [address, setAddress] = useState("");
  const [name, setName] = useState("");
  const [platform, setPlatform] = useState<string>("");
  const [currency, setCurrency] = useState(currencies[0]?.code ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const host = websiteHost(address);
  const existing = host ? channels.find((c) => c.marketplaceId === host) : undefined;
  const typeAddress = (value: string) => {
    setAddress(value);
    // A myshopify.com address says what runs it.
    const guess = websiteHost(value);
    const guessed = guess ? guessWebsitePlatform(guess) : null;
    if (guessed && !platform) setPlatform(guessed);
  };
  return (
    <form
      className="grid gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (existing?.isActive) {
          setErrors({ address: "This website is already one of your channels." });
          return;
        }
        start(async () => {
          const result = await addWebsiteChannelAction(slug, {
            address,
            name: name.trim() || undefined,
            platform,
            currency,
          });
          if (!result.ok) {
            setErrors(result.errors ?? {});
            if (!result.errors) toast.error(result.message);
            return;
          }
          toast.success(result.created ? `${result.name} added` : `${result.name} switched on`, {
            description: result.created
              ? "Link its SKUs to your products on Products."
              : "It keeps everything it had before.",
          });
          onDone(result.channelId);
        });
      }}
    >
      <DialogHeader>
        <DialogTitle>Add your website</DialogTitle>
        <DialogDescription>
          Your own online store is a channel too, beside your marketplaces. Each site is its own
          channel.
        </DialogDescription>
      </DialogHeader>
      <Field
        label="Website address"
        htmlFor="website-address"
        error={errors.address}
        hint={
          existing && !existing.isActive
            ? "You had this site before. Adding it switches it back on with its history."
            : "Where customers shop, like yourshop.com."
        }
      >
        <Input
          id="website-address"
          value={address}
          onChange={(e) => typeAddress(e.target.value)}
          placeholder="yourshop.com"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={Boolean(errors.address)}
          required
        />
      </Field>
      <Field
        label="Name"
        htmlFor="website-name"
        error={errors.name}
        hint="How it shows in Orders and Channel profit. Left empty, it's the address."
      >
        <Input
          id="website-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={host ?? "Your shop"}
          maxLength={80}
          aria-invalid={Boolean(errors.name)}
        />
      </Field>
      <Field
        label="What runs the site?"
        htmlFor="website-platform"
        error={errors.platform}
        hint="It decides how the site's orders reach Bookalyze."
      >
        <Combobox
          id="website-platform"
          value={platform}
          placeholder="Choose one"
          onChange={setPlatform}
          invalid={Boolean(errors.platform)}
          options={platformOptions}
        />
      </Field>
      <Field
        label="Currency"
        htmlFor="website-currency"
        error={errors.currency}
        hint={
          existing && !existing.isActive
            ? "It keeps the currency it had."
            : "The currency the site's prices are in. It can't be changed later."
        }
      >
        <Combobox
          id="website-currency"
          value={currency}
          onChange={setCurrency}
          invalid={Boolean(errors.currency)}
          searchPlaceholder="Search currencies"
          options={currencies.map((c) => ({
            value: c.code,
            label: `${c.code} · ${c.name}`,
            keywords: c.name,
          }))}
        />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? <Spinner /> : <Plus />}
          Add website
        </Button>
      </DialogFooter>
    </form>
  );
}

/** A website's connection, as its page shows it (never the key itself). */
export type WebsiteConnectionView = {
  provider: "woocommerce" | "shopify";
  status: string;
  lastSyncedAt: string | null;
  lastError: string | null;
  /** WooCommerce: the store's address and the key's last characters. */
  baseUrl: string | null;
  keyEnding: string | null;
  /** Shopify: the store, its name, its currency, and whether older orders can be read. */
  shop: string | null;
  shopName: string | null;
  currency: string | null;
  allOrders: boolean;
};

const STEPS = "grid list-decimal gap-1.5 ps-5 text-muted-foreground text-sm leading-relaxed";

/** Pasting a WooCommerce read-only key. */
function WooConnectForm({
  slug,
  channel,
  baseUrl,
  onDone,
  onCancel,
}: {
  slug: string;
  channel: { id: string; name: string; host: string };
  baseUrl: string | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [address, setAddress] = useState(baseUrl ?? websiteUrl(channel.host));
  const [consumerKey, setKey] = useState("");
  const [consumerSecret, setSecret] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-4 rounded-xl border bg-background/60 px-4 py-4"
      onSubmit={(e) => {
        e.preventDefault();
        setErrors({});
        setMessage(null);
        start(async () => {
          const result = await connectWooAction(slug, {
            channelId: channel.id,
            address,
            consumerKey,
            consumerSecret,
          });
          if (!result.ok) {
            setErrors(result.errors ?? {});
            if (!result.errors) setMessage(result.message);
            return;
          }
          toast.success(result.replaced ? "Key replaced" : `${channel.name} connected`, {
            description: "WooCommerce answered. Choose a start date on Orders to bring orders in.",
          });
          onDone();
        });
      }}
    >
      <div>
        <p className="font-medium text-sm">Make a read-only key in WordPress</p>
        <ol className={`${STEPS} mt-2`}>
          <li>
            In your WordPress admin, open WooCommerce → Settings → Advanced → REST API and choose
            Add key.
          </li>
          <li>
            Describe it as Bookalyze, pick an administrator or shop manager as the user, and set
            Permissions to Read.
          </li>
          <li>Choose Generate API key, then copy the consumer key and secret here.</li>
        </ol>
      </div>
      <Field
        label="Store address"
        htmlFor="woo-address"
        error={errors.address}
        hint="Where WordPress lives. Include the folder if the shop is in one, like yourshop.com/store."
      >
        <Input
          id="woo-address"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={Boolean(errors.address)}
          required
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Consumer key"
          htmlFor="woo-key"
          error={errors.consumerKey}
          hint="Starts with ck_"
        >
          <Input
            id="woo-key"
            value={consumerKey}
            onChange={(e) => setKey(e.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={Boolean(errors.consumerKey)}
            required
          />
        </Field>
        <Field
          label="Consumer secret"
          htmlFor="woo-secret"
          error={errors.consumerSecret}
          hint="Starts with cs_. Kept encrypted."
        >
          <Input
            id="woo-secret"
            type="password"
            value={consumerSecret}
            onChange={(e) => setSecret(e.target.value)}
            autoComplete="off"
            aria-invalid={Boolean(errors.consumerSecret)}
            required
          />
        </Field>
      </div>
      {message ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2 text-sm"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
          {message}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? <Spinner /> : <PlugZap />}
          Check and connect
        </Button>
      </div>
    </form>
  );
}

/** Pasting a Shopify app's credentials. */
function ShopifyConnectForm({
  slug,
  channel,
  shop: knownShop,
  onDone,
  onCancel,
}: {
  slug: string;
  channel: { id: string; name: string; host: string; currency: string };
  shop: string | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [shop, setShop] = useState(
    knownShop ?? (channel.host.endsWith(".myshopify.com") ? channel.host : ""),
  );
  const [mode, setMode] = useState<"client" | "token">("client");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-4 rounded-xl border bg-background/60 px-4 py-4"
      onSubmit={(e) => {
        e.preventDefault();
        setErrors({});
        setMessage(null);
        start(async () => {
          const result = await connectShopifyAction(
            slug,
            mode === "client"
              ? { channelId: channel.id, shop, clientId, clientSecret }
              : { channelId: channel.id, shop, accessToken },
          );
          if (!result.ok) {
            setErrors(result.errors ?? {});
            if (!result.errors) setMessage(result.message);
            return;
          }
          toast.success(result.replaced ? "Keys replaced" : `${result.shopName} connected`, {
            description:
              result.currency !== channel.currency
                ? `Heads up: the store sells in ${result.currency}, and this channel is in ${channel.currency}.`
                : result.allOrders
                  ? "Shopify answered. Choose a start date on Orders to bring orders in."
                  : "Shopify answered. Without the read_all_orders scope, only the last 60 days of orders can be read.",
          });
          onDone();
        });
      }}
    >
      <div>
        <p className="font-medium text-sm">Make an app for your own store</p>
        {mode === "client" ? (
          <ol className={`${STEPS} mt-2`}>
            <li>
              In your Shopify admin, open Settings → Apps → Develop apps, and build an app in the
              Dev Dashboard. Call it Bookalyze.
            </li>
            <li>
              In the app's version, add the scope <code>read_orders</code>, then release it. Add{" "}
              <code>read_all_orders</code> too for orders older than 60 days, if Shopify accepts it.
            </li>
            <li>
              Shopify counts orders as customer data: in the app's Settings → Access requests, open
              Protected customer data, choose Customer data and save.
            </li>
            <li>Install the app on your store.</li>
            <li>Copy the Client ID and Client secret from the app's Settings here.</li>
          </ol>
        ) : (
          <p className="mt-2 text-muted-foreground text-sm leading-relaxed">
            For a custom app made in the Shopify admin before 2026: paste its Admin API access
            token. The app needs the <code>read_orders</code> scope, and{" "}
            <code>read_all_orders</code> for orders older than 60 days.
          </p>
        )}
      </div>
      <Field
        label="Shopify address"
        htmlFor="shopify-shop"
        error={errors.shop}
        hint="The store's own myshopify.com address, under Settings → Domains. Not your custom domain."
      >
        <Input
          id="shopify-shop"
          value={shop}
          onChange={(e) => setShop(e.target.value)}
          placeholder="your-store.myshopify.com"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={Boolean(errors.shop)}
          required
        />
      </Field>
      {mode === "client" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Client ID" htmlFor="shopify-client-id" error={errors.clientId}>
            <Input
              id="shopify-client-id"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={Boolean(errors.clientId)}
              required
            />
          </Field>
          <Field
            label="Client secret"
            htmlFor="shopify-client-secret"
            error={errors.clientSecret}
            hint="Kept encrypted."
          >
            <Input
              id="shopify-client-secret"
              type="password"
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              autoComplete="off"
              aria-invalid={Boolean(errors.clientSecret)}
              required
            />
          </Field>
        </div>
      ) : (
        <Field
          label="Admin API access token"
          htmlFor="shopify-token"
          error={errors.accessToken}
          hint="Starts with shpat_. Kept encrypted."
        >
          <Input
            id="shopify-token"
            type="password"
            value={accessToken}
            onChange={(e) => setAccessToken(e.target.value)}
            autoComplete="off"
            aria-invalid={Boolean(errors.accessToken)}
            required
          />
        </Field>
      )}
      <button
        type="button"
        className="justify-self-start text-muted-foreground text-xs underline underline-offset-4 transition-colors hover:text-foreground"
        onClick={() => {
          setMode(mode === "client" ? "token" : "client");
          setErrors({});
        }}
      >
        {mode === "client"
          ? "I have an older custom app with an access token"
          : "I have a Client ID and secret instead"}
      </button>
      {message ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2 text-sm"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
          {message}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? <Spinner /> : <PlugZap />}
          Check and connect
        </Button>
      </div>
    </form>
  );
}

/**
 * The site behind a website channel: its address, what runs it (changeable while it isn't
 * connected, for a site that moves), and its connection: a WooCommerce key or a Shopify app.
 */
export function WebsiteSite({
  slug,
  locale,
  channel,
  connection,
  custom,
  canManage,
}: {
  slug: string;
  locale: string;
  channel: { id: string; name: string; host: string; platform: WebsitePlatform; currency: string };
  connection: WebsiteConnectionView | null;
  /** A custom-built site's Orders API connection (null for Shopify and WooCommerce). */
  custom: { site: CustomSiteView; today: string; isActive: boolean } | null;
  canManage: boolean;
}) {
  const [pending, start] = useTransition();
  const [connecting, setConnecting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<"test" | "disconnect" | null>(null);
  const info = WEBSITE_PLATFORM_INFO[channel.platform];
  const live =
    connection && connection.status !== "disconnected" && connection.provider === channel.platform
      ? connection
      : null;
  const connectable = channel.platform !== "custom";
  const customSite = channel.platform === "custom" ? (custom?.site ?? null) : null;
  // What runs the site is locked while it's connected, either way.
  const locked = Boolean(live) || Boolean(customSite?.connected);
  const change = (platform: string) =>
    start(async () => {
      const result = await setWebsitePlatformAction(slug, channel.id, platform);
      if (!result.ok) return void toast.error(result.message);
      toast.success("Saved", { description: result.label });
    });
  const test = () =>
    start(async () => {
      setBusy("test");
      const result = await testWebsiteAction(slug, channel.id);
      setBusy(null);
      if (!result.ok) return void toast.error(result.message);
      toast.success(`${info.label} answered`, { description: "The connection works." });
    });
  const disconnect = () =>
    start(async () => {
      setBusy("disconnect");
      const result = await disconnectWebsiteAction(slug, channel.id);
      setBusy(null);
      if (!result.ok) return void toast.error(result.message);
      setConfirming(false);
      toast.success("Site disconnected", {
        description: `The key is deleted. ${channel.name} and everything brought in stay.`,
      });
    });
  const checked = live?.lastSyncedAt
    ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(
        new Date(live.lastSyncedAt),
      )
    : null;
  return (
    <section
      aria-labelledby="website-heading"
      className="fade-in-0 grid animate-in gap-5 rounded-2xl border bg-card px-5 py-5 shadow-xs"
    >
      <div className="flex flex-wrap items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Globe className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="website-heading" className="font-semibold">
            The website
          </h2>
          <a
            href={websiteUrl(channel.host)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex max-w-full items-center gap-1 text-muted-foreground text-sm transition-colors hover:text-foreground"
          >
            <span className="truncate">{channel.host}</span>
            <ExternalLink className="size-3.5 shrink-0" />
          </a>
        </div>
        {customSite ? (
          customSite.connected ? (
            customSite.lastError || !custom?.isActive ? (
              <Badge variant="warning">Needs attention</Badge>
            ) : (
              <Badge variant="success">Connected</Badge>
            )
          ) : (
            <Badge variant="outline">Not connected</Badge>
          )
        ) : live ? (
          live.status === "error" ? (
            <Badge variant="warning">Needs attention</Badge>
          ) : (
            <Badge variant="success">Connected</Badge>
          )
        ) : (
          <Badge variant="outline">Not connected</Badge>
        )}
      </div>
      <div className="max-w-sm">
        <Field
          label="What runs the site?"
          htmlFor={`platform-${channel.id}`}
          hint={locked ? "Disconnect the site to change this." : info.hint}
        >
          <Combobox
            id={`platform-${channel.id}`}
            aria-label={`What runs ${channel.name}`}
            value={channel.platform}
            onChange={change}
            options={platformOptions}
            disabled={!canManage || pending || locked}
          />
        </Field>
      </div>

      {live ? (
        <div className="grid gap-3 rounded-xl border bg-background/60 px-4 py-3.5">
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1 basis-56">
              <p className="font-medium text-sm">
                {live.provider === "shopify"
                  ? (live.shopName ?? live.shop ?? "Shopify store")
                  : (live.baseUrl ?? "WooCommerce store")}
              </p>
              <p className="text-muted-foreground text-xs leading-relaxed">
                {[
                  live.provider === "shopify" ? live.shop : null,
                  live.keyEnding ? `Key ending ${live.keyEnding}` : null,
                  checked ? `Last checked ${checked}` : "Not checked yet",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={test} disabled={pending}>
                {busy === "test" ? <Spinner /> : <RefreshCw />}
                Test connection
              </Button>
              {canManage ? (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setConnecting(true)}
                    disabled={pending}
                  >
                    <KeyRound />
                    Replace key
                  </Button>
                  <Button
                    variant={confirming ? "destructive" : "ghost"}
                    size="sm"
                    onClick={() => (confirming ? disconnect() : setConfirming(true))}
                    disabled={pending}
                  >
                    {busy === "disconnect" ? <Spinner /> : <Unplug />}
                    {confirming ? "Click again to disconnect" : "Disconnect"}
                  </Button>
                </>
              ) : null}
            </div>
          </div>
          {live.lastError ? (
            <p className="flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2 text-sm">
              <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
              {live.lastError}
            </p>
          ) : live.provider === "shopify" && !live.allOrders ? (
            <p className="flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2 text-sm">
              <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
              Shopify only shows this app the last 60 days of orders. For older ones, add the
              read_all_orders scope to the app (an app in a Shopify Partner organization has to
              request it under Access requests first), release it, then use Replace key.
            </p>
          ) : null}
          {live.provider === "shopify" && live.currency && live.currency !== channel.currency ? (
            <p className="flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2 text-sm">
              <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
              The store sells in {live.currency}, and this channel is in {channel.currency}. Add the
              site again with the right currency so its reports add up.
            </p>
          ) : null}
          <p className="text-muted-foreground text-sm leading-relaxed">
            Orders and refunds are read from the site a few times a day, and whenever you choose
            Sync on{" "}
            <Link
              href={`/o/${slug}/commerce/orders`}
              className="underline underline-offset-4 hover:text-foreground"
            >
              Orders
            </Link>
            . Choose a start date there the first time.
          </p>
        </div>
      ) : null}

      {connecting && canManage && connectable ? (
        channel.platform === "shopify" ? (
          <ShopifyConnectForm
            slug={slug}
            channel={channel}
            shop={live?.shop ?? null}
            onDone={() => setConnecting(false)}
            onCancel={() => setConnecting(false)}
          />
        ) : (
          <WooConnectForm
            slug={slug}
            channel={channel}
            baseUrl={live?.baseUrl ?? null}
            onDone={() => setConnecting(false)}
            onCancel={() => setConnecting(false)}
          />
        )
      ) : null}

      {customSite && custom ? (
        <CustomSite
          slug={slug}
          locale={locale}
          channel={{ id: channel.id, name: channel.name, isActive: custom.isActive }}
          site={customSite}
          canManage={canManage}
          today={custom.today}
        />
      ) : null}

      {!live && !connecting && !customSite ? (
        <div className="rounded-xl border border-dashed bg-muted/30 px-4 py-3.5">
          <p className="font-medium text-sm">How its orders come in</p>
          <p className="mt-1 text-muted-foreground text-sm leading-relaxed">{info.orders}</p>
          {connectable && canManage ? (
            <Button className="mt-3" size="sm" onClick={() => setConnecting(true)}>
              <PlugZap />
              Connect {info.label.replace(/ \(.*\)$/, "")}
            </Button>
          ) : (
            <p className="mt-2 text-muted-foreground text-xs leading-relaxed">
              An admin of the company can connect the site.
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}
