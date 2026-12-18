import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadHostedDocument } from "@/server/invoicing-hosted";
import { HostedDocumentView, type PayReturn } from "../_components/hosted-view";

/** Never indexed, and the link never leaks to sites the page links to. */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  const view = await loadHostedDocument(token).catch(() => null);
  return {
    title: view ? { absolute: `${view.title} · ${view.company.name}` } : "Document",
    robots: {
      index: false,
      follow: false,
      nocache: true,
      googleBot: { index: false, follow: false },
    },
    referrer: "no-referrer",
  };
}

/** A customer's page for a document they were sent: view, download, pay or answer. */
export default async function HostedDocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ paid?: string; cancelled?: string; pay?: string }>;
}) {
  const { token } = await params;
  const sp = await searchParams;
  const view = await loadHostedDocument(token);
  if (!view) notFound();
  return <HostedDocumentView view={view} payReturn={payReturnOf(sp)} />;
}

function payReturnOf(sp: { paid?: string; cancelled?: string; pay?: string }): PayReturn {
  if (sp.paid === "1") return "paid";
  if (sp.cancelled === "1") return "cancelled";
  if (sp.pay === "unavailable" || sp.pay === "busy" || sp.pay === "open") return sp.pay;
  return null;
}
