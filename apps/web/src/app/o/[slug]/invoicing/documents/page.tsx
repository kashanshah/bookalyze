import type { Metadata } from "next";
import { DocumentListPage } from "../_components/document-list";

export const metadata: Metadata = { title: "Other documents" };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  return <DocumentListPage slug={slug} scope="documents" searchParams={await searchParams} />;
}
