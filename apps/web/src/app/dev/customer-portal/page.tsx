import { notFound } from "next/navigation";
import type { PortalDocument, PortalView } from "@/server/invoicing-portal";
import { PortalPage, PortalUnavailable } from "../../p/_components/portal-view";

export const metadata = { title: "Customer portal", robots: { index: false } };

const doc = (
  over: Partial<PortalDocument> & Pick<PortalDocument, "id" | "number">,
): PortalDocument => ({
  kind: "invoice",
  kindLabel: "Invoice",
  issued: "1 Nov 2026",
  dateNote: null,
  total: "AED 2,200.00",
  balance: null,
  status: { label: "Paid", tone: "success" },
  href: "/dev/hosted-document",
  pdfHref: null,
  ...over,
});

/** Synthetic data: a customer with invoices in two currencies, an open quote, and a statement. */
function sampleView(paidUp: boolean, badge: boolean): PortalView {
  const documents: PortalDocument[] = paidUp
    ? [doc({ id: "d1", number: "INV-0139", issued: "2 Oct 2026" })]
    : [
        doc({
          id: "q1",
          kind: "quote",
          kindLabel: "Quote",
          number: "QUO-0031",
          issued: "25 Nov 2026",
          dateNote: "Valid until 25 Dec 2026",
          total: "AED 12,400.00",
          status: { label: "Awaiting your answer", tone: "primary" },
        }),
        doc({
          id: "d3",
          number: "INV-0143",
          issued: "20 Nov 2026",
          dateNote: "Due 20 Dec 2026",
          total: "AED 5,580.00",
          balance: "AED 5,580.00",
          status: { label: "To pay", tone: "primary" },
        }),
        doc({
          id: "d2",
          number: "INV-0131",
          issued: "15 Oct 2026",
          dateNote: "Due 14 Nov 2026",
          total: "AED 3,150.00",
          balance: "AED 1,150.00",
          status: { label: "Overdue", tone: "destructive" },
        }),
        doc({
          id: "d4",
          number: "INV-0127",
          issued: "3 Oct 2026",
          dateNote: "Due 2 Dec 2026",
          total: "USD 1,800.00",
          balance: "USD 1,800.00",
          status: { label: "To pay", tone: "primary" },
        }),
        doc({ id: "d1", number: "INV-0119", issued: "2 Sept 2026", total: "AED 5,100.00" }),
        doc({
          id: "d0",
          number: "INV-0102",
          issued: "4 Aug 2026",
          total: "AED 900.00",
          status: { label: "Cancelled", tone: "outline" },
        }),
      ];
  return {
    token: "devPortalToken_000000000000000000000000",
    company: {
      name: "Juniper Studio",
      logoUrl: null,
      accentColor: "#2f6f5e",
      email: "accounts@juniper.example",
      phone: "+971 4 555 0100",
      website: "juniper.example",
    },
    customerName: "Atlas Interiors",
    balances: paidUp
      ? []
      : [
          { currency: "AED", owed: "AED 6,730.00", overdue: "AED 1,150.00", openCount: 2 },
          { currency: "USD", owed: "USD 1,800.00", overdue: null, openCount: 1 },
        ],
    quotes: documents.filter((d) => d.kind === "quote"),
    documents,
    statement: {
      currency: "AED",
      currencies: paidUp ? ["AED"] : ["AED", "USD"],
      period: "30 Nov 2025 to 29 Nov 2026",
      opening: "AED 0.00",
      billed: paidUp ? "AED 2,200.00" : "AED 13,830.00",
      paid: paidUp ? "AED 2,200.00" : "AED 7,100.00",
      closing: paidUp ? "AED 0.00" : "AED 6,730.00",
      lines: paidUp
        ? [
            {
              date: "2 Oct 2026",
              description: "Invoice INV-0139",
              charge: "AED 2,200.00",
              credit: "",
              balance: "AED 2,200.00",
            },
            {
              date: "18 Oct 2026",
              description: "Payment for INV-0139",
              charge: "",
              credit: "AED 2,200.00",
              balance: "AED 0.00",
            },
          ]
        : [
            {
              date: "2 Sept 2026",
              description: "Invoice INV-0119",
              charge: "AED 5,100.00",
              credit: "",
              balance: "AED 5,100.00",
            },
            {
              date: "20 Sept 2026",
              description: "Payment for INV-0119",
              charge: "",
              credit: "AED 5,100.00",
              balance: "AED 0.00",
            },
            {
              date: "15 Oct 2026",
              description: "Invoice INV-0131",
              charge: "AED 3,150.00",
              credit: "",
              balance: "AED 3,150.00",
            },
            {
              date: "8 Nov 2026",
              description: "Payment for INV-0131",
              charge: "",
              credit: "AED 2,000.00",
              balance: "AED 1,150.00",
            },
            {
              date: "20 Nov 2026",
              description: "Invoice INV-0143",
              charge: "AED 5,580.00",
              credit: "",
              balance: "AED 6,730.00",
            },
          ],
    },
    badge,
  };
}

/** Development-only preview of the customer portal with sample data (no database). */
export default async function CustomerPortalPreview({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; badge?: string }>;
}) {
  if (process.env.NODE_ENV === "production" && process.env.EMAIL_DEV_LOG !== "true") notFound();
  const sp = await searchParams;
  if (sp.state === "unavailable") {
    return (
      <PortalUnavailable companyName="Juniper Studio" companyEmail="accounts@juniper.example" />
    );
  }
  return (
    <PortalPage
      view={sampleView(sp.state === "paid", sp.badge !== "0")}
      statementHref={(c) => `/dev/customer-portal?currency=${c}`}
    />
  );
}
