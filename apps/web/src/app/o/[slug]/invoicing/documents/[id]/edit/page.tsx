import type { InvoiceDocumentKind } from "@bookalyze/core";
import { getDocument } from "@bookalyze/db";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { inOrg } from "@/server/accounting";
import { getInvoicingContext } from "@/server/invoicing";
import { DocumentEditor } from "../../../_components/editor";
import { loadEditorData } from "../../../_components/editor-data";

export const metadata: Metadata = { title: "Edit draft" };

/** Only drafts are edited; an issued document opens its own page instead. */
export default async function EditDocumentPage({
  params,
}: {
  params: Promise<{ slug: string; id: string }>;
}) {
  const { slug, id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const ctx = await getInvoicingContext(slug);
  const doc = await inOrg(ctx, (tx) => getDocument(tx, id));
  if (!doc) notFound();
  if (doc.status !== "draft") redirect(`/o/${slug}/invoicing/documents/${id}`);
  const data = await loadEditorData(ctx, doc.kind as InvoiceDocumentKind, doc);
  return <DocumentEditor slug={slug} data={data} />;
}
