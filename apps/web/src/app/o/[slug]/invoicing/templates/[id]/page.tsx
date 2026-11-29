import { BUILTIN_DESIGNS, isBuiltinTemplateName, parseDesign } from "@bookalyze/core";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { Alert } from "@/components/ui/alert";
import { getInvoicingContext } from "@/server/invoicing";
import { loadInvoiceTemplate } from "@/server/invoicing-templates";
import { HtmlTemplateEditor } from "../../_components/html-template-editor";
import { TemplateDesigner } from "../../_components/template-designer";
import { BackToTemplates, templateWorkspace } from "../../_components/template-workspace";

export const metadata: Metadata = { title: "Template" };

/** One of the company's templates, in the designer or the HTML editor. */
export default async function TemplatePage({
  params,
}: {
  params: Promise<{ slug: string; id: string }>;
}) {
  const { slug, id } = await params;
  const ctx = await getInvoicingContext(slug);
  const row = await loadInvoiceTemplate(ctx, id);
  if (!row) notFound();
  const workspace = await templateWorkspace(ctx, { kept: true });
  const mode = row.isArchived ? "demo" : workspace.mode;
  const note = row.isArchived
    ? "This template is archived. Restore it from the Templates page to change it."
    : workspace.note;
  const parsed = row.engine === "design" ? parseDesign(row.design) : null;

  return (
    <div className="grid gap-6">
      <div className="grid gap-3">
        <BackToTemplates slug={slug} />
        <PageHeader
          title={row.name}
          description={row.engine === "html" ? "HTML template" : "Designed template"}
        />
      </div>
      {row.engine === "html" ? (
        <HtmlTemplateEditor
          slug={slug}
          mode={mode}
          demoNote={note}
          upgrade={workspace.upgrade && !row.isArchived}
          preview={workspace.preview}
          initial={{ id: row.id, name: row.name, html: row.html ?? "", css: row.css ?? "" }}
        />
      ) : (
        <>
          {parsed && !parsed.ok ? (
            <Alert variant="destructive">
              This design couldn't be read, so it opens as Classic. Saving replaces it.
            </Alert>
          ) : null}
          <TemplateDesigner
            slug={slug}
            mode={mode}
            demoNote={note}
            upgrade={workspace.upgrade && !row.isArchived}
            preview={workspace.preview}
            initial={{
              id: row.id,
              name: row.name,
              design: parsed?.ok ? parsed.design : structuredClone(BUILTIN_DESIGNS.classic),
              basedOn: row.basedOn && isBuiltinTemplateName(row.basedOn) ? row.basedOn : null,
            }}
          />
        </>
      )}
    </div>
  );
}
