import {
  BUILTIN_TEMPLATE_INFO,
  BUILTIN_TEMPLATE_NAMES,
  buildRenderModel,
  builtinDesign,
  INVOICE_DOCUMENT_KIND_INFO,
  INVOICE_DOCUMENT_KINDS,
  INVOICING_PRO_FEATURES,
  type InvoiceDocumentKind,
  renderDocumentHtml,
  sampleRenderInput,
} from "@bookalyze/core";
import { getInvoicingSettings } from "@bookalyze/db";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { inOrg } from "@/server/accounting";
import { getInvoicingContext, hasInvoicingPro } from "@/server/invoicing";
import { loadPreviewContext } from "@/server/invoicing-render";
import { isOrgAdmin } from "@/server/org";
import { PreviewFrame } from "../_components/preview-frame";
import { TemplateDefaults, UseTemplateButton } from "../_components/template-defaults";

export const metadata: Metadata = { title: "Templates" };

/**
 * How documents look: the built-in templates shown with the company's own name, logo and colour,
 * and which one each kind of document uses.
 */
export default async function TemplatesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getInvoicingContext(slug);
  const [preview, settings] = await Promise.all([
    loadPreviewContext(ctx),
    inOrg(ctx, (tx) => getInvoicingSettings(tx)),
  ]);
  const defaults: Record<string, string> = { ...(settings?.defaultTemplates ?? {}) };
  const canManage = isOrgAdmin(ctx);
  const pro = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customTemplates);
  const sample = sampleRenderInput({
    kind: "invoice",
    currency: ctx.profile.baseCurrency,
    countryCode: ctx.profile.countryCode,
    registered: preview.seller.registered,
  });
  const html = (name: (typeof BUILTIN_TEMPLATE_NAMES)[number]) =>
    renderDocumentHtml(
      buildRenderModel({
        ...sample,
        seller: preview.seller,
        brand: preview.brand,
        settings: preview.settings,
      }),
      { engine: "design", design: builtinDesign(name) },
      { fontBaseUrl: "/invoice-fonts/" },
    );
  const usedFor = (template: string) =>
    INVOICE_DOCUMENT_KINDS.filter((k) => (defaults[k] ?? "classic") === template);
  const mainKinds: InvoiceDocumentKind[] = ["invoice", "quote", "credit_note", "sales_receipt"];
  const options = [
    ...BUILTIN_TEMPLATE_NAMES.map((n) => ({
      value: n,
      label: BUILTIN_TEMPLATE_INFO[n].label,
      group: "Built in",
    })),
    ...preview.templates.map((t) => ({ value: t.id, label: t.name, group: "Your templates" })),
  ];

  return (
    <div className="grid gap-8">
      <PageHeader
        title="Templates"
        description="How your documents look. Each one uses your logo, colour and footer from the Brand page, and your details from Settings."
        actions={
          <Button asChild variant="outline">
            <Link href={`/o/${slug}/company/brand`}>Logo and colour</Link>
          </Button>
        }
      />

      <section className="grid gap-x-6 gap-y-10 sm:grid-cols-2 xl:grid-cols-3">
        {BUILTIN_TEMPLATE_NAMES.map((name) => {
          const kinds = usedFor(name);
          const isInvoiceDefault = kinds.includes("invoice");
          return (
            <figure key={name} className="grid content-start gap-3">
              <PreviewFrame
                html={html(name)}
                title={`${BUILTIN_TEMPLATE_INFO[name].label} template`}
              />
              <figcaption className="grid gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{BUILTIN_TEMPLATE_INFO[name].label}</span>
                  {isInvoiceDefault ? (
                    <Badge variant="primary">Used for invoices</Badge>
                  ) : canManage ? (
                    <UseTemplateButton
                      slug={slug}
                      template={name}
                      kinds={mainKinds}
                      label="Use this one"
                    />
                  ) : null}
                </div>
                <p className="text-muted-foreground text-sm">
                  {BUILTIN_TEMPLATE_INFO[name].description}
                </p>
                {kinds.length > 0 && !(kinds.length === 1 && isInvoiceDefault) ? (
                  <p className="text-muted-foreground text-xs">
                    Default for{" "}
                    {kinds
                      .map((k) => INVOICE_DOCUMENT_KIND_INFO[k].plural.toLowerCase())
                      .join(", ")}
                  </p>
                ) : null}
              </figcaption>
            </figure>
          );
        })}
      </section>

      <div className="grid gap-8 lg:grid-cols-2">
        <section className="grid content-start gap-3">
          <div>
            <h2 className="font-semibold text-base">Which template each document uses</h2>
            <p className="mt-1 text-muted-foreground text-sm">
              {canManage
                ? "Any document can still pick another in the editor. Issued documents keep the look they were issued with."
                : "Only owners and admins can change these."}
            </p>
          </div>
          <TemplateDefaults
            slug={slug}
            kinds={[...INVOICE_DOCUMENT_KINDS]}
            defaults={defaults}
            options={options}
            canManage={canManage}
          />
        </section>

        <section className="grid content-start gap-3 rounded-2xl border p-6">
          <div className="flex items-center gap-2">
            <h2 className="font-semibold text-base">Your own template</h2>
            {pro ? null : <Badge variant="secondary">Invoicing Pro</Badge>}
          </div>
          <p className="text-muted-foreground text-sm leading-relaxed">
            Move blocks around, choose fonts and colours, rename every label (or write them in
            another language) and add your own fields, with the document updating as you go. Designs
            you make stay yours: documents issued with them keep their look even if you stop Pro.
          </p>
          {pro ? (
            <p className="text-sm">The designer opens here in the next update.</p>
          ) : (
            <div>
              <Button asChild>
                <Link href={`/o/${slug}/settings/billing?upgrade=invoicing_pro`}>
                  See Invoicing Pro
                </Link>
              </Button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
