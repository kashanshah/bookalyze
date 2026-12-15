import {
  PLAN_PART_INFO,
  parseBillingParam,
  parsePlanParam,
  partsFromModules,
  planParam,
} from "@bookalyze/core";
import {
  ArrowRight,
  BadgeCheck,
  CalendarCheck,
  CreditCard,
  FileText,
  Sparkles,
  Undo2,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PlanPicker } from "@/app/o/[slug]/settings/billing/plan-picker";
import { Brand } from "@/components/brand";
import { signupTrialDaysFor } from "@/server/billing";
import { getOrgContext } from "@/server/org";
import { stripePublishableKey } from "@/server/stripe";
import { WaitForStripe } from "./wait-for-stripe";

export const metadata: Metadata = { title: "Choose your plan" };

/**
 * The last step of setting up a company: choose a plan in Stripe Checkout. A paid plan takes a
 * card, and an owner's first company is free for 30 days; the free plan (invoicing and books)
 * takes none. The company
 * opens once Stripe confirms. `?plan=` ticks the parts a link asked for (`?plan=reviews`, from the
 * website through sign-up and onboarding); `?plan=invoicing` (the free sign-up, or
 * "Start free") ticks none.
 */
export default async function StartPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ checkout?: string; plan?: string; billing?: string }>;
}) {
  const { slug } = await params;
  const { checkout, plan, billing } = await searchParams;
  const ctx = await getOrgContext(slug);
  if (ctx.billing.entitlement.mode !== "needs_card") redirect(`/o/${slug}`);
  const owner = ctx.role === "owner";
  const days = signupTrialDaysFor(ctx.billing.state);
  const locale = ctx.profile?.locale ?? "en-CA";
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" });
  const chargeOn = day.format(new Date(Date.now() + days * 86_400_000));
  // The last free day, as Plan and billing shows it.
  const lastFreeDay = day.format(new Date(Date.now() + (days - 1) * 86_400_000));
  const fromLink = parsePlanParam(plan);
  const initialParts = fromLink ?? partsFromModules(ctx.enabledModules);
  // Nothing ticked (the free plan), or Invoicing Pro on its own: the free sign-up. With no link,
  // nothing is ticked: the books are free, and paid parts are chosen, never assumed.
  const invoicingFirst = initialParts.every((p) => p === "invoicing_pro");
  // What the link ticked, by name ("Books, Marketplaces and Stock"), for the intro.
  const askedNames = (fromLink ?? []).map((p) => PLAN_PART_INFO[p].name);
  const asked =
    askedNames.length > 1
      ? `${askedNames.slice(0, -1).join(", ")} and ${askedNames.at(-1)}`
      : (askedNames[0] ?? "");
  const points = invoicingFirst
    ? [
        {
          icon: BadgeCheck,
          title: "Free forever",
          body: "Invoicing and your books: every document, statement upload, reconciliation and reports.",
        },
        {
          icon: CreditCard,
          title: "No card needed",
          body: "Stripe only asks for one if you choose a paid plan.",
        },
        {
          icon: Sparkles,
          title: "Pro when you want it",
          body: "Books Pro brings your bank in and sorts it; Invoicing Pro adds your own templates. From $9 a month.",
        },
      ]
    : days
      ? [
          {
            icon: CalendarCheck,
            title: `${days} days free`,
            body: `Everything is included until ${lastFreeDay}, whichever plan you choose.`,
          },
          {
            icon: CreditCard,
            title: `First charge on ${chargeOn}`,
            body: "Then every month or year, for the plan you have on that day.",
          },
          {
            icon: Undo2,
            title: "Cancel any time",
            body: `In Plan and billing. Cancel before ${chargeOn} and nothing is charged.`,
          },
        ]
      : [
          {
            icon: CreditCard,
            title: "Charged today",
            body: "Your free 30 days were for your first company; this one starts on its plan.",
          },
          {
            icon: Undo2,
            title: "Cancel any time",
            body: "In Plan and billing; the plan stops at the end of the period you've paid for.",
          },
        ];

  return (
    <div className="min-h-dvh bg-sidebar">
      <header className="border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-6">
          <Brand className="h-7" />
          <Link
            href="/"
            className="text-muted-foreground text-sm transition-colors hover:text-foreground"
          >
            Your companies
          </Link>
        </div>
      </header>
      <main className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 lg:py-14">
        <div className="fade-in-0 slide-in-from-bottom-2 animate-in duration-500">
          <p className="font-medium text-primary text-sm">Last step</p>
          <h1 className="mt-1 font-semibold text-3xl tracking-tight">
            Choose a plan for {ctx.org.name}
          </h1>
          <p className="mt-2 max-w-2xl text-muted-foreground">
            {asked && !invoicingFirst
              ? `We've ticked ${asked} for you. Add anything else you need, or untick what you don't.`
              : invoicingFirst
                ? "Start free with invoicing and your books, or tick what else this company needs."
                : days
                  ? `Try everything free for ${days} days. Stripe keeps your card safe; we never see it.`
                  : "Stripe keeps your card safe; we never see it. People, orders and marketplaces are unlimited."}
          </p>
        </div>

        {checkout === "done" ? <WaitForStripe slug={slug} /> : null}
        {checkout === "cancelled" ? (
          <p className="rounded-xl border bg-card px-4 py-3 text-sm">
            Nothing was charged. Choose a plan when you're ready; the company opens after that.
          </p>
        ) : null}

        <ul
          className={`fade-in-0 grid animate-in gap-3 fill-mode-both delay-75 duration-500 ${points.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}
        >
          {points.map((p) => (
            <li key={p.title} className="flex items-start gap-3 rounded-2xl border bg-card p-4">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <p.icon className="size-4.5" />
              </span>
              <span className="grid gap-0.5">
                <span className="font-medium text-sm">{p.title}</span>
                <span className="text-muted-foreground text-sm leading-relaxed">{p.body}</span>
              </span>
            </li>
          ))}
        </ul>

        {owner && !invoicingFirst ? (
          <Link
            href={`/start/${slug}?plan=invoicing`}
            className="fade-in-0 group flex animate-in items-center gap-3 rounded-2xl border border-dashed bg-card/60 fill-mode-both p-4 transition-colors delay-100 duration-500 hover:border-primary/40 hover:bg-card"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-success/12 text-success">
              <FileText className="size-4.5" />
            </span>
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="font-medium text-sm">Start free: invoicing and books</span>
              <span className="text-muted-foreground text-sm">
                Only need invoices and your own books? Start on the free plan, no card needed.
              </span>
            </span>
            <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5" />
          </Link>
        ) : null}

        <section className="fade-in-0 grid animate-in gap-4 rounded-2xl border bg-card fill-mode-both p-5 shadow-xs delay-150 duration-500 sm:p-6">
          {owner ? (
            <PlanPicker
              key={planParam(initialParts)}
              slug={slug}
              initialParts={initialParts}
              initialInterval={parseBillingParam(billing) ?? "month"}
              chargeOn={days ? chargeOn : null}
              canBuy
              publishableKey={stripePublishableKey()}
              cta={days ? `Start ${days} days free` : "Continue to payment"}
            />
          ) : (
            <p className="text-muted-foreground text-sm">
              {ctx.org.name} opens once its owner has chosen a plan. Ask them to sign in and finish
              setting it up.
            </p>
          )}
        </section>
      </main>
    </div>
  );
}
