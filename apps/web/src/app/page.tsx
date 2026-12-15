import { parseBillingParam, parsePlanParam, planParam } from "@bookalyze/core";
import { redirect } from "next/navigation";
import { defaultUserOrg } from "@/server/org";
import { getSession } from "@/server/session";

/**
 * Sends a signed-in person to their company. A plan from the website (`/?plan=reviews`, after
 * sign-in or from sign-up while signed in) opens that company's plan picker with it ticked, or
 * onboarding with it when there's no company yet.
 */
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; billing?: string }>;
}) {
  const params = await searchParams;
  const parts = parsePlanParam(params.plan);
  const billing = parseBillingParam(params.billing);
  const carry = parts
    ? `?plan=${encodeURIComponent(planParam(parts))}${billing ? `&billing=${billing}` : ""}`
    : "";
  const session = await getSession();
  if (!session)
    redirect(carry ? `/sign-in?redirect=${encodeURIComponent(`/${carry}`)}` : "/sign-in");
  const active = await defaultUserOrg(session);
  if (!active) redirect(`/onboarding${carry}`);
  redirect(carry ? `/o/${active.slug}/settings/billing${carry}` : `/o/${active.slug}`);
}
