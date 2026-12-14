"use client";

import {
  guessWebsitePlatform,
  WEBSITE_PLATFORM_INFO,
  WEBSITE_PLATFORMS,
  type WebsitePlatform,
  websiteHost,
  websiteUrl,
} from "@bookalyze/core";
import { ExternalLink, Globe, Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { addWebsiteChannelAction, setWebsitePlatformAction } from "../actions";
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

/**
 * The site behind a website channel: its address, what runs it (changeable, for a site that
 * moves), and how its orders will come in.
 */
export function WebsiteSite({
  slug,
  channel,
  canManage,
}: {
  slug: string;
  channel: { id: string; name: string; host: string; platform: WebsitePlatform };
  canManage: boolean;
}) {
  const [pending, start] = useTransition();
  const info = WEBSITE_PLATFORM_INFO[channel.platform];
  const change = (platform: string) =>
    start(async () => {
      const result = await setWebsitePlatformAction(slug, channel.id, platform);
      if (!result.ok) return void toast.error(result.message);
      toast.success("Saved", { description: result.label });
    });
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
        <Badge variant="outline">Not connected</Badge>
      </div>
      <div className="max-w-sm">
        <Field label="What runs the site?" htmlFor={`platform-${channel.id}`} hint={info.hint}>
          <Combobox
            id={`platform-${channel.id}`}
            aria-label={`What runs ${channel.name}`}
            value={channel.platform}
            onChange={change}
            options={platformOptions}
            disabled={!canManage || pending}
          />
        </Field>
      </div>
      <div className="rounded-xl border border-dashed bg-muted/30 px-4 py-3.5">
        <p className="font-medium text-sm">How its orders will come in</p>
        <p className="mt-1 text-muted-foreground text-sm leading-relaxed">{info.orders}</p>
        <p className="mt-2 text-muted-foreground text-xs leading-relaxed">
          Connecting the site comes next. Until then you can link its SKUs to your products and
          count your own costs against it.
        </p>
      </div>
    </section>
  );
}
