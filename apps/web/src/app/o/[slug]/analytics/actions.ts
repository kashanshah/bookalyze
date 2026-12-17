"use server";

import { saveAnalyticsSettings } from "@bookalyze/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { inOrg } from "@/server/accounting";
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
