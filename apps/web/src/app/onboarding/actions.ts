"use server";

import {
  INVOICING_ONLY_MODULES,
  parseBillingParam,
  parsePlanParam,
  planParam,
  TRIAL_DAYS,
} from "@bookalyze/core";
import { getDb, requireBillingCard, withBillingWriter } from "@bookalyze/db";
import { redirect } from "next/navigation";
import { z } from "zod";
import { type FieldErrors, fieldErrors, orgProfileSchema } from "@/lib/validation/org-profile";
import { logError } from "@/server/log";
import { listUserOrgs } from "@/server/org";
import { createOrganization } from "@/server/organizations";
import { requireSession } from "@/server/session";
import { stripeConfigured } from "@/server/stripe";

export type CreateOrgState = { errors?: FieldErrors; message?: string };

const nameSchema = z.string().trim().min(2, "Enter a name for this organization").max(100);

export async function createOrganizationAction(
  _prev: CreateOrgState,
  formData: FormData,
): Promise<CreateOrgState> {
  const session = await requireSession();
  const raw = Object.fromEntries(formData);
  const name = nameSchema.safeParse(raw.name);
  const profile = orgProfileSchema.safeParse(raw);
  if (!name.success || !profile.success) {
    return {
      errors: {
        ...(name.success ? {} : { name: name.error.issues[0]?.message }),
        ...(profile.success ? {} : fieldErrors(profile.error)),
      },
    };
  }
  // Free invoicing (`?plan=invoicing`): only Invoicing is switched on, and the plan step that
  // follows starts on the free plan, which asks for no card.
  const invoicingOnly = raw.plan === "invoicing";
  // Sign-up chooses a plan in Checkout (when payments are set up): a paid plan takes a card, with
  // an owner's first company free for 30 days and further companies charged from the start.
  const cardAtSignUp = stripeConfigured();
  const ownsOne = cardAtSignUp
    ? (await listUserOrgs(session.user.id)).some((o) => o.role === "owner")
    : false;
  let slug: string;
  try {
    const org = await createOrganization(
      session.user.id,
      name.data,
      profile.data,
      invoicingOnly ? { modules: INVOICING_ONLY_MODULES } : {},
    );
    slug = org.slug;
    if (cardAtSignUp) {
      await withBillingWriter(getDb(), { orgId: org.id }, (tx) =>
        requireBillingCard(tx, { orgId: org.id, trialDays: ownsOne ? 0 : TRIAL_DAYS }),
      );
    }
  } catch (error) {
    logError("onboarding.create_company_failed", error, { userId: session.user.id });
    return { message: "Something went wrong creating the organization. Please try again." };
  }
  if (!cardAtSignUp) redirect(`/o/${slug}`);
  // The plan from the website, read again rather than trusted: only parts and an interval we
  // know go on to the picker.
  const carried = new URLSearchParams(typeof raw.carry === "string" ? raw.carry : "");
  const parts = invoicingOnly ? [] : parsePlanParam(carried.get("plan"));
  const billing = parseBillingParam(carried.get("billing"));
  const query = parts
    ? `?plan=${encodeURIComponent(planParam(parts))}${billing ? `&billing=${billing}` : ""}`
    : "";
  redirect(`/start/${slug}${query}`);
}
