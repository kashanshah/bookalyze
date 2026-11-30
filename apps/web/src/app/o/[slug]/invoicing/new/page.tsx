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
  searchParams: Promise<{ kind?: string; customer?: string }>;
}) {
  const { slug } = await params;
  const { kind, customer } = await searchParams;
  const ctx = await getInvoicingContext(slug);
  const data = await loadEditorData(ctx, kind && isDocumentKind(kind) ? kind : "invoice", null);
  // "New invoice" from a customer's page starts with them chosen.
  if (customer && data.customers.some((c) => c.id === customer)) data.initial.contactId = customer;
  return <DocumentEditor slug={slug} data={data} />;
}
