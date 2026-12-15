"use client";

import {
  BILLING_PACKAGES,
  type BillingInterval,
  INVOICING_PACKAGE_KEYS,
  INVOICING_PRO_POINTS,
  isFreePackage,
  type PackageKey,
  SOLD_PACKAGE_KEYS,
  selectionTotal,
} from "@bookalyze/core";
import { track } from "@vercel/analytics";
import { ArrowLeft, ArrowRight, Check, CreditCard } from "lucide-react";
import { useTheme } from "next-themes";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { startCheckoutAction } from "./actions";
import { EmbeddedCheckout } from "./embedded-checkout";

const INCLUDES: Record<PackageKey, string> = {
  books: "Accounting, banking, and your company's profile and calendar.",
  seller: "Everything in Books, plus Amazon, Walmart, Noon and eBay.",
  seller_reviews: "Everything in Seller, plus review requests, by hand or automatic.",
  seller_stock: "Everything in Seller, plus stock, purchase orders and cost of goods.",
  seller_plus: "Everything in Seller, plus stock, cost of goods and review requests.",
  reviews_only:
    "Amazon review requests on their own: connect your store and its orders come in. No books.",
  invoicing_free:
    "Invoices, quotes, receipts and credit notes in the built-in designs, emailed with a payment link and reminded on time.",
  invoicing_pro:
    "Everything in free invoicing, plus your own invoice templates: design them block by block, or upload your own HTML.",
  books_invoicing_pro:
    "Everything in Books, plus Invoicing Pro: your own invoice templates, custom fields and no badge.",
};

/** Pro's points under its cards, custom templates first: the main difference from free. */
const PRO_POINTS = INVOICING_PRO_POINTS.slice(0, 3).map((p) => p.title);

const BOOKS_PACKAGE_KEYS = SOLD_PACKAGE_KEYS.filter((k) => !INVOICING_PACKAGE_KEYS.includes(k));

const GROUPS = {
  invoicing: {
    title: "Invoicing",
    description: "Send invoices and get paid. Free forever, or Pro for documents that are yours.",
    keys: INVOICING_PACKAGE_KEYS,
  },
  books: {
    title: "Books and selling",
    description: "Your books, and the marketplaces you sell on. Free invoicing is in every plan.",
    keys: BOOKS_PACKAGE_KEYS,
  },
} as const;

const money = (amount: string) => `$${amount.replace(/\.00$/, "")}`;

/**
 * Choose a package and how often to pay. A paid one takes a card: in Stripe's form on this page
 * when there's a publishable key, otherwise on Stripe's own Checkout page. Free invoicing asks
 * for no card.
 */
export function PlanPicker({
  slug,
  suggested,
  canBuy,
  publishableKey = null,
  cta = "Continue to payment",
  exclude = [],
}: {
  slug: string;
  suggested: PackageKey;
  canBuy: boolean;
  publishableKey?: string | null;
  /** The button's label for a paid plan, e.g. "Start 30 days free" at sign-up. */
  cta?: string;
  /** Packages not offered here, e.g. free invoicing to a company already on it. */
  exclude?: readonly PackageKey[];
}) {
  const offered = SOLD_PACKAGE_KEYS.filter((k) => !exclude.includes(k));
  const [interval, setInterval] = useState<BillingInterval>("month");
  const [pkg, setPkg] = useState<PackageKey>(
    offered.includes(suggested) ? suggested : (offered[0] ?? "books"),
  );
  const [checkout, setCheckout] = useState<{ clientSecret: string; ui: "form" | "page" } | null>(
    null,
  );
  const [dueToday, setDueToday] = useState<string | null>(null);
  // Checkout matches the app's theme: the embedded form follows it live, Stripe's pages get it
  // when they open (server/stripe.ts CHECKOUT_BRANDING).
  const { resolvedTheme } = useTheme();
  const theme = resolvedTheme === "dark" ? "dark" : "light";
  const [pending, start] = useTransition();
  const total = selectionTotal({ package: pkg, interval });
  const per = interval === "year" ? "year" : "month";
  const free = isFreePackage(pkg);
  // Invoicing leads for a company that came for it; books and selling lead otherwise.
  const order = INVOICING_PACKAGE_KEYS.includes(suggested)
    ? (["invoicing", "books"] as const)
    : (["books", "invoicing"] as const);

  if (checkout && publishableKey) {
    return (
      <div className="fade-in-0 grid animate-in gap-4 duration-300">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/30 px-4 py-3">
          <p className="text-sm">
            <span className="font-semibold">{BILLING_PACKAGES[pkg].name}</span>
            <span className="text-muted-foreground">
              {" "}
              ·{" "}
              {free ? (
                "free forever, no card needed"
              ) : (
                <>
                  <span className="tabular-nums">{money(total)}</span> a {per}, in US dollars
                </>
              )}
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
    <div className="grid gap-6">
      <fieldset className="flex w-fit rounded-xl border bg-muted/40 p-1 text-sm">
        <legend className="sr-only">How often to pay</legend>
        {(["month", "year"] as const).map((value) => (
          <label
            key={value}
            className={cn(
              "cursor-pointer rounded-lg px-3.5 py-1.5 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring",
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

      {order.map((group) => {
        const g = GROUPS[group];
        const keys = g.keys.filter((k) => offered.includes(k));
        if (!keys.length) return null;
        return (
          <fieldset key={group} className="grid gap-3">
            <legend className="mb-3 grid gap-0.5">
              <span className="font-semibold text-sm">{g.title}</span>
              <span className="text-muted-foreground text-sm">{g.description}</span>
            </legend>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {keys.map((key) => (
                <PlanCard
                  key={key}
                  plan={key}
                  on={pkg === key}
                  interval={interval}
                  onChoose={() => setPkg(key)}
                />
              ))}
            </div>
          </fieldset>
        );
      })}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/30 px-4 py-3">
        <p className="text-sm">
          {free ? (
            <>
              <span className="font-semibold">Free forever</span> for this company. No card needed;
              move up to Pro any time.
            </>
          ) : (
            <>
              Total <span className="font-semibold tabular-nums">{money(total)}</span> a {per}, in
              US dollars, for this company
            </>
          )}
        </p>
        <Button
          disabled={!canBuy || pending}
          onClick={() =>
            start(async () => {
              const result = await startCheckoutAction(slug, {
                package: pkg,
                interval,
                theme,
              });
              if (!result.ok) {
                toast.error(result.message);
                return;
              }
              track("Plan chosen", { plan: pkg, interval });
              if ("started" in result) {
                toast.success("You're on free invoicing.");
                window.location.assign(`/o/${slug}`);
              } else if ("url" in result) window.location.assign(result.url);
              else if (publishableKey) {
                setCheckout({ clientSecret: result.clientSecret, ui: result.ui });
              } else toast.error("The card form isn't set up. Reload the page and try again.");
            })
          }
        >
          {pending ? (
            <Spinner />
          ) : free ? (
            <ArrowRight className="rtl:rotate-180" />
          ) : (
            <CreditCard />
          )}
          {free ? "Start free, no card" : cta}
        </Button>
      </div>
    </div>
  );
}

function PlanCard({
  plan,
  on,
  interval,
  onChoose,
}: {
  plan: PackageKey;
  on: boolean;
  interval: BillingInterval;
  onChoose: () => void;
}) {
  const p = BILLING_PACKAGES[plan];
  const free = isFreePackage(plan);
  const pro = p.modules.includes("invoicing_pro") && INVOICING_PACKAGE_KEYS.includes(plan);
  return (
    <label
      className={cn(
        "grid cursor-pointer content-start gap-2 rounded-2xl border bg-card p-4 text-start shadow-xs transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring",
        on ? "border-primary ring-1 ring-primary" : "hover:border-primary/30",
      )}
    >
      <input
        type="radio"
        name="package"
        value={plan}
        checked={on}
        onChange={onChoose}
        className="sr-only"
      />
      <span className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          <span className="font-semibold">{free ? "Invoicing" : p.name}</span>
          {free ? <Badge variant="success">Free forever</Badge> : null}
          {pro ? <Badge variant="primary">Pro</Badge> : null}
        </span>
        {on ? (
          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Check className="size-3.5" strokeWidth={3} />
          </span>
        ) : null}
      </span>
      <span className="font-semibold text-2xl tabular-nums">
        {money(interval === "year" ? p.yearly : p.monthly)}
        <span className="font-normal text-muted-foreground text-sm">
          {free ? " · no card" : ` / ${interval === "year" ? "year" : "month"}`}
        </span>
      </span>
      <span className="text-muted-foreground text-sm leading-relaxed">{INCLUDES[plan]}</span>
      {pro ? (
        <ul className="mt-1 grid gap-1.5 border-t pt-3 text-sm">
          {PRO_POINTS.map((point) => (
            <li key={point} className="flex items-start gap-2">
              <Check className="mt-0.5 size-3.5 shrink-0 text-primary" strokeWidth={2.5} />
              {point}
            </li>
          ))}
        </ul>
      ) : null}
    </label>
  );
}
