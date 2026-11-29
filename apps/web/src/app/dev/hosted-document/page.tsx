import {
  buildRenderModel,
  builtinDesign,
  formatMoneyText,
  renderDocumentHtml,
  sampleRenderInput,
} from "@bookalyze/core";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { HostedView } from "@/server/invoicing-hosted";
import { HostedDocumentView, type PayReturn } from "../../d/_components/hosted-view";

export const metadata = { title: "Hosted document", robots: { index: false } };

const STATES = [
  "open",
  "overdue",
  "partly_paid",
  "paid",
  "void",
  "quote",
  "accepted",
  "expired",
] as const;
type Sample = (typeof STATES)[number];

/** Development-only preview of the customer's hosted page with sample data (no database). */
export default async function HostedDocumentPreview({
  searchParams,
}: {
  searchParams: Promise<{
    state?: string;
    badge?: string;
    pay?: string;
    return?: string;
    files?: string;
    early?: string;
  }>;
}) {
  if (process.env.NODE_ENV === "production" && process.env.EMAIL_DEV_LOG !== "true") notFound();
  const sp = await searchParams;
  const sample: Sample = (STATES as readonly string[]).includes(sp.state ?? "")
    ? (sp.state as Sample)
    : "open";
  const quote = sample === "quote" || sample === "accepted" || sample === "expired";
  const input = sampleRenderInput({
    kind: quote ? "quote" : "invoice",
    currency: "CAD",
    countryCode: "CA",
  });
  // An open invoice offers an early-payment discount (Invoicing Pro), unless ?early=0.
  const early = sample === "open" && sp.early !== "0";
  if (early) {
    input.document = {
      ...input.document,
      issueDate: "2026-11-25",
      data: { ...(input.document.data ?? {}), earlyDiscount: { percent: "2", days: 10 } },
    };
  }
  const model = buildRenderModel(input);
  const html = renderDocumentHtml(
    model,
    { engine: "design", design: builtinDesign("modern") },
    {
      fontBaseUrl: "/invoice-fonts/",
    },
  );
  // The model's figures are already formatted with the currency ("CAD 4,746.00").
  const total = model.totals.total;
  const money = (v: string) => formatMoneyText(v, "CAD");
  const view: HostedView = {
    token: "sample-token-for-previews-only-0123456789",
    kind: quote ? "quote" : "invoice",
    kindLabel: quote ? "Quote" : "Invoice",
    title: `${model.title} ${model.number}`,
    status: quote ? "sent" : sample === "void" ? "void" : sample === "paid" ? "paid" : "sent",
    state: sample === "quote" ? "open" : sample === "accepted" ? "accepted" : sample,
    amountLabel: quote ? "Total" : sample === "paid" ? "Paid" : "Amount due",
    amount: sample === "partly_paid" ? money("1000") : total,
    total,
    paid: sample === "partly_paid" ? money("500") : null,
    dateLines: [
      { label: "Issued", value: "1 Nov 2026" },
      quote
        ? {
            label: "Valid until",
            value: "1 Dec 2026",
            ...(sample === "expired" ? { tone: "warning" as const } : {}),
          }
        : {
            label: "Due",
            value: sample === "overdue" ? "15 Nov 2026 (14 days late)" : "1 Dec 2026",
            ...(sample === "overdue" ? { tone: "warning" as const } : {}),
          },
      ...(early && model.earlyDiscount
        ? [
            {
              label: "Pay early",
              value: `${model.earlyDiscount.discountedTotal} by ${model.earlyDiscount.deadline}`,
            },
          ]
        : []),
    ],
    daysLate: sample === "overdue" ? 14 : 0,
    company: {
      name: "Maple & Co. Design",
      logoUrl: null,
      accentColor: "#0F766E",
      email: "billing@maple.example",
      phone: "+1 416 555 0134",
      website: "maple.example",
    },
    customerName: "Northwind Traders",
    html,
    paymentInstructions:
      quote || sample === "paid" || sample === "void"
        ? null
        : "Interac e-Transfer to billing@maple.example\nor wire to RBC 00012-003-1234567, reference INV-0042.",
    // Pay now shows on open invoices unless ?pay=0 (no Stripe account connected).
    payNow:
      !quote && sp.pay !== "0" && ["open", "overdue", "partly_paid"].includes(sample)
        ? { url: "#" }
        : null,
    quote: quote
      ? {
          canAnswer: sample === "quote",
          answer:
            sample === "accepted"
              ? { answer: "accepted", name: "Jordan Lee", on: "3 Nov 2026" }
              : null,
        }
      : null,
    badge: sp.badge !== "0",
    pdfUrl: "#",
    ...(early && model.earlyDiscount ? { payAmount: model.earlyDiscount.discountedTotal } : {}),
    // Files the company attached (?files=0 for none).
    files:
      sp.files === "0"
        ? []
        : [
            { id: "f1", name: "Signed contract.pdf", size: "240 KB", url: "#" },
            { id: "f2", name: "Site photo, before.jpg", size: "1.2 MB", url: "#" },
          ],
  };
  const payReturn: PayReturn =
    (["paid", "cancelled", "unavailable", "busy"] as const).find((r) => r === sp.return) ?? null;
  return (
    <div>
      <nav className="flex flex-wrap gap-2 border-b bg-card px-4 py-2 text-xs">
        {STATES.map((s) => (
          <Link
            key={s}
            href={`/dev/hosted-document?state=${s}`}
            className={s === sample ? "font-semibold text-foreground" : "text-muted-foreground"}
          >
            {s}
          </Link>
        ))}
        <span className="text-muted-foreground">·</span>
        {(["paid", "cancelled", "unavailable"] as const).map((r) => (
          <Link
            key={r}
            href={`/dev/hosted-document?state=${sample}&return=${r}`}
            className={r === payReturn ? "font-semibold text-foreground" : "text-muted-foreground"}
          >
            back: {r}
          </Link>
        ))}
        <Link href={`/dev/hosted-document?state=${sample}&pay=0`} className="text-muted-foreground">
          no Stripe
        </Link>
      </nav>
      <HostedDocumentView view={view} preview payReturn={payReturn} />
    </div>
  );
}
