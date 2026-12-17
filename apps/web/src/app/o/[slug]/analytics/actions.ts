"use server";

import { can } from "@bookalyze/core";
import { saveAnalyticsSettings, setDigestOptOut } from "@bookalyze/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { inOrg } from "@/server/accounting";
import { sendAnalyticsDigest } from "@/server/analytics-digest";
import { audit } from "@/server/audit";
import { isOrgAdmin } from "@/server/org";
import { getAnalyticsContext } from "@/server/sku-analytics";

export type AnalyticsActionResult =
  | { ok: true }
  | { ok: false; message: string; errors?: Record<string, string> };

function issues(error: z.ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) errors[String(issue.path[0] ?? "form")] ??= issue.message;
  return errors;
}

const whole = (message: string, min: number, max: number) =>
  z.coerce.number({ error: message }).int(message).min(min, message).max(max, message);

const settingsSchema = z.object({
  minMarginPct: whole("Enter a whole percent from -100 to 100.", -100, 100),
  minRoiPct: whole("Enter a whole percent from -100 to 1000.", -100, 1000),
  maxDaysOfStock: whole("Enter whole days from 1 to 730.", 1, 730),
  maxStockAgeDays: whole("Enter whole days from 1 to 730.", 1, 730),
  minUnits: whole("Enter a whole number of units from 1 to 100,000.", 1, 100_000),
});

/** The company's thresholds for each warning sign on Products to act on. */
export async function saveAnalyticsSettingsAction(
  slug: string,
  input: unknown,
): Promise<AnalyticsActionResult> {
  const ctx = await getAnalyticsContext(slug);
  if (!isOrgAdmin(ctx)) return { ok: false, message: "Only owners and admins can change this." };
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Check the highlighted fields.", errors: issues(parsed.error) };
  }
  await inOrg(ctx, async (tx) => {
    await saveAnalyticsSettings(tx, {
      orgId: ctx.org.id,
      userId: ctx.session.user.id,
      ...parsed.data,
    });
    await audit(tx, {
      orgId: ctx.org.id,
      actorUserId: ctx.session.user.id,
      action: "analytics.settings_saved",
      entityType: "organization",
      entityId: ctx.org.id,
      after: parsed.data,
    });
  });
  revalidatePath(`/o/${slug}/analytics`);
  return { ok: true };
}

/** Turns the weekly analytics email on or off for the person signed in. */
export async function setDigestEmailAction(
  slug: string,
  input: unknown,
): Promise<AnalyticsActionResult> {
  const ctx = await getAnalyticsContext(slug, "analytics.alerts");
  if (!isOrgAdmin(ctx)) {
    return { ok: false, message: "The weekly email goes to owners and admins only." };
  }
  const parsed = z.object({ on: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false, message: "Something went wrong. Try again." };
  await inOrg(ctx, async (tx) => {
    await setDigestOptOut(tx, {
      orgId: ctx.org.id,
      userId: ctx.session.user.id,
      optedOut: !parsed.data.on,
    });
    await audit(tx, {
      orgId: ctx.org.id,
      actorUserId: ctx.session.user.id,
      action: parsed.data.on ? "analytics.digest_on" : "analytics.digest_off",
      entityType: "organization",
      entityId: ctx.org.id,
    });
  });
  revalidatePath(`/o/${slug}/analytics`);
  return { ok: true };
}

export type DigestPreviewResult =
  | { ok: true; sent: boolean; message: string }
  | { ok: false; message: string };

/** Sends this week's email now to the person signed in only, to see what it looks like. */
export async function sendDigestPreviewAction(slug: string): Promise<DigestPreviewResult> {
  const ctx = await getAnalyticsContext(slug, "analytics.alerts");
  if (!isOrgAdmin(ctx) || !can(ctx.plan, ctx.enabledModules, "analytics.alerts")) {
    return { ok: false, message: "The weekly email goes to owners and admins only." };
  }
  const { result } = await sendAnalyticsDigest(ctx.org.id, {
    force: true,
    onlyTo: ctx.session.user.id,
  });
  switch (result) {
    case "sent":
      return { ok: true, sent: true, message: `Sent to ${ctx.session.user.email}.` };
    case "nothing_new":
      return {
        ok: true,
        sent: false,
        message: "Nothing new since the last weekly email, so there was nothing to send.",
      };
    case "no_recipients":
      return { ok: false, message: "Turn the email on for yourself first." };
    default:
      return { ok: false, message: "The email couldn't be sent. Try again in a minute." };
  }
}
