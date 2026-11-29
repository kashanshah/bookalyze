import {
  BUILTIN_DESIGNS,
  BUILTIN_TEMPLATE_INFO,
  type BuiltinTemplateName,
  isBuiltinTemplateName,
  STARTER_HTML_TEMPLATE,
} from "@bookalyze/core";
import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { getInvoicingContext } from "@/server/invoicing";
import { HtmlTemplateEditor } from "../../_components/html-template-editor";
import { TemplateDesigner } from "../../_components/template-designer";
import { BackToTemplates, templateWorkspace } from "../../_components/template-workspace";

export const metadata: Metadata = { title: "New template" };

/**
 * A new template: the designer (`?from=modern` starts from a built-in) or the HTML editor
 * (`?engine=html`). Free companies get the same screen as a demo they can't save.
 */
export default async function NewTemplatePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ engine?: string; from?: string }>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const ctx = await getInvoicingContext(slug);
  const workspace = await templateWorkspace(ctx);
  const html = query.engine === "html";
  const from: BuiltinTemplateName =
    query.from && isBuiltinTemplateName(query.from) ? query.from : "classic";

  return (
    <div className="grid gap-6">
      <div className="grid gap-3">
        <BackToTemplates slug={slug} />
        <PageHeader
          title={html ? "New HTML template" : "New template"}
          description={
            html
              ? "Write your document in HTML and CSS, with placeholders for everything it prints."
              : "Arrange the blocks, then choose fonts and colours. The preview uses your company's details."
          }
        />
      </div>
      {html ? (
        <HtmlTemplateEditor
          slug={slug}
          mode={workspace.mode}
          demoNote={workspace.note}
          upgrade={workspace.upgrade}
          preview={workspace.preview}
          initial={{
            id: null,
            name: "My HTML template",
            html: STARTER_HTML_TEMPLATE.html,
            css: STARTER_HTML_TEMPLATE.css,
          }}
        />
      ) : (
        <TemplateDesigner
          slug={slug}
          mode={workspace.mode}
          demoNote={workspace.note}
          upgrade={workspace.upgrade}
          preview={workspace.preview}
          initial={{
            id: null,
            name: `My ${BUILTIN_TEMPLATE_INFO[from].label.toLowerCase()} template`,
            design: structuredClone(BUILTIN_DESIGNS[from]),
            basedOn: from,
          }}
        />
      )}
    </div>
  );
}
