import {
  BOOKS_PRO_FEATURES,
  billingItem,
  can,
  firstChargeOn,
  isFreePlan,
  normalizeParts,
  PLAN_PART_INFO,
  type PlanPart,
  parseBillingParam,
  parsePlanParam,
  partsFromModules,
  planSummary,
  TRIAL_DAYS,
  trialDaysLeft,
  upgradeSource,
} from "@bookalyze/core";
import { BookOpenCheck, CircleAlert, Gift, Lock, ReceiptText } from "lucide-react";
import type { Metadata } from "next";
import { FreeBooksCard } from "@/components/books/free-books-card";
import { PageHeader } from "@/components/shell/page-header";
import { Badge } from "@/components/ui/badge";
import { moduleLabel, readOnlyLabels } from "@/server/billing";
import { getOrgContext, isOrgAdmin } from "@/server/org";
import {
  listInvoices,
  type StripeInvoice,
  stripeConfigured,
  stripePublishableKey,
} from "@/server/stripe";
import { PlanPicker } from "./plan-picker";
import { PortalButton } from "./portal-button";
import { SyncAfterPortal } from "./sync-after-portal";

export const metadata: Metadata = { title: "Plan and billing" };

/** The plan's parts by name: "Books, Marketplaces and Review requests". */
const partList = (parts: readonly PlanPart[]) => {
  const names = parts.map((p) => PLAN_PART_INFO[p].name);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
};

const STATUS: Record<
  string,
  { label: string; variant: "success" | "warning" | "destructive" | "secondary" }
> = {
  active: { label: "Active", variant: "success" },
  trialing: { label: "Free until the trial ends", variant: "success" },
  past_due: { label: "Payment failed", variant: "destructive" },
  unpaid: { label: "Unpaid", variant: "destructive" },
  canceled: { label: "Cancelled", variant: "secondary" },
  incomplete: { label: "Waiting for payment", variant: "warning" },
  incomplete_expired: { label: "Payment didn't go through", variant: "secondary" },
  paused: { label: "Paused", variant: "secondary" },
};

export default async function BillingPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    readonly?: string;
    checkout?: string;
    upgrade?: string;
    portal?: string;
    plan?: string;
    billing?: string;
    from?: string;
  }>;
}) {
  const { slug } = await params;
  const { readonly, checkout, upgrade, portal, plan, billing, from } = await searchParams;
  const ctx = await getOrgContext(slug);
  const { entitlement, readOnly, state } = ctx.billing;
  const owner = ctx.role === "owner";
  const configured = stripeConfigured();
  const subscription = state.subscription;
  const current = subscription && !["canceled", "incomplete_expired"].includes(subscription.status);
  // Cancelled in Manage billing: it runs to the end of the period, then stops with no charge.
  const ending = Boolean(current && subscription?.cancelAtPeriodEnd);
  // The free plan: nothing to renew, and every paid plan is a step up.
  const onFree = Boolean(current) && isFreePlan(state.items.map((i) => i.itemKey));
  const locale = ctx.profile?.locale ?? "en-CA";
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" });
  const isoDay = (iso: string | null) => (iso ? day.format(new Date(`${iso}T00:00:00Z`)) : null);
  const startsOn = isoDay(entitlement.billingStartsOn);
  const trialEnds = isoDay(entitlement.trialEndsOn);
  const chargeOn = isoDay(firstChargeOn(entitlement, ctx.billing.companyCreatedOn));
  const daysLeft = trialDaysLeft(entitlement.trialEndsOn);
  let invoices: StripeInvoice[] = [];
  if (configured && owner && state.account?.stripeCustomerId) {
    invoices = await listInvoices(state.account.stripeCustomerId).catch(() => []);
  }
  // Every Invoicing Pro prompt links here with `?upgrade=invoicing_pro`, every Books Pro prompt
  // with `?upgrade=books_pro`, and the website's links carry `?plan=reviews,stock`: the picker
  // starts on that, or on the plan the company has now, or on what it has switched on.
  const wantsPro = upgrade === "invoicing_pro";
  const hasPro = can(ctx.plan, ctx.enabledModules, "invoicing.custom_templates");
  const wantsBooksPro = upgrade === "books_pro";
  const hasBooksPro = can(ctx.plan, ctx.enabledModules, BOOKS_PRO_FEATURES.bankSync);
  // The marketplace payout prompt on Transactions links with `?upgrade=marketplaces`.
  const wantsMarketplaces = upgrade === "marketplaces";
  const hasMarketplaces = can(ctx.plan, ctx.enabledModules, "commerce.settlements");
  const upgradePart: PlanPart | null = wantsPro
    ? "invoicing_pro"
    : wantsBooksPro
      ? "books"
      : wantsMarketplaces
        ? "marketplaces"
        : null;
  // Which prompt sent them (`&from=`), carried to the plan it leads to.
  const upgradeFrom = wantsBooksPro || wantsMarketplaces ? upgradeSource(from) : null;
  const itemKeys = state.items.map((i) => i.itemKey);
  const currentParts: PlanPart[] | null =
    current && !onFree
      ? partsFromModules(itemKeys.flatMap((k) => billingItem(k)?.modules ?? []))
      : null;
  const base = currentParts ?? (onFree ? [] : partsFromModules(ctx.enabledModules));
  const initialParts =
    parsePlanParam(plan) ?? (upgradePart ? normalizeParts([...base, upgradePart]) : base);
  // The free books are on, or could be: they started with invoicing only.
  const booksOn = ctx.enabledModules.includes("accounting");
  const currentInterval =
    current && subscription?.interval === "year" ? ("year" as const) : ("month" as const);
  const initialInterval = parseBillingParam(billing) ?? (current ? currentInterval : "month");
  const blocked = readonly && readOnly.includes(readonly as never) ? moduleLabel(readonly) : null;

  return (
    <div className="grid max-w-6xl gap-6">
      {portal === "done" && owner && configured ? <SyncAfterPortal slug={slug} /> : null}
      <PageHeader
        eyebrow="Settings"
        title="Plan and billing"
        description={`What ${ctx.org.name} pays for. Each company has its own plan; orders and marketplaces are unlimited, and so are people on any paid plan (the free plan is for one person).`}
      />

      {blocked ? (
        <p className="fade-in-0 flex animate-in items-start gap-2.5 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          <Lock className="mt-0.5 size-4 shrink-0" />
          <span>
            <span className="font-medium">{blocked} is read-only.</span>{" "}
            {entitlement.partly.includes(readonly as never)
              ? "This company's plan connects its marketplaces and brings in their orders, for review requests; the rest of it needs Books Pro and Marketplaces. Everything in it is kept."
              : "It isn't in this company's plan, so nothing in it can be changed. Everything in it is kept; choose a plan that includes it to carry on."}
          </span>
        </p>
      ) : null}
      {wantsPro ? (
        <p className="fade-in-0 flex animate-in items-start gap-2.5 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm">
          <Gift className="mt-0.5 size-4 shrink-0 text-primary" />
          <span>
            {hasPro ? (
              <>
                <span className="font-medium">Invoicing Pro is already on.</span> Your own
                templates, custom fields, bulk invoicing, the customer portal and payment schedules
                are all yours.
              </>
            ) : (
              <>
                <span className="font-medium">Invoicing Pro, $9/month.</span> Your own templates and
                fields, no Bookalyze badge, no card fee from us, bulk invoicing, a customer portal
                and payment schedules. If you stop, everything you made stays.
              </>
            )}
          </span>
        </p>
      ) : null}
      {wantsMarketplaces ? (
        <p className="fade-in-0 flex animate-in items-start gap-2.5 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm">
          <Gift className="mt-0.5 size-4 shrink-0 text-primary" />
          <span>
            {hasMarketplaces ? (
              <>
                <span className="font-medium">Marketplaces is already on.</span> Connect your
                channels in Sales channels to bring your payouts in.
              </>
            ) : (
              <>
                <span className="font-medium">
                  {PLAN_PART_INFO.marketplaces.name}, $
                  {planSummary(["marketplaces"], "month").total.replace(/\.00$/, "")}/month with{" "}
                  {PLAN_PART_INFO.books.name}.
                </span>{" "}
                Amazon, Walmart, Noon and eBay orders brought in on their own, and each payout split
                into sales, fees and tax and matched to your bank.
              </>
            )}
          </span>
        </p>
      ) : null}
      {wantsBooksPro ? (
        <p className="fade-in-0 flex animate-in items-start gap-2.5 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm">
          <Gift className="mt-0.5 size-4 shrink-0 text-primary" />
          <span>
            {hasBooksPro ? (
              <>
                <span className="font-medium">Books Pro is already on.</span> Wise sync, rules,
                receipts and your team are all yours.
              </>
            ) : (
              <>
                <span className="font-medium">Books Pro, $9/month.</span> Wise sync every day, rules
                that sort transactions as they arrive, receipts on your transactions, and your team.
                If you stop, your books, rules and files stay.
              </>
            )}
          </span>
        </p>
      ) : null}
      {checkout === "done" ? (
        <p className="rounded-xl border border-success/40 bg-success/10 px-4 py-3 text-sm">
          Thanks. Your plan shows here as soon as Stripe confirms it, usually within a few seconds.
        </p>
      ) : null}

      {entitlement.mode === "early_access" ? (
        <section className="flex items-start gap-3 rounded-2xl border bg-card p-5 shadow-xs">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Gift className="size-4.5" />
          </span>
          <div className="grid gap-1">
            <h2 className="font-semibold">Free during early access</h2>
            <p className="text-muted-foreground text-sm">
              {startsOn && chargeOn
                ? `Everything is included until ${startsOn}, then for a ${TRIAL_DAYS}-day free trial. You can choose a plan now; nothing is charged before ${chargeOn}.`
                : `Everything is included, and nothing is charged. When billing starts, every company gets a ${TRIAL_DAYS}-day free trial with everything first, and we'll tell you well before.`}
            </p>
          </div>
        </section>
      ) : null}

      {entitlement.mode === "trial" && trialEnds ? (
        <section className="flex items-start gap-3 rounded-2xl border bg-card p-5 shadow-xs">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Gift className="size-4.5" />
          </span>
          <div className="grid gap-1">
            <h2 className="font-semibold">
              Free trial: {daysLeft} {daysLeft === 1 ? "day" : "days"} left
            </h2>
            <p className="text-muted-foreground text-sm">
              {ending
                ? `Everything is included, with nothing held back, until ${trialEnds}. You've cancelled, so nothing is charged; after that, choose a plan any time to keep what you use.`
                : current
                  ? `Everything is included, with nothing held back, until ${trialEnds}. Your card is charged on ${chargeOn} for the plan below, unless you cancel before then in Manage billing.`
                  : `Everything is included, with nothing held back, until ${trialEnds}. Add a card and choose a plan to keep what you use; nothing is charged before ${chargeOn}.`}
            </p>
          </div>
        </section>
      ) : null}

      {entitlement.mode === "grace" ? (
        <p className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          The last payment didn't go through. Everything keeps working for a week; update the card
          in Manage billing.
        </p>
      ) : null}

      {readOnly.length && !blocked && !onFree ? (
        <p className="flex items-start gap-2.5 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          <Lock className="mt-0.5 size-4 shrink-0" />
          Read-only, because they aren't in the plan: {readOnlyLabels(ctx.billing).join(", ")}.
          Nothing in them is deleted.
        </p>
      ) : null}

      {current && subscription ? (
        <section className="grid gap-4 rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="grid gap-1">
              <h2 className="font-semibold">
                {currentParts?.length
                  ? partList(currentParts)
                  : state.items.map((i) => billingItem(i.itemKey)?.name ?? i.itemKey).join(" + ") ||
                    "Your plan"}
              </h2>
              <p className="text-muted-foreground text-sm">
                {onFree ? (
                  "Free forever · no card on file needed"
                ) : (
                  <>
                    Paid {subscription.interval === "year" ? "yearly" : "monthly"}
                    {subscription.currentPeriodEnd
                      ? ` · ${subscription.cancelAtPeriodEnd ? "ends" : "renews"} ${day.format(subscription.currentPeriodEnd)}`
                      : ""}
                  </>
                )}
              </p>
            </div>
            <Badge variant={STATUS[subscription.status]?.variant ?? "secondary"}>
              {STATUS[subscription.status]?.label ?? subscription.status}
            </Badge>
          </div>
          <p className="text-muted-foreground text-sm">
            Includes{" "}
            {entitlement.modules
              .filter((m) => m !== "analytics")
              .map(moduleLabel)
              .join(", ")}
            {entitlement.partly.length
              ? ", with your marketplaces connected and their orders brought in"
              : ""}
            .
          </p>
          {owner && configured ? (
            <div>
              <PortalButton slug={slug} />
            </div>
          ) : null}
        </section>
      ) : null}

      {current && currentParts && owner && configured ? (
        <section className="grid gap-4 rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
          <div className="grid gap-1">
            <h2 className="font-semibold">Change your plan</h2>
            <p className="text-muted-foreground text-sm">
              Tick what you need. Stripe charges or credits the difference for the rest of this
              period; anything you stop paying for turns read-only, and nothing is deleted.
            </p>
          </div>
          <PlanPicker
            slug={slug}
            initialParts={initialParts}
            initialInterval={initialInterval}
            currentParts={currentParts}
            currentInterval={currentInterval}
            canBuy
            publishableKey={stripePublishableKey()}
            upgradeFrom={upgradeFrom}
          />
        </section>
      ) : null}

      {onFree && !booksOn && entitlement.modules.includes("accounting") ? (
        <FreeBooksCard slug={slug} canEdit={isOrgAdmin(ctx)} />
      ) : null}

      {onFree ? (
        <section className="grid gap-5 rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <BookOpenCheck className="size-4.5" />
            </span>
            <div className="grid gap-1">
              <h2 className="font-semibold">When you want more</h2>
              <p className="text-muted-foreground text-sm">
                Invoicing and your books are free for good.{" "}
                {readOnly.length
                  ? `${readOnlyLabels(ctx.billing).join(", ")} ${readOnly.length === 1 ? "is" : "are"} read-only on the free plan; nothing in ${readOnly.length === 1 ? "it" : "them"} is deleted. `
                  : ""}
                Books Pro brings your bank in and sorts it for you, with receipts and your team;
                Invoicing Pro adds your own invoice templates.
              </p>
            </div>
          </div>
          {owner && configured ? (
            <PlanPicker
              slug={slug}
              initialParts={
                parsePlanParam(plan) ??
                (upgradePart ? [upgradePart] : booksOn ? ["books"] : ["invoicing_pro"])
              }
              initialInterval={initialInterval}
              freeNow
              chargeOn={chargeOn}
              canBuy
              publishableKey={stripePublishableKey()}
              upgradeFrom={upgradeFrom}
            />
          ) : (
            <p className="rounded-xl border border-dashed px-4 py-3 text-muted-foreground text-sm">
              {owner ? "Payments aren't switched on yet." : "Only owners can change the plan."}
            </p>
          )}
        </section>
      ) : null}

      {current ? null : (
        <section className="grid gap-4 rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
          <div className="grid gap-1">
            <h2 className="font-semibold">Choose a plan</h2>
            <p className="text-muted-foreground text-sm">
              {plan
                ? "Ticked from the link you followed."
                : `Ticked from the features ${ctx.org.name} has switched on.`}{" "}
              Change it any time; a feature you stop paying for becomes read-only, and nothing in it
              is deleted.
            </p>
          </div>
          {!configured ? (
            <p className="rounded-xl border border-dashed px-4 py-3 text-muted-foreground text-sm">
              Payments aren't switched on yet.
            </p>
          ) : !owner ? (
            <p className="rounded-xl border border-dashed px-4 py-3 text-muted-foreground text-sm">
              Only owners can choose the plan.
            </p>
          ) : null}
          <PlanPicker
            slug={slug}
            initialParts={initialParts}
            initialInterval={initialInterval}
            chargeOn={chargeOn}
            canBuy={owner && configured}
            publishableKey={stripePublishableKey()}
            upgradeFrom={upgradeFrom}
          />
        </section>
      )}

      {invoices.length ? (
        <section className="grid gap-3">
          <h2 className="flex items-center gap-2 font-semibold">
            <ReceiptText className="size-4 text-muted-foreground" />
            Invoices
          </h2>
          <ul className="divide-y rounded-2xl border bg-card shadow-xs">
            {invoices.map((inv) => (
              <li
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
              >
                <span>
                  {inv.number ?? inv.id} · {day.format(new Date(inv.created * 1000))}
                </span>
                <span className="flex items-center gap-3">
                  <span className="tabular-nums">
                    {new Intl.NumberFormat(locale, {
                      style: "currency",
                      currency: inv.currency.toUpperCase(),
                    }).format(inv.total / 100)}
                  </span>
                  {inv.hosted_invoice_url ? (
                    <a
                      href={inv.hosted_invoice_url}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-primary underline-offset-4 hover:underline"
                    >
                      View
                    </a>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
