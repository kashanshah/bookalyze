"use server";

import { randomBytes } from "node:crypto";
import {
  checkCustomFieldValues,
  INVOICING_PRO_FEATURES,
  isBuiltinTemplateName,
  LABEL_MAX_LENGTH,
  parseCustomFieldDefs,
  parseLabelOverrides,
  printedLabelTexts,
} from "@bookalyze/core";
import {
  getInvoicingCustomer,
  getInvoicingSettings,
  listTemplates,
  saveInvoicingCustomer,
  setPortalToken,
} from "@bookalyze/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { inOrg } from "@/server/accounting";
import { audit } from "@/server/audit";
import {
  fail,
  friendly,
  getInvoicingContext,
  hasInvoicingPro,
  type InvoicingContext,
  type InvoicingResult,
  invalid,
  needsPro,
  validId,
} from "@/server/invoicing";

/*
 * A customer's Invoicing Pro settings: the template and labels their documents print with, their
 * custom field values, and their portal link. Anyone in the company who can edit customers can
 * change them (contacts are editable by every member).
 */

const page = (slug: string, id: string) => `/o/${slug}/invoicing/customers/${id}`;

const templateSchema = z.object({
  contactId: z.uuid(),
  /** "" for the company's default, a built-in name, or a saved template's id. */
  template: z.string().trim().max(120),
});

/**
 * Chooses the template a customer's new documents print with: the company default, a built-in
 * one, or one of the company's saved templates (Invoicing Pro).
 */
export async function saveCustomerTemplate(
  slug: string,
  input: z.input<typeof templateSchema>,
): Promise<InvoicingResult> {
  const ctx = await getInvoicingContext(slug);
  if (!hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customTemplates)) {
    return needsPro(ctx, "A template for one customer", "template");
  }
  const parsed = templateSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { contactId, template } = parsed.data;
  try {
    const result = await inOrg(ctx, async (tx) => {
      let patch: { builtinTemplate: string | null; templateId: string | null };
      if (!template) patch = { builtinTemplate: null, templateId: null };
      else if (isBuiltinTemplateName(template))
        patch = { builtinTemplate: template, templateId: null };
      else {
        const saved = validId(template)
          ? (await listTemplates(tx)).find((t) => t.id === template)
          : undefined;
        if (!saved) return fail("That template wasn't found.", "template");
        patch = { builtinTemplate: null, templateId: saved.id };
      }
      const before = await getInvoicingCustomer(tx, contactId);
      const row = await saveInvoicingCustomer(tx, {
        orgId: ctx.org.id,
        userId: ctx.session.user.id,
        contactId,
        patch,
      });
      await audit(tx, {
        orgId: ctx.org.id,
        actorUserId: ctx.session.user.id,
        action: "invoicing.customer_template_changed",
        entityType: "contact",
        entityId: contactId,
        before: before
          ? { builtinTemplate: before.builtinTemplate, templateId: before.templateId }
          : null,
        after: { builtinTemplate: row.builtinTemplate, templateId: row.templateId },
      });
      return { ok: true as const };
    });
    if (result.ok) revalidatePath(page(slug, contactId));
    return result;
  } catch (error) {
    return friendly(error);
  }
}

const labelsSchema = z.object({
  contactId: z.uuid(),
  labels: z.record(z.string().max(120), z.string().max(LABEL_MAX_LENGTH * 2)),
});

/**
 * Renames or translates printed labels for one customer, over the company's own ("Bill to" →
 * "Facturer à"). Blank ones are dropped. Invoicing Pro.
 */
export async function saveCustomerLabels(
  slug: string,
  input: z.input<typeof labelsSchema>,
): Promise<InvoicingResult> {
  const ctx = await getInvoicingContext(slug);
  if (!hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customTemplates)) {
    return needsPro(ctx, "Labels for one customer", "labels");
  }
  const parsed = labelsSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const known = new Set(printedLabelTexts());
  const tooLong = Object.entries(parsed.data.labels).find(
    ([, v]) => v.trim().length > LABEL_MAX_LENGTH,
  );
  if (tooLong) {
    return fail(`Keep each label under ${LABEL_MAX_LENGTH} characters.`, `labels.${tooLong[0]}`);
  }
  const labels = Object.fromEntries(
    Object.entries(parseLabelOverrides(parsed.data.labels)).filter(
      ([k, v]) => known.has(k.includes(":") ? k.slice(k.indexOf(":") + 1) : k) && v !== k,
    ),
  );
  return saveCustomerPatch(ctx, slug, parsed.data.contactId, { labels }, "labels");
}

const fieldsSchema = z.object({
  contactId: z.uuid(),
  values: z.record(z.string().max(40), z.string().max(600)),
});

/** Saves a customer's custom field values ("Account number"…), checked against Settings. Invoicing Pro. */
export async function saveCustomerFieldValues(
  slug: string,
  input: z.input<typeof fieldsSchema>,
): Promise<InvoicingResult> {
  const ctx = await getInvoicingContext(slug);
  if (!hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customFields)) {
    return needsPro(ctx, "Custom fields", "customFields");
  }
  const parsed = fieldsSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const settings = await inOrg(ctx, (tx) => getInvoicingSettings(tx));
  const defs = parseCustomFieldDefs(settings?.customFields);
  const checked = checkCustomFieldValues(defs, "customer", parsed.data.values);
  const errors = Object.entries(checked.errors);
  if (errors.length) {
    return {
      ok: false,
      message: errors[0]?.[1] ?? "Check the values.",
      errors: Object.fromEntries(errors.map(([k, m]) => [`values.${k}`, m])),
    };
  }
  return saveCustomerPatch(
    ctx,
    slug,
    parsed.data.contactId,
    { customFields: checked.values },
    "customFields",
  );
}

async function saveCustomerPatch(
  ctx: InvoicingContext,
  slug: string,
  contactId: string,
  patch: { labels?: Record<string, string>; customFields?: Record<string, string> },
  what: "labels" | "customFields",
): Promise<InvoicingResult> {
  try {
    await inOrg(ctx, async (tx) => {
      const before = await getInvoicingCustomer(tx, contactId);
      const row = await saveInvoicingCustomer(tx, {
        orgId: ctx.org.id,
        userId: ctx.session.user.id,
        contactId,
        patch,
      });
      await audit(tx, {
        orgId: ctx.org.id,
        actorUserId: ctx.session.user.id,
        action:
          what === "labels"
            ? "invoicing.customer_labels_changed"
            : "invoicing.customer_fields_changed",
        entityType: "contact",
        entityId: contactId,
        before: before ? { [what]: before[what] } : null,
        after: { [what]: row[what] },
      });
    });
    revalidatePath(page(slug, contactId));
    return { ok: true };
  } catch (error) {
    return friendly(error);
  }
}

const portalSchema = z.object({
  contactId: z.uuid(),
  /** "create" a link (or a new one, which stops the old), or "remove" it. */
  action: z.enum(["create", "remove"]),
});

/**
 * Makes a customer's portal link (a new one stops the old link working) or turns it off.
 * Invoicing Pro. Returns the link's path.
 */
export async function setCustomerPortalLink(
  slug: string,
  input: z.input<typeof portalSchema>,
): Promise<InvoicingResult<{ path: string | null }>> {
  const ctx = await getInvoicingContext(slug);
  const parsed = portalSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { contactId, action } = parsed.data;
  if (action === "create" && !hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.portal)) {
    return needsPro(ctx, "The customer portal", "portal");
  }
  const token = action === "create" ? randomBytes(24).toString("base64url") : null;
  try {
    await inOrg(ctx, async (tx) => {
      const before = await getInvoicingCustomer(tx, contactId);
      await setPortalToken(tx, {
        orgId: ctx.org.id,
        userId: ctx.session.user.id,
        contactId,
        token,
      });
      await audit(tx, {
        orgId: ctx.org.id,
        actorUserId: ctx.session.user.id,
        action: token
          ? before?.portalToken
            ? "invoicing.portal_link_replaced"
            : "invoicing.portal_link_created"
          : "invoicing.portal_link_removed",
        entityType: "contact",
        entityId: contactId,
        // The token itself is a secret link: never kept in the audit log.
        before: { hadLink: Boolean(before?.portalToken) },
        after: { hasLink: Boolean(token) },
      });
    });
    revalidatePath(page(slug, contactId));
    return { ok: true, path: token ? `/p/${token}` : null };
  } catch (error) {
    return friendly(error);
  }
}
