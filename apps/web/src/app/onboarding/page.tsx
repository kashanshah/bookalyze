import { parseBillingParam, parsePlanParam, planParam } from "@bookalyze/core";
import type { Metadata } from "next";
import Link from "next/link";
import { Brand } from "@/components/brand";
import { referenceOptions } from "@/lib/reference-options";
import { listUserOrgs } from "@/server/org";
import { requireSession } from "@/server/session";
import { OnboardingAccountMenu, WrongAccountHint } from "./account-menu";
import { OnboardingForm } from "./onboarding-form";

export const metadata: Metadata = { title: "Set up your company" };

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; billing?: string }>;
}) {
  const params = await searchParams;
  // The plan from the website: "invoicing" is the shorter free invoicing set-up; any other plan
  // is passed on to the plan picker (`/start/[slug]?plan=…`).
  const parts = parsePlanParam(params.plan);
  const billing = parseBillingParam(params.billing);
  const carried = parts ? planParam(parts) : null;
  const plan = carried === "invoicing" ? "invoicing" : null;
  const carry = carried
    ? `plan=${encodeURIComponent(carried)}${billing ? `&billing=${billing}` : ""}`
    : "";
  const session = await requireSession(carry ? `/onboarding?${carry}` : "/onboarding");
  const orgs = await listUserOrgs(session.user.id);
  const firstName = session.user.name.split(" ")[0];
  return (
    <div className="min-h-dvh bg-sidebar">
      <header className="border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-6">
          <Brand className="h-7" />
          <div className="flex items-center gap-4">
            {orgs.length ? (
              <Link
                href="/"
                className="text-muted-foreground text-sm transition-colors hover:text-foreground"
              >
                Cancel
              </Link>
            ) : null}
            <OnboardingAccountMenu name={session.user.name} email={session.user.email} />
          </div>
        </div>
      </header>
      <main className="mx-auto grid max-w-5xl gap-10 px-6 py-10 lg:py-14">
        <div className="fade-in-0 slide-in-from-bottom-2 animate-in duration-500">
          <h1 className="font-semibold text-3xl tracking-tight">
            {orgs.length ? "Add another company" : `Welcome to Bookalyze, ${firstName}`}
          </h1>
          <p className="mt-2 max-w-2xl text-muted-foreground">
            {plan
              ? "Tell us who's sending the invoices. It takes under a minute, and invoicing is free forever."
              : `Let's set up ${orgs.length ? "its" : "your first company's"} books. It takes about a minute, and each company keeps its own books, settings and team.`}
          </p>
          {orgs.length ? null : <WrongAccountHint email={session.user.email} />}
        </div>
        <div className="fade-in-0 animate-in fill-mode-both delay-100 duration-500">
          <OnboardingForm {...referenceOptions()} plan={plan} carry={carry} />
        </div>
      </main>
    </div>
  );
}
