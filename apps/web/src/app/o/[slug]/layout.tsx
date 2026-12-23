import { trialDaysLeft } from "@bookalyze/core";
import { Gift, Lock } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AnalyticsIdentity } from "@/components/growth/product-analytics";
import { UsageBeacon } from "@/components/growth/usage-beacon";
import { MobileNav } from "@/components/shell/mobile-nav";
import { RememberCompany } from "@/components/shell/remember-company";
import { Sidebar, SidebarContent } from "@/components/shell/sidebar";
import { SwitchNotice } from "@/components/shell/switch-notice";
import { HelpButton } from "@/components/support/help-button";
import { readOnlyLabels } from "@/server/billing";
import { getOrgContext, listUserOrgs } from "@/server/org";
import { isSupportAgent } from "@/server/support";

export default async function OrgLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const ctx = await getOrgContext(slug);
  // Created since sign-up asks for a card, and no plan chosen yet: finish that first.
  if (ctx.billing.entitlement.mode === "needs_card") redirect(`/start/${slug}`);
  const orgs = await listUserOrgs(ctx.session.user.id);
  // The trial, while no card or plan has been given: owners are asked on every page.
  const trialLeft = trialDaysLeft(ctx.billing.entitlement.trialEndsOn);
  const trialEnding =
    ctx.billing.entitlement.mode === "trial" &&
    ctx.role === "owner" &&
    !ctx.billing.state.subscription?.status.match(/^(active|trialing)$/);
  return (
    <div className="flex min-h-dvh">
      <HelpButton slug={slug} />
      <RememberCompany slug={ctx.org.slug} />
      <Suspense>
        <SwitchNotice slug={ctx.org.slug} orgName={ctx.org.name} />
      </Suspense>
      <AnalyticsIdentity
        userId={ctx.session.user.id}
        internal={isSupportAgent(ctx.session.user.email)}
      />
      <UsageBeacon slug={ctx.org.slug} internal={isSupportAgent(ctx.session.user.email)} />
      {/* Printouts (and saved PDFs) are just the page: no navigation. */}
      <div className="contents print:hidden">
        <Sidebar ctx={ctx} orgs={orgs} />
      </div>
      <div className="min-w-0 flex-1">
        {/* display: contents keeps the bar sticky inside the column. */}
        <div className="contents print:hidden">
          <MobileNav>
            <SidebarContent ctx={ctx} orgs={orgs} />
          </MobileNav>
        </div>
        {/* pb-28: room below the last thing on a page, so it can scroll clear of the Help button. */}
        <main className="mx-auto w-full max-w-6xl px-4 pt-8 pb-28 sm:px-8 lg:px-10 lg:pt-10 print:max-w-none print:p-0">
          {trialEnding ? (
            <p className="mb-6 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm print:hidden">
              <Gift className="size-4 shrink-0 text-primary" />
              <span className="flex-1">
                Your free trial ends in {trialLeft} {trialLeft === 1 ? "day" : "days"}. Add a card
                and choose a plan to keep what you use; nothing is charged before it ends, and
                nothing is deleted either way.
              </span>
              <Link
                href={`/o/${slug}/settings/billing`}
                className="basis-full ps-6 font-medium text-primary underline-offset-4 hover:underline sm:basis-auto sm:ps-0"
              >
                Add a card
              </Link>
            </p>
          ) : null}
          {ctx.billing.readOnly.length ? (
            <p className="mb-6 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-warning/40 bg-warning/10 px-4 py-2.5 text-sm print:hidden">
              <Lock className="size-4 shrink-0" />
              <span className="flex-1">
                Read-only, because they aren't in the plan:{" "}
                <span className="font-medium">{readOnlyLabels(ctx.billing).join(", ")}</span>.
                Nothing in them is deleted.
              </span>
              <Link
                href={`/o/${slug}/settings/billing`}
                className="basis-full ps-6 font-medium text-primary underline-offset-4 hover:underline sm:basis-auto sm:ps-0"
              >
                Plan and billing
              </Link>
            </p>
          ) : null}
          {children}
        </main>
      </div>
    </div>
  );
}
