import type { Metadata } from "next";
import { DocumentListPage } from "../_components/document-list";

export const metadata: Metadata = { title: "Invoices" };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  return <DocumentListPage slug={slug} scope="invoices" searchParams={await searchParams} />;
}
