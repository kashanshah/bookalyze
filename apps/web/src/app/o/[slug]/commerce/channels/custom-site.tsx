"use client";

import {
  CalendarDays,
  CircleAlert,
  CircleCheck,
  Copy,
  KeyRound,
  PlugZap,
  Plus,
  Trash2,
  Unplug,
} from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { formatDate } from "@/lib/dates";
import { SITE_URL } from "@/lib/site";
import {
  createSiteKeyAction,
  deleteSiteOrdersAction,
  disconnectSiteAction,
  revokeSiteKeyAction,
  setSiteStartDateAction,
} from "../site-actions";
import { OrdersFile } from "./orders-file";

/** The developer guide for the Orders API, on bookalyze.com (apps/marketing). */
const ORDERS_API_DOCS_URL = `${SITE_URL}/developers/orders-api`;

/** Live site keys a channel can have at once (db MAX_CHANNEL_KEYS). */
const MAX_KEYS = 5;

export type CustomSiteView = {
  /** The channel's address in the API. */
  channelUrl: string;
  ordersFrom: string | null;
  /** A live Orders API connection: a key was made and the site isn't disconnected. */
  connected: boolean;
  lastReceivedAt: string | null;
  lastError: string | null;
  /** Orders the site sent through the API. */
  orders: number;
  /** Live keys, newest first. */
  keys: {
    id: string;
    name: string;
    prefix: string;
    createdBy: string | null;
    createdAt: string;
    lastUsedAt: string | null;
  }[];
};

/** A key just made: its secret is shown this once. */
type MadeKey = { secret: string; channelUrl: string; name: string };

async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} copied`);
  } catch {
    toast.error(`Couldn't copy. Select the ${what.toLowerCase()} and copy it.`);
  }
}

function CopyLine({ label, value, what }: { label: string; value: string; what: string }) {
  return (
    <div className="grid gap-1.5">
      <p className="font-medium text-xs">{label}</p>
      <div className="flex min-w-0 items-start gap-2">
        <code className="min-w-0 flex-1 break-all rounded-lg border bg-muted/40 px-3 py-2 font-mono text-xs leading-relaxed">
          {value}
        </code>
        <Button
          size="sm"
          variant="outline"
          onClick={() => copy(value, what)}
          aria-label={`Copy the ${what.toLowerCase()}`}
        >
          <Copy />
          <span className="max-sm:sr-only">Copy</span>
        </Button>
      </div>
    </div>
  );
}

/**
 * A custom-built site's connection to the Orders API, on its channel page: choose the first day
 * its orders count from, make a site key (shown once, with the channel URL and a request to try),
 * then its keys, when orders last arrived or were refused, deleting test orders, and
 * disconnecting.
 */
export function CustomSite({
  slug,
  locale,
  channel,
  site,
  canManage,
  today,
}: {
  slug: string;
  locale: string;
  channel: { id: string; name: string; isActive: boolean };
  site: CustomSiteView;
  canManage: boolean;
  today: string;
}) {
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [made, setMade] = useState<MadeKey | null>(null);
  const [addingKey, setAddingKey] = useState(false);
  const [editingDate, setEditingDate] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);

  const when = (iso: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(
      new Date(iso),
    );
  const run = (tag: string, fn: () => Promise<void>) =>
    start(async () => {
      setBusy(tag);
      await fn();
      setBusy(null);
      setConfirm(null);
    });

  const revoke = (id: string, name: string) =>
    run(`revoke:${id}`, async () => {
      const result = await revokeSiteKeyAction(slug, channel.id, id);
      if (!result.ok) return void toast.error(result.message);
      toast.success("Key revoked", { description: `${name} can't send orders any more.` });
    });
  const disconnect = () =>
    run("disconnect", async () => {
      const result = await disconnectSiteAction(slug, channel.id);
      if (!result.ok) return void toast.error(result.message);
      setMade(null);
      toast.success("Site disconnected", {
        description: `Its ${result.revoked === 1 ? "key is" : "keys are"} revoked. ${channel.name} and its orders stay.`,
      });
    });
  const deleteOrders = () =>
    run("delete", async () => {
      const result = await deleteSiteOrdersAction(slug, channel.id);
      if (!result.ok) return void toast.error(result.message);
      toast.success(`${result.deleted} ${result.deleted === 1 ? "order" : "orders"} deleted`, {
        description: "The channel, its keys and its start date stay.",
      });
    });
  const twoStep = (tag: string, action: () => void) => () =>
    confirm === tag ? action() : setConfirm(tag);

  // Deleting test orders: there whether or not the site is still connected.
  const deleteBox =
    canManage && site.orders ? (
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed px-4 py-3">
        <div className="min-w-0 flex-1 basis-56">
          <p className="font-medium text-sm">Testing your site?</p>
          <p className="text-muted-foreground text-xs leading-relaxed">
            Delete its {site.orders} {site.orders === 1 ? "order" : "orders"} before you go live,
            whether the site sent them or a file brought them in. The channel and its start date
            stay, and its keys too if it's connected. This can't be undone.
          </p>
        </div>
        <Button
          variant={confirm === "delete" ? "destructive" : "outline"}
          size="sm"
          onClick={twoStep("delete", deleteOrders)}
          disabled={pending}
        >
          {busy === "delete" ? <Spinner /> : <Trash2 />}
          {confirm === "delete"
            ? `Click again to delete ${site.orders} ${site.orders === 1 ? "order" : "orders"}`
            : "Delete its orders"}
        </Button>
      </div>
    ) : null;

  // Uploading a file of orders: with or without the API, once the start date is chosen.
  const fileBox = canManage ? (
    <OrdersFile
      slug={slug}
      channelId={channel.id}
      ready={Boolean(site.ordersFrom) && !editingDate}
      docsUrl={ORDERS_API_DOCS_URL}
    />
  ) : null;

  if (!canManage && !site.connected) {
    return (
      <Explainer>
        <p className="mt-2 text-muted-foreground text-xs leading-relaxed">
          An admin of the company can connect the site.
        </p>
      </Explainer>
    );
  }

  // Not connected: the start date, then the first key.
  if (!site.connected && !made) {
    return (
      <div className="grid gap-4 rounded-xl border border-dashed bg-muted/30 px-4 py-4">
        <div>
          <p className="font-medium text-sm">Connect the site</p>
          <p className="mt-1 text-muted-foreground text-sm leading-relaxed">
            Your site sends each order to Bookalyze when it's paid, changes or is refunded, using a
            site key. The key reaches this website's orders and nothing else, so it's safe on your
            web server.
          </p>
        </div>
        <ol className="grid gap-4">
          <Step n={1} done={Boolean(site.ordersFrom) && !editingDate} title="Choose the start date">
            {site.ordersFrom && !editingDate ? (
              <p className="flex flex-wrap items-center gap-x-2 text-muted-foreground text-sm">
                Orders placed from {formatDate(site.ordersFrom, locale)}
                <Button
                  variant="link"
                  size="sm"
                  className="h-auto p-0"
                  onClick={() => setEditingDate(true)}
                >
                  Change
                </Button>
              </p>
            ) : (
              <StartDateForm
                slug={slug}
                channelId={channel.id}
                value={site.ordersFrom}
                today={today}
                onDone={() => setEditingDate(false)}
                onCancel={site.ordersFrom ? () => setEditingDate(false) : null}
              />
            )}
          </Step>
          <Step n={2} done={false} title="Make the site's key">
            <KeyForm
              slug={slug}
              channelId={channel.id}
              disabled={!site.ordersFrom || editingDate}
              defaultName="Live site"
              submitLabel="Connect the site"
              onMade={setMade}
            />
          </Step>
        </ol>
        <DocsLine />
        {fileBox}
        {deleteBox}
      </div>
    );
  }

  const live = site.keys.length;
  return (
    <div className="grid gap-4">
      {made ? <NewKey made={made} onDone={() => setMade(null)} /> : null}

      <div className="grid gap-3 rounded-xl border bg-background/60 px-4 py-3.5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1 basis-56">
            <p className="font-medium text-sm">Orders API</p>
            <p className="text-muted-foreground text-xs leading-relaxed">
              {[
                site.lastReceivedAt
                  ? `Last order received ${when(site.lastReceivedAt)}`
                  : "No orders received yet",
                site.ordersFrom ? `Orders from ${formatDate(site.ordersFrom, locale)}` : null,
                `${site.orders} ${site.orders === 1 ? "order" : "orders"} sent`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          {canManage ? (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setEditingDate(true)}
                disabled={pending || editingDate}
              >
                <CalendarDays />
                Start date
              </Button>
              <Button
                variant={confirm === "disconnect" ? "destructive" : "ghost"}
                size="sm"
                onClick={twoStep("disconnect", disconnect)}
                disabled={pending}
              >
                {busy === "disconnect" ? <Spinner /> : <Unplug />}
                {confirm === "disconnect" ? "Click again to disconnect" : "Disconnect"}
              </Button>
            </div>
          ) : null}
        </div>
        {!channel.isActive ? (
          <Notice>
            {channel.name} is switched off, so Bookalyze refuses its orders. Switch it on above to
            take them again.
          </Notice>
        ) : site.lastError ? (
          <Notice>
            <span>
              <span className="font-medium">Last order refused:</span> {site.lastError}
            </span>
          </Notice>
        ) : null}
        {editingDate && canManage ? (
          <StartDateForm
            slug={slug}
            channelId={channel.id}
            value={site.ordersFrom}
            today={today}
            hint="From now on, orders placed before it are left out. Ones already here stay."
            onDone={() => setEditingDate(false)}
            onCancel={() => setEditingDate(false)}
          />
        ) : null}
        <CopyLine label="Channel URL" value={site.channelUrl} what="Channel URL" />
        <DocsLine />
      </div>

      <section aria-labelledby={`keys-${channel.id}`} className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id={`keys-${channel.id}`} className="font-medium text-sm">
            Site keys
          </h3>
          {canManage && !addingKey && live < MAX_KEYS ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAddingKey(true)}
              disabled={pending}
            >
              <Plus />
              New key
            </Button>
          ) : null}
        </div>
        {addingKey && canManage ? (
          <div className="rounded-xl border bg-background/60 px-4 py-3.5">
            <KeyForm
              slug={slug}
              channelId={channel.id}
              disabled={false}
              defaultName=""
              submitLabel="Make the key"
              hint="To replace a key: make a new one, put it on your site, check it's used, then revoke the old one."
              onMade={(m) => {
                setMade(m);
                setAddingKey(false);
              }}
              onCancel={() => setAddingKey(false)}
            />
          </div>
        ) : null}
        {live ? (
          <ul className="divide-y overflow-hidden rounded-xl border bg-background/60">
            {site.keys.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <KeyRound className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1 basis-48">
                  <p className="truncate font-medium text-sm">
                    {k.name}{" "}
                    <span className="font-mono text-muted-foreground text-xs">{k.prefix}…</span>
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {[
                      k.lastUsedAt ? `Last used ${when(k.lastUsedAt)}` : "Never used",
                      `Made ${new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(k.createdAt))}${k.createdBy ? ` by ${k.createdBy}` : ""}`,
                    ].join(" · ")}
                  </p>
                </div>
                {canManage ? (
                  <Button
                    variant={confirm === `revoke:${k.id}` ? "destructive" : "ghost"}
                    size="sm"
                    onClick={twoStep(`revoke:${k.id}`, () => revoke(k.id, k.name))}
                    disabled={pending}
                  >
                    {busy === `revoke:${k.id}` ? <Spinner /> : null}
                    {confirm === `revoke:${k.id}` ? "Click again to revoke" : "Revoke"}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-dashed px-4 py-3 text-muted-foreground text-sm">
            No keys: the site can't send orders. Make a new key, or disconnect the site.
          </p>
        )}
        {live >= MAX_KEYS ? (
          <p className="text-muted-foreground text-xs">
            A site can have {MAX_KEYS} keys at once. Revoke one it no longer uses to make another.
          </p>
        ) : null}
      </section>

      {fileBox}
      {deleteBox}
    </div>
  );
}

function Explainer({ children }: { children?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed bg-muted/30 px-4 py-3.5">
      <p className="font-medium text-sm">How its orders come in</p>
      <p className="mt-1 text-muted-foreground text-sm leading-relaxed">
        Your site sends each order to Bookalyze through the Orders API, with a key made here.
      </p>
      {children}
    </div>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2 text-sm">
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
      {children}
    </p>
  );
}

function DocsLine() {
  return (
    <p className="text-muted-foreground text-sm">
      What to send, with examples:{" "}
      <a
        href={ORDERS_API_DOCS_URL}
        target="_blank"
        rel="noreferrer"
        className="underline underline-offset-4 hover:text-foreground"
      >
        the Orders API guide
      </a>
      .
    </p>
  );
}

function Step({
  n,
  done,
  title,
  children,
}: {
  n: number;
  done: boolean;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2">
      <span
        className={
          done
            ? "flex size-6 items-center justify-center rounded-full bg-success/15 text-success"
            : "flex size-6 items-center justify-center rounded-full bg-primary/10 font-medium text-primary text-xs"
        }
      >
        {done ? <CircleCheck className="size-4" /> : n}
      </span>
      <p className="self-center font-medium text-sm">{title}</p>
      <div className="col-start-2">{children}</div>
    </li>
  );
}

function StartDateForm({
  slug,
  channelId,
  value,
  today,
  hint = "Orders placed before it are left out, so your site can send its whole history.",
  onDone,
  onCancel,
}: {
  slug: string;
  channelId: string;
  value: string | null;
  today: string;
  hint?: string;
  onDone: () => void;
  onCancel: (() => void) | null;
}) {
  const [from, setFrom] = useState(value ?? `${today.slice(0, 4)}-01-01`);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      setError(null);
      const result = await setSiteStartDateAction(slug, channelId, from);
      if (!result.ok) return void setError(result.errors?.from ?? result.message);
      toast.success("Start date saved");
      onDone();
    });
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Field
        label="Take orders placed from"
        htmlFor={`orders-from-${channelId}`}
        hint={hint}
        error={error ?? undefined}
        className="max-w-xs flex-1 basis-56"
      >
        <div className="relative">
          <CalendarDays className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id={`orders-from-${channelId}`}
            type="date"
            value={from}
            max={today}
            onChange={(e) => setFrom(e.target.value)}
            className="ps-9"
          />
        </div>
      </Field>
      <div className="flex gap-2 pb-6">
        <Button size="sm" onClick={save} disabled={pending || !from}>
          {pending ? <Spinner /> : null}
          Save
        </Button>
        {onCancel ? (
          <Button size="sm" variant="ghost" onClick={onCancel} disabled={pending}>
            Cancel
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function KeyForm({
  slug,
  channelId,
  disabled,
  defaultName,
  submitLabel,
  hint = "Just for you, to tell keys apart, like Live site or Staging.",
  onMade,
  onCancel,
}: {
  slug: string;
  channelId: string;
  disabled: boolean;
  defaultName: string;
  submitLabel: string;
  hint?: string;
  onMade: (made: MadeKey) => void;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(defaultName);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const make = () =>
    start(async () => {
      setError(null);
      const result = await createSiteKeyAction(slug, channelId, name);
      if (!result.ok) return void setError(result.errors?.name ?? result.message);
      onMade({ secret: result.secret, channelUrl: result.channelUrl, name: name.trim() });
    });
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        make();
      }}
    >
      <Field
        label="Key name"
        htmlFor={`key-name-${channelId}`}
        hint={hint}
        error={error ?? undefined}
        className="max-w-xs flex-1 basis-56"
      >
        <Input
          id={`key-name-${channelId}`}
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          disabled={disabled || pending}
          autoComplete="off"
        />
      </Field>
      <div className="flex gap-2 pb-6">
        <Button size="sm" type="submit" disabled={disabled || pending || !name.trim()}>
          {pending ? <Spinner /> : <PlugZap />}
          {submitLabel}
        </Button>
        {onCancel ? (
          <Button size="sm" type="button" variant="ghost" onClick={onCancel} disabled={pending}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}

/** The key just made, shown once, with the channel URL and a request to check both. */
function NewKey({ made, onDone }: { made: MadeKey; onDone: () => void }) {
  const tryIt = `curl "${made.channelUrl}" \\\n  -H "Authorization: Bearer ${made.secret}"`;
  return (
    <div
      role="status"
      className="fade-in-0 slide-in-from-top-1 grid animate-in gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-4"
    >
      <div>
        <p className="font-medium text-sm">Copy {made.name}'s key now</p>
        <p className="mt-0.5 text-muted-foreground text-sm leading-relaxed">
          It isn't shown again: Bookalyze keeps only a fingerprint of it. Put it in your site's
          server settings, never in the code people's browsers download.
        </p>
      </div>
      <CopyLine label="Site key" value={made.secret} what="Key" />
      <CopyLine label="Channel URL" value={made.channelUrl} what="Channel URL" />
      <div className="grid gap-1.5">
        <p className="font-medium text-xs">Try it: this asks Bookalyze about the channel</p>
        <div className="flex min-w-0 items-start gap-2">
          <pre className="min-w-0 flex-1 overflow-x-auto rounded-lg border bg-muted/40 px-3 py-2 font-mono text-xs leading-relaxed">
            {tryIt}
          </pre>
          <Button
            size="sm"
            variant="outline"
            onClick={() => copy(tryIt, "Command")}
            aria-label="Copy the command"
          >
            <Copy />
            <span className="max-sm:sr-only">Copy</span>
          </Button>
        </div>
      </div>
      <div>
        <Button size="sm" onClick={onDone}>
          I've copied it
        </Button>
      </div>
    </div>
  );
}
