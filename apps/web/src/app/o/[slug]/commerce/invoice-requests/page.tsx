import { permanentRedirect } from "next/navigation";

/** Invoice requests moved to Invoicing → Amazon requests (Invoicing PR 8). Old links land there. */
export default async function InvoiceRequestsMoved({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  permanentRedirect(`/o/${slug}/invoicing/amazon-requests`);
}
