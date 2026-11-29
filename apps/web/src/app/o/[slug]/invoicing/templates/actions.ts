"use server";

import { revalidatePath } from "next/cache";
import { getInvoicingContext, type InvoicingResult } from "@/server/invoicing";
import {
  duplicateInvoiceTemplate,
  saveInvoiceTemplate,
  setInvoiceTemplateArchived,
  uploadTemplateAsset,
} from "@/server/invoicing-templates";

/** Templates show in the editor, the gallery and every document's picker. */
function refresh<T extends InvoicingResult>(slug: string, result: T): T {
  if (result.ok) revalidatePath(`/o/${slug}/invoicing`, "layout");
  return result;
}

/**
 * Creates a custom template (Invoicing Pro), or saves changes to one (`id`). `engine` is
 * "design" (a `design` from the template designer) or "html" (`html` and optional `css` with
 * {{placeholders}}). Answers with the template's id and `problems`: notes on what was tidied or
 * will be removed when printing.
 */
export async function saveInvoiceTemplateAction(slug: string, input: unknown) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await saveInvoiceTemplate(ctx, input));
}

/** Makes a copy of a custom template, named "… (copy)" (Invoicing Pro). */
export async function duplicateInvoiceTemplateAction(slug: string, id: string) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await duplicateInvoiceTemplate(ctx, id));
}

/**
 * Archives a custom template (`archived: true`) or restores it. Documents that use it keep
 * their look; it stops being the default for any kind of document.
 */
export async function setInvoiceTemplateArchivedAction(
  slug: string,
  id: string,
  archived: boolean,
) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await setInvoiceTemplateArchived(ctx, id, archived));
}

/** Uploads an image for a template (PNG, JPEG, GIF or WebP, up to 1 MB) and returns its URL. */
export async function uploadTemplateAssetAction(slug: string, form: FormData) {
  const ctx = await getInvoicingContext(slug);
  const file = form.get("file");
  return uploadTemplateAsset(ctx, file instanceof File ? file : null);
}
