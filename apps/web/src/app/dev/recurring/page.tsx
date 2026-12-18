import Link from "next/link";
import { notFound } from "next/navigation";
import {
  RecurringList,
  type RecurringListRow,
} from "../../o/[slug]/invoicing/_components/recurring-list";

export const metadata = { title: "Recurring invoices", robots: { index: false } };

const base: RecurringListRow = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Monthly retainer",
  contactId: "00000000-0000-4000-8000-0000000000c1",
  contactName: "Northwind Traders",
  frequency: "month",
  every: 1,
  startsOn: "2026-11-01",
  nextOn: "2026-12-01",
  endsOn: null,
  remaining: null,
  autoSend: true,
  status: "active",
  preview: ["2026-12-01", "2027-01-01", "2027-02-01"],
  runs: 1,
  currency: "CAD",
  lineCount: 2,
  lastInvoice: {
    id: "00000000-0000-4000-8000-0000000000d1",
    numberText: "INV-0042",
    total: "450.00",
    currency: "CAD",
  },
  collection: "invoice",
  cancelPolicy: "anytime",
  subscriptionStatus: null,
  cardLabel: null,
  cancelledAt: null,
  cancelledBy: null,
};

const ROWS: RecurringListRow[] = [
  base,
  {
    ...base,
    id: "00000000-0000-4000-8000-000000000002",
    name: "Website care plan",
    contactName: "Atlas Interiors",
    collection: "subscription",
    subscriptionStatus: "active",
    cardLabel: "Visa ending 4242",
  },
  {
    ...base,
    id: "00000000-0000-4000-8000-000000000003",
    name: "Bookkeeping, 12 months",
    contactName: "Cedar & Pine",
    collection: "subscription",
    cancelPolicy: "end_of_term",
    subscriptionStatus: "pending",
    remaining: 11,
  },
  {
    ...base,
    id: "00000000-0000-4000-8000-000000000004",
    name: "Gym membership",
    contactName: "Jordan Lee",
    collection: "subscription",
    subscriptionStatus: "cancelled",
    status: "ended",
    nextOn: null,
    preview: [],
    cancelledAt: "2026-11-20",
    cancelledBy: "customer",
  },
];

/**
 * Development-only preview of Invoicing → Recurring with sample schedules (no database):
 * `?new=1` opens a new schedule, `?new=subscription` one that starts as a subscription,
 * `?stripe=0` without card payments.
 */
export default async function RecurringPreview({
  searchParams,
}: {
  searchParams: Promise<{ new?: string; stripe?: string }>;
}) {
  if (process.env.NODE_ENV === "production" && process.env.EMAIL_DEV_LOG !== "true") notFound();
  const sp = await searchParams;
  return (
    <div className="mx-auto grid max-w-4xl gap-4 p-4 sm:p-8">
      <nav className="flex flex-wrap gap-3 text-xs">
        <Link href="/dev/recurring">List</Link>
        <Link href="/dev/recurring?new=1">New</Link>
        <Link href="/dev/recurring?new=subscription">New subscription</Link>
        <Link href="/dev/recurring?new=subscription&stripe=0">Without Stripe</Link>
      </nav>
      <RecurringList
        slug="maple"
        locale="en-CA"
        today="2026-11-30"
        startFrom={sp.new ? "00000000-0000-4000-8000-0000000000d1" : null}
        startAsSubscription={sp.new === "subscription"}
        cardPayments={sp.stripe !== "0"}
        companyName="Maple & Co. Design"
        rows={ROWS}
        customers={[
          { id: base.contactId, name: "Northwind Traders", email: "ap@northwind.example" },
        ]}
        invoices={[
          {
            id: "00000000-0000-4000-8000-0000000000d1",
            label: "INV-0042",
            contactId: base.contactId,
            contactName: "Northwind Traders",
            total: "450.00",
            currency: "CAD",
            issueDate: "2026-11-28",
            canStart: true,
          },
        ]}
        presets={[]}
      />
    </div>
  );
}
