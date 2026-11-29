import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GeneratorScreen } from "@/components/generator-page";
import { GENERATOR_PAGES, generatorPage } from "@/content/invoice-templates";

export function generateStaticParams() {
  return GENERATOR_PAGES.map((p) => ({ template: p.slug }));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ template: string }>;
}): Promise<Metadata> {
  const page = generatorPage((await params).template);
  if (!page) return {};
  return {
    title: page.metaTitle,
    description: page.summary,
    alternates: { canonical: `/tools/invoice-generator/${page.slug}` },
  };
}

export default async function GeneratorTemplatePage({
  params,
}: {
  params: Promise<{ template: string }>;
}) {
  const page = generatorPage((await params).template);
  if (!page) notFound();
  return <GeneratorScreen page={page} />;
}
