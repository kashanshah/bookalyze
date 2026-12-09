import type { DocumentDepositCandidate } from "@bookalyze/db";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DocumentFiles } from "../../o/[slug]/invoicing/_components/document-files";
import { DocumentMoney } from "../../o/[slug]/invoicing/_components/document-money";
import { EarlyDiscountSettings } from "../../o/[slug]/invoicing/_components/early-discount-settings";
import { ListExportMenu } from "../../o/[slug]/invoicing/_components/list-export-menu";
import { PaymentList } from "../../o/[slug]/invoicing/_components/payment-list";
import { BankingPreview } from "./banking-preview";
import { EarlyDiscountPreviewClient } from "./early-discount-preview";

export const metadata = { title: "Invoice money", robots: { index: false } };

const VIEWS = ["document", "deposit", "fees", "refund", "credit", "banking", "settings"] as const;
type View = (typeof VIEWS)[number];

const deposits: DocumentDepositCandidate[] = [
  {
    entryId: "00000000-0000-4000-8000-0000000000d1",
    entryNumber: 412,
    date: "2026-11-27",
    accountName: "RBC Chequing",
    description: "E-TRANSFER ATLAS STUDIO INV-0042",
    amount: "4651.08",
    currency: "CAD",
    baseAmount: "4651.08",
    fit: { kind: "exact" } as DocumentDepositCandidate["fit"],
    categories: ["Uncategorized income"],
    categoryAccountIds: [],
    uncategorized: true,
    discount: "94.92",
  },
  {
    entryId: "00000000-0000-4000-8000-0000000000d2",
    entryNumber: 398,
    date: "2026-11-20",
    accountName: "RBC Chequing",
    description: "Mobile deposit",
    amount: "1500.00",
    currency: "CAD",
    baseAmount: "1500.00",
    fit: { kind: "exact" } as DocumentDepositCandidate["fit"],
    categories: ["Uncategorized income"],
    categoryAccountIds: [],
    uncategorized: true,
    discount: "0",
  },
];

const accounts = [
  {
    id: "00000000-0000-4000-8000-0000000000a1",
    name: "RBC Chequing",
    code: "1010",
    currency: "CAD",
  },
  { id: "00000000-0000-4000-8000-0000000000a2", name: "Petty cash", code: "1050", currency: null },
];

const expenseAccounts = [
  { id: "00000000-0000-4000-8000-0000000000e1", name: "Advertising", code: "6010", currency: null },
  {
    id: "00000000-0000-4000-8000-0000000000e2",
    name: "Bank service charges",
    code: "6050",
    currency: null,
  },
];

/** Development-only preview of the money screens beside an invoice (no database). */
export default async function InvoiceMoneyPreview({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; pro?: string }>;
}) {
  if (process.env.NODE_ENV === "production" && process.env.EMAIL_DEV_LOG !== "true") notFound();
  const sp = await searchParams;
  const view: View = (VIEWS as readonly string[]).includes(sp.view ?? "")
    ? (sp.view as View)
    : "document";
  const pro = sp.pro !== "0";
  const common = {
    slug: "preview",
    documentId: "00000000-0000-4000-8000-000000000001",
    numberText: view === "credit" ? "CN-0003" : "INV-0042",
    currency: "CAD",
    locale: "en-CA",
    today: "2026-11-29",
    moneyAccounts: accounts,
  };

  return (
    <div>
      <nav className="flex flex-wrap gap-3 border-b bg-card px-4 py-2 text-xs">
        {VIEWS.map((v) => (
          <Link
            key={v}
            href={`/dev/invoice-money?view=${v}${pro ? "" : "&pro=0"}`}
            className={v === view ? "font-semibold text-foreground" : "text-muted-foreground"}
          >
            {v}
          </Link>
        ))}
        <Link
          href={`/dev/invoice-money?view=${view}${pro ? "&pro=0" : ""}`}
          className="ms-auto text-muted-foreground"
        >
          {pro ? "free plan" : "Invoicing Pro"}
        </Link>
      </nav>
      <main className="mx-auto grid max-w-5xl gap-10 px-4 py-8 sm:px-6">
        {view === "settings" ? (
          <div className="grid gap-8">
            <EarlyDiscountSettings slug="preview" canManage initial={{ percent: "2", days: 10 }} />
            <div className="grid max-w-2xl gap-3 rounded-2xl border bg-card p-5">
              <h2 className="font-medium text-sm">In the editor</h2>
              <EarlyDiscountPreviewClient pro={pro} />
            </div>
            <div className="flex justify-end">
              <ListExportMenu
                slug="preview"
                scope="invoices"
                query={{ status: "unpaid" }}
                total={128}
              />
            </div>
          </div>
        ) : view === "banking" ? (
          <BankingPreview />
        ) : (
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="grid min-h-64 place-items-center rounded-2xl border border-dashed text-muted-foreground text-sm">
              The document as it prints
            </div>
            <aside className="grid content-start gap-8">
              <section className="grid gap-3">
                <h2 className="font-semibold text-sm">Payments</h2>
                <PaymentList
                  slug="preview"
                  documentId={common.documentId}
                  currency="CAD"
                  locale="en-CA"
                  canRemove
                  payments={[
                    {
                      id: "p1",
                      amount: "4651.08",
                      paidOn: "2026-11-27",
                      paidOnLabel: "Nov 27, 2026",
                      method: "bank_transfer",
                      reference: null,
                      fromCredit: false,
                      fromDeposit: true,
                    },
                    {
                      id: "p2",
                      amount: "94.92",
                      paidOn: "2026-11-27",
                      paidOnLabel: "Nov 27, 2026",
                      method: "discount",
                      reference: null,
                      fromCredit: false,
                    },
                    {
                      id: "p3",
                      amount: "-250.00",
                      paidOn: "2026-11-28",
                      paidOnLabel: "Nov 28, 2026",
                      method: "bank_transfer",
                      reference: "Overpaid",
                      fromCredit: false,
                      isRefund: true,
                    },
                  ]}
                />
              </section>
              <DocumentMoney
                {...common}
                canMatchDeposit={view !== "credit"}
                canRefund
                isCreditNote={view === "credit"}
                bankFees={{
                  // What's owed before the deposit: 1,500.00 arrived of it, short by 6.11.
                  balance: view === "deposit" ? "1506.11" : "6.11",
                  canSettle: view !== "credit",
                  expenseAccounts,
                  defaultAccountId: expenseAccounts[1]?.id ?? "",
                  lastPaidOn: "2026-11-27",
                }}
                preview={{
                  deposits,
                  refund:
                    view === "credit"
                      ? { kind: "credit", left: "320.0000" }
                      : {
                          kind: "payments",
                          payments: [
                            {
                              id: "p1",
                              amount: "4651.0800",
                              paidOn: "2026-11-27",
                              method: "bank_transfer",
                              reference: null,
                              refundable: "4401.0800",
                            },
                          ],
                        },
                  ...(view === "deposit" ? { open: "deposit" as const } : {}),
                  ...(view === "fees" ? { open: "fees" as const } : {}),
                  ...(view === "refund" || view === "credit" ? { open: "refund" as const } : {}),
                }}
              />
              <DocumentFiles
                slug="preview"
                documentId={common.documentId}
                canAdd
                files={[
                  {
                    id: "00000000-0000-4000-8000-0000000000f1",
                    name: "Signed contract.pdf",
                    contentType: "application/pdf",
                    sizeBytes: 245_760,
                    onHostedPage: true,
                    createdAt: "2026-11-25T10:00:00.000Z",
                    url: "#",
                  },
                  {
                    id: "00000000-0000-4000-8000-0000000000f2",
                    name: "Site photo, before the work started.jpg",
                    contentType: "image/jpeg",
                    sizeBytes: 1_258_291,
                    onHostedPage: false,
                    createdAt: "2026-11-25T10:01:00.000Z",
                    url: "#",
                  },
                ]}
              />
              <DocumentFiles slug="preview" documentId={common.documentId} canAdd files={[]} />
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
