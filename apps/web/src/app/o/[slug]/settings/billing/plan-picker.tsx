"use client";

import {
  type BillingInterval,
  FREE_INVOICING_INFO,
  isBundle,
  normalizeParts,
  PLAN_PART_INFO,
  PLAN_PARTS,
  type PlanPart,
  partPrice,
  planParam,
  planSummary,
  toggleNote,
  togglePart,
} from "@bookalyze/core";
import { track } from "@vercel/analytics";
import { ArrowLeft, ArrowRight, Check, CircleCheck, CreditCard, Info } from "lucide-react";
import { useTheme } from "next-themes";
import { useId, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { EmbeddedCheckout } from "@/components/stripe/embedded-checkout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { startCheckoutAction } from "./actions";

const money = (amount: string) => `$${amount.replace(/\.00$/, "")}`;
const list = (names: string[]) =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
const partNames = (parts: PlanPart[]) => parts.map((p) => PLAN_PART_INFO[p].name);

/**
 * The plan builder: the free plan (invoicing and books) is always in, and the rest is a checklist, with a summary of
 * what's ticked beside it (below it on a phone, with the total pinned to the bottom). A paid
 * plan takes a card in Stripe's form on this page (or Stripe's own page); the free plan asks for
 * none; a company that already pays changes its plan in place.
 */
export function PlanPicker({
  slug,
  initialParts,
  initialInterval = "month",
  currentParts = null,
  currentInterval = null,
  freeNow = false,
  chargeOn = null,
  canBuy,
  publishableKey = null,
  cta = "Continue to payment",
  upgradeFrom = null,
}: {
  slug: string;
  /** What's ticked to start with: from a link (`?plan=`), the current plan or the modules on. */
  initialParts: readonly PlanPart[];
  initialInterval?: BillingInterval;
  /** The plan the company pays for now, when it has one: the picker then changes it in place. */
  currentParts?: readonly PlanPart[] | null;
  currentInterval?: BillingInterval | null;
  /** On the free plan now: a paid plan goes through Checkout, and free is already theirs. */
  freeNow?: boolean;
  /** The first day a new paid plan is charged (formatted), when there's a free trial first. */
  chargeOn?: string | null;
  canBuy: boolean;
  publishableKey?: string | null;
  /** The button's label for a paid plan, e.g. "Start 30 days free" at sign-up. */
  cta?: string;
  /** The upgrade prompt that sent them here (`?from=`), recorded with the plan it leads to. */
  upgradeFrom?: string | null;
}) {
  const [parts, setParts] = useState<PlanPart[]>(() => normalizeParts(initialParts));
  const [interval, setInterval] = useState<BillingInterval>(initialInterval);
  const [note, setNote] = useState<string | null>(null);
  const [checkout, setCheckout] = useState<{ clientSecret: string; ui: "form" | "page" } | null>(
    null,
  );
  const [dueToday, setDueToday] = useState<string | null>(null);
  // Checkout matches the app's theme: the embedded form follows it live, Stripe's pages get it
  // when they open (server/stripe.ts CHECKOUT_BRANDING).
  const { resolvedTheme } = useTheme();
  const theme = resolvedTheme === "dark" ? "dark" : "light";
  const [pending, start] = useTransition();
  const summaryRef = useRef<HTMLElement>(null);
  const summary = useMemo(() => planSummary(parts, interval), [parts, interval]);
  const per = interval === "year" ? "year" : "month";
  const free = summary.total === "0.00";
  const changing = currentParts !== null;
  const unchanged =
    (freeNow && free) ||
    (changing &&
      currentInterval === interval &&
      planParam(normalizeParts(currentParts)) === planParam(parts));
  const label = changing ? "Change plan" : free ? "Start free, no card" : cta;

  function toggle(part: PlanPart) {
    const next = togglePart(parts, part);
    setParts(next.parts);
    setNote(toggleNote(part, next));
  }

  function submit() {
    start(async () => {
      const result = await startCheckoutAction(slug, {
        parts,
        interval,
        theme,
        ...(upgradeFrom ? { from: upgradeFrom } : {}),
      });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      track("Plan chosen", { plan: planParam(parts), interval });
      if ("changed" in result) {
        toast.success("Plan changed.");
        window.location.assign(`/o/${slug}/settings/billing`);
      } else if ("started" in result) {
        toast.success("You're on the free plan.");
        window.location.assign(`/o/${slug}`);
      } else if ("url" in result) window.location.assign(result.url);
      else if (publishableKey) setCheckout({ clientSecret: result.clientSecret, ui: result.ui });
      else toast.error("The card form isn't set up. Reload the page and try again.");
    });
  }

  if (checkout && publishableKey) {
    return (
      <div className="fade-in-0 grid animate-in gap-4 duration-300">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/30 px-4 py-3">
          <p className="text-sm">
            <span className="font-semibold">{list(["Invoicing", ...partNames(parts)])}</span>
            <span className="text-muted-foreground">
              {" "}
              · <span className="tabular-nums">{money(summary.total)}</span> a {per}, in US dollars
            </span>
            {dueToday ? (
              <span className="block text-muted-foreground">
                Due today: <span className="text-foreground tabular-nums">{dueToday}</span>
              </span>
            ) : null}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setCheckout(null);
              setDueToday(null);
            }}
          >
            <ArrowLeft className="rtl:rotate-180" />
            Change plan
          </Button>
        </div>
        <EmbeddedCheckout
          publishableKey={publishableKey}
          clientSecret={checkout.clientSecret}
          ui={checkout.ui}
          theme={theme}
          onDueToday={setDueToday}
        />
      </div>
    );
  }

  return (
    <div className="grid items-start gap-6 pb-20 lg:grid-cols-[minmax(0,1fr)_20rem] lg:pb-0">
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid gap-0.5">
            <h3 className="font-semibold">Choose what this company uses</h3>
            <p className="text-muted-foreground text-sm">
              Per company. Unlimited users, orders and marketplaces.
            </p>
          </div>
          <fieldset className="flex w-fit rounded-xl border bg-muted/40 p-1 text-sm">
            <legend className="sr-only">How often to pay</legend>
            {(["month", "year"] as const).map((value) => (
              <label
                key={value}
                className={cn(
                  "cursor-pointer rounded-lg px-3 py-1.5 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring",
                  interval === value ? "bg-card font-medium shadow-xs" : "text-muted-foreground",
                )}
              >
                <input
                  type="radio"
                  name="interval"
                  value={value}
                  checked={interval === value}
                  onChange={() => setInterval(value)}
                  className="sr-only"
                />
                {value === "month" ? "Monthly" : "Yearly · two months free"}
              </label>
            ))}
          </fieldset>
        </div>

        <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
          <PartRow
            name={FREE_INVOICING_INFO.name}
            forWhom={FREE_INVOICING_INFO.forWhom}
            includes={FREE_INVOICING_INFO.includes}
            on
            locked
            badge={<Badge variant="success">Always included</Badge>}
            price={<span className="font-semibold text-success">Free</span>}
          />
          {PLAN_PARTS.map((part) => {
            const info = PLAN_PART_INFO[part];
            const on = parts.includes(part);
            const inBundle = part === "invoicing_pro" && isBundle(parts);
            const missing = info.needs.filter((n) => !parts.includes(n));
            return (
              <PartRow
                key={part}
                name={info.name}
                forWhom={info.forWhom}
                includes={info.includes}
                on={on}
                locked={inBundle}
                onToggle={() => toggle(part)}
                hint={
                  inBundle
                    ? "Included with Marketplaces, Stock and Review requests"
                    : part === "reviews"
                      ? parts.includes("marketplaces")
                        ? "With Marketplaces"
                        : `On its own, or ${money(partPrice("reviews", ["marketplaces"], interval))} with Marketplaces`
                      : part === "invoicing_pro"
                        ? parts.includes("books")
                          ? `With ${PLAN_PART_INFO.books.name}`
                          : `On its own, or ${money(partPrice("invoicing_pro", ["books"], interval))} with ${PLAN_PART_INFO.books.name}`
                        : missing.length
                          ? `Adds ${list(partNames(missing))}`
                          : null
                }
                price={
                  inBundle ? (
                    <span className="font-semibold text-success">Included</span>
                  ) : (
                    <span className="font-semibold tabular-nums">
                      +{money(partPrice(part, parts, interval))}
                    </span>
                  )
                }
              />
            );
          })}
        </ul>
      </div>

      <aside
        ref={summaryRef}
        aria-label="Your plan"
        aria-live="polite"
        className="grid gap-4 rounded-2xl border bg-card p-5 shadow-xs lg:sticky lg:top-6"
      >
        <h3 className="font-semibold">{changing ? "Your new plan" : "Your plan"}</h3>
        <ul className="grid gap-2 text-sm">
          <li className="flex justify-between gap-3">
            <span>Invoicing</span>
            <span className="text-success">Free</span>
          </li>
          {summary.lines.map((line) => (
            <li
              key={line.part}
              className="fade-in-0 slide-in-from-top-1 flex animate-in justify-between gap-3 duration-200"
            >
              <span>{line.name}</span>
              <span className="text-muted-foreground tabular-nums">{money(line.amount)}</span>
            </li>
          ))}
          {summary.saving !== "0.00" ? (
            <li className="flex justify-between gap-3 text-success">
              <span>Bundle saving</span>
              <span className="tabular-nums">−{money(summary.saving)}</span>
            </li>
          ) : null}
        </ul>
        <div className="flex items-baseline justify-between gap-3 border-t pt-3">
          <span className="text-muted-foreground text-sm">Total</span>
          <span className="font-semibold text-2xl tabular-nums">
            {free ? "Free" : money(summary.total)}
            {free ? null : (
              <span className="font-normal text-muted-foreground text-sm"> / {per}</span>
            )}
          </span>
        </div>
        <p className="-mt-2 text-muted-foreground text-sm">
          {free
            ? changing
              ? "Back to the free plan: invoicing and your books. Anything else turns read-only; nothing is deleted."
              : "No card needed. Move up any time."
            : changing
              ? "Stripe charges or credits the difference for the rest of this period."
              : chargeOn
                ? `Free until ${chargeOn}, then ${money(summary.total)} a ${per}, in US dollars.`
                : `${money(summary.total)} a ${per}, in US dollars, starting today.`}
        </p>
        <Button disabled={!canBuy || pending || unchanged} onClick={submit} className="w-full">
          {pending ? (
            <Spinner />
          ) : free || changing ? (
            <ArrowRight className="rtl:rotate-180" />
          ) : (
            <CreditCard />
          )}
          {unchanged ? "This is your plan" : label}
        </Button>
        {free ? null : (
          <p className="-mt-1 flex items-center justify-center gap-1.5 text-muted-foreground text-sm">
            <CircleCheck className="size-4 text-success" />
            Cancel anytime
          </p>
        )}
        {note ? (
          <p
            key={note}
            className="fade-in-0 flex animate-in items-start gap-2 rounded-lg bg-primary/5 px-3 py-2 text-primary text-sm"
          >
            <Info className="mt-0.5 size-4 shrink-0" />
            {note}
          </p>
        ) : null}
      </aside>

      <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur lg:hidden">
        <span className="grid">
          <span className="font-semibold tabular-nums">
            {free ? "Free" : `${money(summary.total)} / ${per}`}
          </span>
          <span className="truncate text-muted-foreground text-xs">
            {list(["Invoicing", ...partNames(parts)])}
          </span>
        </span>
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            summaryRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })
          }
        >
          Review plan
        </Button>
      </div>
    </div>
  );
}

function PartRow({
  name,
  forWhom,
  includes,
  on,
  locked = false,
  onToggle,
  hint = null,
  badge = null,
  price,
}: {
  name: string;
  forWhom: string;
  includes: readonly string[];
  on: boolean;
  locked?: boolean;
  onToggle?: () => void;
  hint?: string | null;
  badge?: React.ReactNode;
  price: React.ReactNode;
}) {
  const id = useId();
  return (
    <li>
      <label
        htmlFor={id}
        className={cn(
          "flex gap-3 p-4 transition-colors has-focus-visible:bg-muted/40 sm:px-5",
          locked ? "cursor-default" : "cursor-pointer hover:bg-muted/30",
          on && !locked && "bg-primary/[0.03]",
        )}
      >
        <input
          id={id}
          type="checkbox"
          className="sr-only"
          checked={on}
          disabled={locked}
          onChange={onToggle}
        />
        <span
          aria-hidden="true"
          className={cn(
            "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors",
            on
              ? locked
                ? "border-border bg-muted text-muted-foreground"
                : "border-primary bg-primary text-primary-foreground"
              : "bg-background",
          )}
        >
          {on ? <Check className="zoom-in-50 size-3.5 animate-in" strokeWidth={3} /> : null}
        </span>
        <span className="grid min-w-0 flex-1 gap-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{name}</span>
            {badge}
          </span>
          <span className="text-muted-foreground text-sm">{forWhom}</span>
          <ul className="mt-0.5 grid gap-0.5">
            {includes.map((point) => (
              <li key={point} className="flex items-start gap-2 text-muted-foreground text-sm">
                <Check className="mt-0.5 size-3.5 shrink-0 text-success" strokeWidth={2.5} />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </span>
        <span className="grid shrink-0 content-start justify-items-end gap-0.5 text-end text-sm">
          {price}
          {hint ? (
            <span className="max-w-32 text-muted-foreground text-xs leading-snug">{hint}</span>
          ) : null}
        </span>
      </label>
    </li>
  );
}
