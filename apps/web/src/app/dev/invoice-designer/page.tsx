import { BUILTIN_DESIGNS, isBuiltinTemplateName, sampleRenderInput } from "@bookalyze/core";
import { notFound } from "next/navigation";
import { TemplateDesigner } from "@/app/o/[slug]/invoicing/_components/template-designer";

export const metadata = { title: "Template designer" };

/**
 * Development-only: the template designer with a made-up company and no database, to check its
 * layout (phone width, dark mode). `?from=bold` starts from a built-in; `?demo=1` shows what a
 * free company sees. Saving needs a real company and fails here. Synthetic data.
 */
export default async function InvoiceDesignerDevPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; demo?: string }>;
}) {
  if (process.env.NODE_ENV === "production" && process.env.EMAIL_DEV_LOG !== "true") notFound();
  const query = await searchParams;
  const from = query.from && isBuiltinTemplateName(query.from) ? query.from : "modern";
  const sample = sampleRenderInput();
  return (
    <main className="mx-auto grid max-w-7xl gap-6 px-4 py-8 sm:px-6">
      <h1 className="font-semibold text-xl">Template designer</h1>
      <TemplateDesigner
        slug="dev"
        mode={query.demo ? "demo" : "edit"}
        demoNote="This is a demo: try anything, then upgrade to Invoicing Pro to save it and use it on your documents."
        preview={{
          seller: sample.seller,
          brand: sample.brand,
          settings: { ...sample.settings, forceBadge: Boolean(query.demo) },
          assetPrefixes: [],
        }}
        initial={{
          id: null,
          name: "My template",
          design: structuredClone(BUILTIN_DESIGNS[from]),
          basedOn: from,
        }}
      />
    </main>
  );
}
