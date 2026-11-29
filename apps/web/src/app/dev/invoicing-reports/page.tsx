import {
  type AgingDocumentInput,
  arAging,
  computeTotals,
  invoiceTaxSummary,
  type SalesDocumentInput,
  type SalesLineInput,
  salesByCustomer,
  salesByItem,
} from "@bookalyze/core";
import Link from "next/link";
import { notFound } from "next/navigation";
import { datePresets, rangePresets } from "@/app/o/[slug]/accounting/reports/periods";
import { AgingBar } from "@/app/o/[slug]/invoicing/reports/_components/report-parts";
import {
  ArAgingView,
  SalesByCustomerView,
  SalesByItemView,
  TaxSummaryView,
} from "@/app/o/[slug]/invoicing/reports/_components/report-views";

export const metadata = { title: "Invoicing reports" };

const REPORTS = ["ar-aging", "sales-by-customer", "sales-by-item", "tax-summary", "customer"];
const TODAY = "2026-11-29";
const CFG = { endMonth: 12, endDay: 31, firstFiscalYearStart: null };
const CUSTOMERS = [
  ["c1", "Northwind Studio"],
  ["c2", "Maple & Pine Interiors"],
  ["c3", "Harbour Logistics Ltd."],
  ["c4", "Bluebird Café"],
  ["c5", "Lakeside Dental Clinic, a very long customer name to check wrapping"],
] as const;

function aging(empty: boolean): AgingDocumentInput[] {
  if (empty) return [];
  const rows: [number, string, string | null, string, string, string, string?][] = [
    // customer, issue, due, total, settled, currency, kind
    [0, "2026-11-10", "2026-12-10", "2400.0000", "0", "CAD"],
    [0, "2026-09-01", "2026-10-01", "1130.0000", "500.0000", "CAD"],
    [1, "2026-07-15", "2026-08-14", "860.0000", "0", "CAD"],
    [1, "2026-10-20", "2026-11-19", "1500.0000", "0", "USD"],
    [2, "2026-11-01", "2026-11-15", "3200.0000", "1200.0000", "CAD"],
    [3, "2026-06-01", "2026-07-01", "245.5000", "0", "CAD"],
    [3, "2026-11-20", null, "120.0000", "40.0000", "CAD", "credit_note"],
    [4, "2026-10-01", "2026-10-31", "980.0000", "0", "EUR"],
  ];
  return rows.map(([c, issue, due, total, settled, currency, kind], i) => ({
    id: `00000000-0000-4000-8000-0000000000${String(i + 10)}`,
    kind: (kind ?? "invoice") as AgingDocumentInput["kind"],
    numberText: kind === "credit_note" ? `CN-00${i}` : `INV-01${String(i + 10)}`,
    contactId: CUSTOMERS[c]?.[0] ?? null,
    contactName: CUSTOMERS[c]?.[1] ?? null,
    currency,
    fxRate: currency === "USD" ? "1.3950000000" : currency === "EUR" ? "1.4720000000" : "1",
    issueDate: issue,
    dueDate: due,
    total,
    settled,
  }));
}

function sales(empty: boolean): { docs: SalesDocumentInput[]; lines: SalesLineInput[] } {
  if (empty) return { docs: [], lines: [] };
  const docs: SalesDocumentInput[] = [];
  const lines: SalesLineInput[] = [];
  const items = [
    ["i1", "Monthly bookkeeping", "450"],
    ["i2", "Year-end accounts", "1800"],
    ["i3", "Payroll run", "95"],
    [null, "Consulting, on site", "160"],
  ] as const;
  for (let i = 0; i < 14; i++) {
    const [cid, name] = CUSTOMERS[i % CUSTOMERS.length] ?? CUSTOMERS[0];
    const item = items[i % items.length] ?? items[0];
    const qty = String((i % 3) + 1);
    const net = BigInt(item[2]) * BigInt(qty);
    const credit = i === 9;
    const tax = (net * 13n) / 100n;
    const id = `d${i}`;
    docs.push({
      id,
      kind: credit ? "credit_note" : i === 4 ? "sales_receipt" : "invoice",
      contactId: cid,
      contactName: name,
      currency: i === 6 ? "USD" : "CAD",
      fxRate: i === 6 ? "1.3950000000" : "1",
      total: `${net + tax + (i === 2 ? 25n : 0n)}.0000`,
      taxTotal: `${tax}.0000`,
    });
    lines.push({
      documentId: id,
      type: "service",
      itemId: item[0],
      itemName: item[0] ? item[1] : null,
      description: item[1],
      quantity: qty,
      net: `${net}.0000`,
    });
  }
  return { docs, lines };
}

/**
 * Development-only: the Invoicing reports with made-up data and no database, to check layout at
 * phone width and in dark mode. `?report=ar-aging|sales-by-customer|sales-by-item|tax-summary|
 * customer`, `?empty=1` for the empty states, `?marketplace=1` to show the toggle on.
 */
export default async function InvoicingReportsDevPage({
  searchParams,
}: {
  searchParams: Promise<{ report?: string; empty?: string; marketplace?: string }>;
}) {
  if (process.env.NODE_ENV === "production" && process.env.EMAIL_DEV_LOG !== "true") notFound();
  const q = await searchParams;
  const report = REPORTS.includes(q.report ?? "") ? (q.report as string) : "ar-aging";
  const empty = q.empty === "1";
  const common = {
    slug: "dev-company",
    company: "Northwind Ltd",
    locale: "en-CA",
    currency: "CAD",
    includeMarketplace: q.marketplace === "1",
    hasMarketplace: true,
    csvHref: "#",
  };
  const range = { from: "2026-01-01", to: "2026-12-31", presets: rangePresets(TODAY, CFG) };
  const { docs, lines } = sales(empty);
  const hst = { id: "hst", name: "HST", rate: "13" };
  const gst = { id: "gst", name: "GST", rate: "5" };
  const taxDocs = docs.map((d, i) => {
    const totals = computeTotals({
      currency: d.currency,
      taxMode: "exclusive",
      lines: [
        {
          type: "service",
          quantity: "1",
          unitPrice: lines[i]?.net ?? "0",
          taxes: [i % 4 === 3 ? gst : hst],
        },
      ],
    });
    return { ...d, taxTotal: totals.taxTotal, taxes: totals.taxes };
  });

  return (
    <div className="mx-auto grid max-w-6xl gap-6 p-4 sm:p-8">
      <nav className="flex flex-wrap gap-3 text-sm">
        {REPORTS.map((r) => (
          <Link
            key={r}
            href={`?report=${r}`}
            className={r === report ? "font-semibold text-primary" : "text-muted-foreground"}
          >
            {r}
          </Link>
        ))}
        <Link href={`?report=${report}&empty=1`} className="text-muted-foreground">
          empty
        </Link>
      </nav>
      {report === "ar-aging" ? (
        <ArAgingView
          {...common}
          date={TODAY}
          presets={datePresets(TODAY, CFG)}
          aging={arAging(aging(empty), { asOf: TODAY, baseCurrency: "CAD" })}
        />
      ) : report === "sales-by-customer" ? (
        <SalesByCustomerView {...common} {...range} report={salesByCustomer(docs, "CAD")} />
      ) : report === "sales-by-item" ? (
        <SalesByItemView {...common} {...range} report={salesByItem(docs, lines, "CAD")} />
      ) : report === "tax-summary" ? (
        <TaxSummaryView
          {...common}
          {...range}
          hasAccounting
          report={invoiceTaxSummary(taxDocs, "CAD")}
        />
      ) : (
        <section className="grid gap-3">
          <h2 className="font-semibold text-base">How late (customer page strip)</h2>
          <AgingBar
            amounts={arAging(aging(empty), { asOf: TODAY, baseCurrency: "CAD" }).totals}
            currency="CAD"
            locale="en-CA"
            compact
          />
        </section>
      )}
    </div>
  );
}
