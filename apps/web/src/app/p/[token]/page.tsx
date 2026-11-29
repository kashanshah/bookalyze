import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadCustomerPortal } from "@/server/invoicing-portal";
import { PortalPage, PortalUnavailable } from "../_components/portal-view";

type Props = {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ currency?: string }>;
};

/** Never indexed, and the link never leaks to sites the page links to. */
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { token } = await params;
  const { currency } = await searchParams;
  const load = await loadCustomerPortal(token, currency ?? null).catch(() => null);
  const company = load?.state === "ok" ? load.view.company.name : load?.companyName;
  return {
    title: company ? { absolute: `Your account · ${company}` } : "Your account",
    robots: {
      index: false,
      follow: false,
      nocache: true,
      googleBot: { index: false, follow: false },
    },
    referrer: "no-referrer",
  };
}

/** A customer's portal: every document a company has sent them, what they owe, and a statement. */
export default async function CustomerPortalPage({ params, searchParams }: Props) {
  const { token } = await params;
  const { currency } = await searchParams;
  const load = await loadCustomerPortal(token, currency ?? null);
  if (!load) notFound();
  if (load.state === "unavailable") {
    return <PortalUnavailable companyName={load.companyName} companyEmail={load.companyEmail} />;
  }
  return (
    <PortalPage
      view={load.view}
      statementHref={(c) => `/p/${token}?currency=${encodeURIComponent(c)}#statement`}
    />
  );
}
