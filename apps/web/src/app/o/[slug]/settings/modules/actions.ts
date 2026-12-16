"use server";

import { isModuleKey, isPlanOnlyModule, modules, toggleModule } from "@bookalyze/core";
import { getDb, schema, withOrg } from "@bookalyze/db";
import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { getOrgContext, isOrgAdmin } from "@/server/org";

export type ModuleToggleResult = { ok: true } | { ok: false; message: string };

export async function setModuleEnabledAction(
  slug: string,
  key: string,
  enabled: boolean,
): Promise<ModuleToggleResult> {
  const ctx = await getOrgContext(slug);
  if (!isOrgAdmin(ctx)) return { ok: false, message: "Only owners and admins can change modules." };
  if (!isModuleKey(key)) return { ok: false, message: "Unknown module." };
  // Invoicing Pro and Books Pro come with a plan, never with a switch.
  if (isPlanOnlyModule(key)) {
    return {
      ok: false,
      message: `${modules[key].label} comes with a plan. Choose it in Plan and billing.`,
    };
  }

  // Plan-only modules aren't counted as depending on what they add to: they have no switch, and
  // they go off with it. Otherwise "Turn off Books Pro first" would ask for the impossible.
  const switchable = ctx.enabledModules.filter((m) => !isPlanOnlyModule(m));
  const result = toggleModule(switchable, key, enabled, ctx.plan.modules);
  if (!result.ok) return { ok: false, message: result.reason };

  await withOrg(getDb(), { orgId: ctx.org.id, userId: ctx.session.user.id }, async (tx) => {
    await tx
      .insert(schema.organizationModules)
      .values({
        organizationId: ctx.org.id,
        moduleKey: key,
        enabled,
        updatedBy: ctx.session.user.id,
      })
      .onConflictDoUpdate({
        target: [schema.organizationModules.organizationId, schema.organizationModules.moduleKey],
        set: { enabled, updatedBy: ctx.session.user.id, updatedAt: sql`now()` },
      });
    await audit(tx, {
      orgId: ctx.org.id,
      actorUserId: ctx.session.user.id,
      action: enabled ? "module.enabled" : "module.disabled",
      entityType: "module",
      entityId: key,
    });
  });
  revalidatePath(`/o/${slug}`, "layout");
  return { ok: true };
}

/**
 * Switches on the free books (Accounting and Banking) for a company that started with invoicing
 * only. Its chart of accounts was made at sign-up, and every invoice is already posted to it.
 */
export async function turnOnFreeBooksAction(slug: string): Promise<ModuleToggleResult> {
  for (const key of ["accounting", "banking"] as const) {
    const ctx = await getOrgContext(slug);
    if (ctx.enabledModules.includes(key)) continue;
    const result = await setModuleEnabledAction(slug, key, true);
    if (!result.ok) return result;
  }
  return { ok: true };
}
