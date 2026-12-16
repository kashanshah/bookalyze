"use client";

import {
  FREE_INVOICING_INFO,
  isBundle,
  normalizeParts,
  PLAN_PART_INFO,
  PLAN_PARTS,
  type PlanPart,
  partPrice,
  planSummary,
  toggleNote,
  togglePart,
} from "@bookalyze/core";
import { ArrowRight, Check, CircleCheck, Info } from "lucide-react";
import { useMemo, useState } from "react";
import { ButtonLink } from "@/components/button";
import { type Interval, PEGGED } from "@/content/pricing";
import { cn, signUpUrl } from "@/lib/site";

const dollars = (amount: string) => `$${amount.replace(/\.00$/, "")}`;
const list = (names: string[]) =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
const names = (parts: PlanPart[]) => parts.map((p) => PLAN_PART_INFO[p].name);

/**
 * The plan builder, as the app has it: the free plan (invoicing and books) always in, the rest ticked like a
 * checklist, and a summary beside it. "Start" signs up with the same ticks
 * (`/sign-up?plan=…`), so the app's plan picker opens on them. Prices and rules come from the
 * app's own billing (`@bookalyze/core`), so the two can't drift apart.
 */
export function PricingTable() {
  const [parts, setParts] = useState<PlanPart[]>(() => normalizeParts(["marketplaces"]));
  const [interval, setInterval] = useState<Interval>("month");
  const [note, setNote] = useState<string | null>(null);
  const summary = useMemo(() => planSummary(parts, interval), [parts, interval]);
  const per = interval === "month" ? "a month" : "a year";
  const free = summary.total === "0.00";
  const local = (usd: string) =>
    PEGGED.map(
      (c) => `${c.code} ${Math.round(Number(usd) * c.perUsd).toLocaleString("en-US")}`,
    ).join(" · ");

  function toggle(part: PlanPart) {
    const next = togglePart(parts, part);
    setParts(next.parts);
    setNote(toggleNote(part, next));
  }

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="grid gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid gap-0.5">
            <h2 className="font-semibold text-lg">Choose what your company uses</h2>
            <p className="text-muted-foreground text-sm">
              Per company. Unlimited orders and marketplaces, and users on any paid plan.
            </p>
          </div>
          <fieldset className="inline-flex gap-1 rounded-xl border bg-card p-1 shadow-xs">
            <legend className="sr-only">Billing period</legend>
            {(
              [
                { id: "month", label: "Monthly" },
                { id: "year", label: "Yearly · 2 months free" },
              ] as const
            ).map((o) => (
              <label
                key={o.id}
                className={cn(
                  "cursor-pointer rounded-lg px-4 py-2 font-medium text-sm transition-colors has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-primary/30",
                  interval === o.id
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <input
                  type="radio"
                  name="interval"
                  value={o.id}
                  checked={interval === o.id}
                  onChange={() => setInterval(o.id)}
                  className="sr-only"
                />
                {o.label}
              </label>
            ))}
          </fieldset>
        </div>

        <ul className="divide-y overflow-hidden rounded-2xl border bg-card shadow-xs">
          <Row
            name={FREE_INVOICING_INFO.name}
            forWhom={FREE_INVOICING_INFO.forWhom}
            includes={FREE_INVOICING_INFO.includes}
            on
            locked
            tag="Always included"
            price={<span className="font-semibold text-success">Free</span>}
          />
          {PLAN_PARTS.map((part) => {
            const info = PLAN_PART_INFO[part];
            const inBundle = part === "invoicing_pro" && isBundle(parts);
            const missing = info.needs.filter((n) => !parts.includes(n));
            const hint = inBundle
              ? "Included with Marketplaces, Stock and Review requests"
              : part === "reviews"
                ? parts.includes("marketplaces")
                  ? "With Marketplaces"
                  : `On its own, or ${dollars(partPrice("reviews", ["marketplaces"], interval))} with Marketplaces`
                : part === "invoicing_pro"
                  ? parts.includes("books")
                    ? `With ${PLAN_PART_INFO.books.name}`
                    : `On its own, or ${dollars(partPrice("invoicing_pro", ["books"], interval))} with ${PLAN_PART_INFO.books.name}`
                  : missing.length
                    ? `Adds ${list(names(missing))}`
                    : null;
            return (
              <Row
                key={part}
                name={info.name}
                forWhom={info.forWhom}
                includes={info.includes}
                on={parts.includes(part)}
                locked={inBundle}
                onToggle={() => toggle(part)}
                hint={hint}
                price={
                  inBundle ? (
                    <span className="font-semibold text-success">Included</span>
                  ) : (
                    <span className="font-semibold tabular-nums">
                      +{dollars(partPrice(part, parts, interval))}
                    </span>
                  )
                }
              />
            );
          })}
        </ul>
      </div>

      <aside
        aria-live="polite"
        className="grid gap-4 rounded-2xl border bg-card p-6 shadow-xs lg:sticky lg:top-24"
      >
        <h2 className="font-semibold">Your plan</h2>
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
              <span className="text-muted-foreground tabular-nums">{dollars(line.amount)}</span>
            </li>
          ))}
          {summary.saving !== "0.00" ? (
            <li className="flex justify-between gap-3 text-success">
              <span>Bundle saving</span>
              <span className="tabular-nums">−{dollars(summary.saving)}</span>
            </li>
          ) : null}
        </ul>
        <div className="grid gap-1 border-t pt-3">
          <p className="flex items-baseline justify-between gap-3">
            <span className="text-muted-foreground text-sm">Total</span>
            <span className="font-semibold text-3xl tabular-nums">
              {free ? "Free" : dollars(summary.total)}
              {free ? null : (
                <span className="font-normal text-muted-foreground text-sm"> {per}</span>
              )}
            </span>
          </p>
          {free ? null : (
            <p className="text-end text-muted-foreground text-xs tabular-nums">
              {local(summary.total)}
            </p>
          )}
        </div>
        <p className="text-muted-foreground text-sm">
          {free
            ? "Free for good, no card required. Add anything later."
            : `30 days free with everything, then ${dollars(summary.total)} ${per}, in US dollars.`}
        </p>
        <ButtonLink href={signUpUrl(parts, interval)} className="w-full">
          {free ? "Start free, no card required" : "Start 30 days free"}
          <ArrowRight className="rtl:rotate-180" />
        </ButtonLink>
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
    </div>
  );
}

function Row({
  name,
  forWhom,
  includes,
  on,
  locked = false,
  onToggle,
  hint = null,
  tag = null,
  price,
}: {
  name: string;
  forWhom: string;
  includes: readonly string[];
  on: boolean;
  locked?: boolean;
  onToggle?: () => void;
  hint?: string | null;
  tag?: string | null;
  price: React.ReactNode;
}) {
  return (
    <li>
      <label
        className={cn(
          "flex gap-3 px-5 py-4 transition-colors has-[:focus-visible]:bg-accent/60",
          locked ? "cursor-default" : "cursor-pointer hover:bg-accent/40",
          on && !locked && "bg-primary/[0.03]",
        )}
      >
        <input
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
                ? "bg-muted text-muted-foreground"
                : "border-primary bg-primary text-primary-foreground"
              : "bg-background",
          )}
        >
          {on ? <Check className="size-3.5" strokeWidth={3} /> : null}
        </span>
        <span className="grid min-w-0 flex-1 gap-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{name}</span>
            {tag ? (
              <span className="rounded-full bg-success/12 px-2 py-0.5 font-medium text-success text-xs">
                {tag}
              </span>
            ) : null}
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
            <span className="max-w-36 text-muted-foreground text-xs leading-snug">{hint}</span>
          ) : null}
        </span>
      </label>
    </li>
  );
}
