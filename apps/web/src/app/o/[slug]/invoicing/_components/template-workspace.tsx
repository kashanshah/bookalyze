import { INVOICING_PRO_FEATURES } from "@bookalyze/core";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { hasInvoicingPro, type InvoicingContext } from "@/server/invoicing";
import { loadPreviewContext } from "@/server/invoicing-render";
import { isOrgAdmin } from "@/server/org";
import type { TemplatePreviewContext } from "./template-sample-render";

/** How the designer and HTML editor open for this person: editing, or looking (and why). */
export async function templateWorkspace(
  ctx: InvoicingContext,
  options: { kept?: boolean } = {},
): Promise<{
  mode: "edit" | "demo";
  note: string | null;
  upgrade: boolean;
  preview: TemplatePreviewContext;
}> {
  const pro = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customTemplates);
  const admin = isOrgAdmin(ctx);
  const loaded = await loadPreviewContext(ctx);
  const preview: TemplatePreviewContext = {
    seller: loaded.seller,
    brand: loaded.brand,
    settings: loaded.settings,
    assetPrefixes: loaded.assetPrefixes,
  };
  if (pro && admin) return { mode: "edit", note: null, upgrade: false, preview };
  if (pro) {
    return {
      mode: "demo",
      note: "Only the company's owners and admins can change templates. You can look around.",
      upgrade: false,
      preview,
    };
  }
  return {
    mode: "demo",
    note: options.kept
      ? "Kept. Documents issued with it keep their look; new documents use a built-in template until you renew Pro. You can look, but not save."
      : "This is a demo: try anything, then upgrade to Invoicing Pro to save it and use it on your documents.",
    upgrade: true,
    preview,
  };
}

/** The way back to the Templates page, above a builder. */
export function BackToTemplates({ slug }: { slug: string }) {
  return (
    <Link
      href={`/o/${slug}/invoicing/templates`}
      className="inline-flex w-fit items-center gap-1.5 text-muted-foreground text-sm hover:text-foreground"
    >
      <ArrowLeft className="size-4 rtl:rotate-180" />
      Templates
    </Link>
  );
}
