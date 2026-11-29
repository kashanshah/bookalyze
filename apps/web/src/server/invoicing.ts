import "server-only";
import { can, type InvoicingProFeature } from "@bookalyze/core";
import { notFound } from "next/navigation";
import { guardWrites } from "./billing";
import { getOrgContext, type OrgContext, type OrgProfile } from "./org";

export type InvoicingContext = OrgContext & { profile: OrgProfile };

/**
 * The context for Invoicing pages, routes and actions: the Invoicing module must be on and the
 * company profile (country, main currency) must exist. 404s otherwise.
 */
export async function getInvoicingContext(slug: string): Promise<InvoicingContext> {
  const ctx = await getOrgContext(slug);
  if (!can(ctx.plan, ctx.enabledModules, "invoicing.documents") || !ctx.profile) notFound();
  await guardWrites(ctx, "invoicing");
  return ctx as InvoicingContext;
}

/** Whether the company has an Invoicing Pro feature (custom templates, no badge…). */
export function hasInvoicingPro(
  ctx: Pick<OrgContext, "plan" | "enabledModules">,
  feature: InvoicingProFeature,
): boolean {
  return can(ctx.plan, ctx.enabledModules, feature);
}
