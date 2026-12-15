import { PLAN_PART_INFO, parseBillingParam, parsePlanParam, planParam } from "@bookalyze/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { env, isGoogleEnabled, turnstileKeys } from "@/server/env";
import { getSession, safeRedirect } from "@/server/session";
import { SignUpForm } from "./sign-up-form";

export const metadata: Metadata = { title: "Create account" };

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ redirect?: string; email?: string; plan?: string; billing?: string }>;
}) {
  const params = await searchParams;
  const redirectTo = safeRedirect(params.redirect);
  // A plan from the website (`?plan=reviews`, `?plan=invoicing`) rides along to the plan picker.
  const parts = parsePlanParam(params.plan);
  const plan = parts ? planParam(parts) : null;
  const billing = parseBillingParam(params.billing);
  const carry = plan
    ? `plan=${encodeURIComponent(plan)}${billing ? `&billing=${billing}` : ""}`
    : "";
  if (await getSession()) redirect(carry && redirectTo === "/" ? `/?${carry}` : redirectTo);
  return (
    <SignUpForm
      redirectTo={redirectTo}
      googleEnabled={isGoogleEnabled()}
      inviteOnly={env().SIGNUP_MODE === "invite_only"}
      initialEmail={params.email}
      plan={plan}
      planNames={parts?.map((p) => PLAN_PART_INFO[p].name) ?? []}
      carry={carry}
      turnstileSiteKey={turnstileKeys()?.siteKey}
    />
  );
}
