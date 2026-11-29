import {
  BLOCK_LABELS,
  BUILTIN_DESIGNS,
  BUILTIN_TEMPLATE_INFO,
  BUILTIN_TEMPLATE_NAMES,
  builtinDesign,
  INVOICE_DOCUMENT_KIND_INFO,
  INVOICE_DOCUMENT_KINDS,
  INVOICING_PRO_FEATURES,
  type InvoiceDocumentKind,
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
import { listInvoiceTemplates, renderTemplateOf } from "@/server/invoicing-templates";
import { isOrgAdmin } from "@/server/org";
import { PreviewFrame } from "../_components/preview-frame";
import { ProUpgrade } from "../_components/pro-upgrade";
import { ArchivedTemplateRow, TemplateCard } from "../_components/template-card";
import { TemplateDefaults, UseTemplateButton } from "../_components/template-defaults";
import { renderSample, type SampleOptions } from "../_components/template-sample-render";

export const metadata: Metadata = { title: "Templates" };

/** What a company that stopped Invoicing Pro is told about the templates it made. */
const KEPT_TEMPLATES_NOTE =
  "Kept. Documents issued with them keep their look; new documents use a built-in template until you renew Pro.";

/**
 * How documents look: the built-in templates shown with the company's own name, logo and colour,
 * the company's own templates (Invoicing Pro), and which one each kind of document uses.
 */
export default async function TemplatesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getInvoicingContext(slug);
  const [preview, settings, own] = await Promise.all([
    loadPreviewContext(ctx),
    inOrg(ctx, (tx) => getInvoicingSettings(tx)),
    listInvoiceTemplates(ctx),
  ]);
  const defaults: Record<string, string> = { ...(settings?.defaultTemplates ?? {}) };
  const canManage = isOrgAdmin(ctx);
  const pro = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customTemplates);
  const canEdit = pro && canManage;
  const sample: SampleOptions = {
    kind: "invoice",
    currency: ctx.profile.baseCurrency,
    long: false,
  };
  const html = (name: (typeof BUILTIN_TEMPLATE_NAMES)[number]) =>
    renderSample({ engine: "design", design: builtinDesign(name) }, preview, sample);
  const usedFor = (template: string) =>
    INVOICE_DOCUMENT_KINDS.filter((k) => (defaults[k] ?? "classic") === template);
  const kindList = (kinds: InvoiceDocumentKind[]) =>
    kinds.map((k) => INVOICE_DOCUMENT_KIND_INFO[k].plural.toLowerCase()).join(", ");
  const mainKinds: InvoiceDocumentKind[] = ["invoice", "quote", "credit_note", "sales_receipt"];
  const active = own.filter((t) => !t.isArchived);
  const archived = own.filter((t) => t.isArchived);
  const options = [
    ...BUILTIN_TEMPLATE_NAMES.map((n) => ({
      value: n,
      label: BUILTIN_TEMPLATE_INFO[n].label,
      group: "Built in",
    })),
    ...preview.templates.map((t) => ({ value: t.id, label: t.name, group: "Your templates" })),
  ];

  return (
    <div className="grid gap-10">
      <PageHeader
        title="Templates"
        description="How your documents look. Each one uses your logo, colour and footer from the Brand page, and your details from Settings."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href={`/o/${slug}/company/brand`}>Logo and colour</Link>
            </Button>
            {canEdit ? (
              <Button asChild>
                <Link href={`/o/${slug}/invoicing/templates/new`}>New template</Link>
              </Button>
            ) : null}
          </div>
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
                  <div className="flex flex-wrap items-center gap-2">
                    {canEdit ? (
                      <Button asChild size="sm" variant="ghost">
                        <Link href={`/o/${slug}/invoicing/templates/new?from=${name}`}>
                          Customise
                        </Link>
                      </Button>
                    ) : null}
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
                </div>
                <p className="text-muted-foreground text-sm">
                  {BUILTIN_TEMPLATE_INFO[name].description}
                </p>
                {kinds.length > 0 && !(kinds.length === 1 && isInvoiceDefault) ? (
                  <p className="text-muted-foreground text-xs">Default for {kindList(kinds)}</p>
                ) : null}
              </figcaption>
            </figure>
          );
        })}
      </section>

      <section className="grid gap-5" aria-labelledby="own-templates">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 id="own-templates" className="font-semibold text-base">
                Your templates
              </h2>
              <Badge variant="secondary">Invoicing Pro</Badge>
            </div>
            <p className="mt-1 max-w-prose text-muted-foreground text-sm">
              {pro
                ? "Design your own with blocks, fonts and colours, or write it in HTML. Designs you make stay yours: documents issued with them keep their look."
                : active.length > 0
                  ? KEPT_TEMPLATES_NOTE
                  : "Your own layout, fonts and colours, or your own HTML."}
            </p>
          </div>
          {canEdit && active.length > 0 ? (
            <Button asChild variant="outline" size="sm">
              <Link href={`/o/${slug}/invoicing/templates/new?engine=html`}>Write in HTML</Link>
            </Button>
          ) : null}
        </div>

        {active.length > 0 ? (
          <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 xl:grid-cols-3">
            {active.map((row) => {
              const template = renderTemplateOf(row);
              const kinds = INVOICE_DOCUMENT_KINDS.filter((k) => defaults[k] === row.id);
              return (
                <TemplateCard
                  key={row.id}
                  slug={slug}
                  id={row.id}
                  name={row.name}
                  engine={row.engine === "html" ? "html" : "design"}
                  html={template ? renderSample(template, preview, sample) : ""}
                  usedFor={kinds.length ? kindList(kinds) : null}
                  canEdit={canEdit}
                />
              );
            })}
          </div>
        ) : pro ? (
          canManage ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <StartCard
                href={`/o/${slug}/invoicing/templates/new`}
                title="Design one"
                body="Start from a built-in template, then move blocks, pick fonts and colours, and see it change as you go."
                action="Open the designer"
              />
              <StartCard
                href={`/o/${slug}/invoicing/templates/new?engine=html`}
                title="Write it in HTML"
                body="Full control with HTML, CSS and placeholders like {{invoice.number}}. Start from our Classic HTML if you like."
                action="Open the HTML editor"
              />
            </div>
          ) : (
            <p className="rounded-xl border border-dashed p-6 text-muted-foreground text-sm">
              No templates yet. Owners and admins can make them here.
            </p>
          )
        ) : (
          <ProUpgrade
            slug={slug}
            feature={INVOICING_PRO_FEATURES.customTemplates}
            title="Make documents that look like yours"
            body="Move blocks, choose fonts and colours, rename every label, or write your own HTML, with the document updating as you go. Have a look first: the designer opens as a demo."
            preview={<DesignerSketch />}
          />
        )}

        {!pro ? (
          <div className="flex flex-wrap gap-3 text-sm">
            <Link
              className="text-primary underline-offset-4 hover:underline"
              href={`/o/${slug}/invoicing/templates/new`}
            >
              Try the designer
            </Link>
            <Link
              className="text-primary underline-offset-4 hover:underline"
              href={`/o/${slug}/invoicing/templates/new?engine=html`}
            >
              See the HTML editor
            </Link>
          </div>
        ) : null}

        {archived.length > 0 ? (
          <details className="group rounded-2xl border bg-card">
            <summary className="cursor-pointer select-none px-4 py-3 text-sm sm:px-5">
              Archived ({archived.length})
            </summary>
            <ul className="divide-y border-t">
              {archived.map((row) => (
                <ArchivedTemplateRow
                  key={row.id}
                  slug={slug}
                  id={row.id}
                  name={row.name}
                  canEdit={canEdit}
                />
              ))}
            </ul>
          </details>
        ) : null}
      </section>

      <section className="grid max-w-2xl content-start gap-3">
        <div>
          <h2 className="font-semibold text-base">Which template each document uses</h2>
          <p className="mt-1 text-muted-foreground text-sm">
            {canManage
              ? "Any document can still pick another in the editor, and a customer can have their own on the customer's page. Issued documents keep the look they were issued with."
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
    </div>
  );
}

function StartCard({
  href,
  title,
  body,
  action,
}: {
  href: string;
  title: string;
  body: string;
  action: string;
}) {
  return (
    <div className="grid content-start gap-3 rounded-2xl border bg-card p-5">
      <h3 className="font-medium">{title}</h3>
      <p className="text-muted-foreground text-sm leading-relaxed">{body}</p>
      <div>
        <Button asChild variant="outline" size="sm">
          <Link href={href}>{action}</Link>
        </Button>
      </div>
    </div>
  );
}

/** A small picture of the designer for the upgrade prompt: the block list as it appears. */
function DesignerSketch() {
  const blocks = BUILTIN_DESIGNS.modern.blocks.slice(0, 6);
  return (
    <ol className="grid gap-1.5">
      {blocks.map((b, i) => (
        <li
          // biome-ignore lint/suspicious/noArrayIndexKey: a static sketch.
          key={i}
          className={`flex items-center justify-between rounded-md border bg-background px-2.5 py-1.5 ${i === 1 ? "border-primary" : ""}`}
        >
          <span>{BLOCK_LABELS[b.type]}</span>
          <span className="text-muted-foreground">⋮⋮</span>
        </li>
      ))}
    </ol>
  );
}
