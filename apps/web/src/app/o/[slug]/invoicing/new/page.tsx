import { isDocumentKind } from "@bookalyze/core";
import type { Metadata } from "next";
import { getInvoicingContext } from "@/server/invoicing";
import { DocumentEditor } from "../_components/editor";
import { loadEditorData } from "../_components/editor-data";

export const metadata: Metadata = { title: "New document" };

export default async function NewDocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ kind?: string }>;
}) {
  const { slug } = await params;
  const { kind } = await searchParams;
  const ctx = await getInvoicingContext(slug);
  const data = await loadEditorData(ctx, kind && isDocumentKind(kind) ? kind : "invoice", null);
  return <DocumentEditor slug={slug} data={data} />;
}
