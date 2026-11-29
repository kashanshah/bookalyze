import { STARTER_HTML_TEMPLATE, sampleRenderInput } from "@bookalyze/core";
import { notFound } from "next/navigation";
import { HtmlTemplateEditor } from "@/app/o/[slug]/invoicing/_components/html-template-editor";

export const metadata = { title: "HTML template editor" };

/**
 * Development-only: the HTML template editor with a made-up company and no database, to check
 * its layout (phone width, dark mode) and the sanitizer's warnings. `?empty=1` starts blank;
 * `?demo=1` shows what a free company sees. Saving and uploads fail here. Synthetic data.
 */
export default async function InvoiceHtmlTemplateDevPage({
  searchParams,
}: {
  searchParams: Promise<{ empty?: string; demo?: string }>;
}) {
  if (process.env.NODE_ENV === "production" && process.env.EMAIL_DEV_LOG !== "true") notFound();
  const query = await searchParams;
  const sample = sampleRenderInput();
  return (
    <main className="mx-auto grid max-w-7xl gap-6 px-4 py-8 sm:px-6">
      <h1 className="font-semibold text-xl">HTML template editor</h1>
      <HtmlTemplateEditor
        slug="dev"
        mode={query.demo ? "demo" : "edit"}
        demoNote="This is a demo: try anything, then upgrade to Invoicing Pro to save it and use it on your documents."
        preview={{
          seller: sample.seller,
          brand: sample.brand,
          settings: sample.settings,
          assetPrefixes: ["http://localhost:3000/invoice-assets/"],
        }}
        initial={{
          id: null,
          name: "My HTML template",
          html: query.empty ? "" : STARTER_HTML_TEMPLATE.html,
          css: query.empty ? "" : STARTER_HTML_TEMPLATE.css,
        }}
      />
    </main>
  );
}
