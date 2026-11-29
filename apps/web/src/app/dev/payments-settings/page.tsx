import Link from "next/link";
import { notFound } from "next/navigation";
import { PaymentsSettings } from "../../o/[slug]/invoicing/_components/payments-settings";
import type { PaymentsView } from "../../o/[slug]/invoicing/_components/payments-view";

export const metadata = { title: "Payments settings", robots: { index: false } };

const account: NonNullable<PaymentsView["account"]> = {
  status: "active",
  name: "Maple & Co. Design",
  email: "billing@maple.example",
  country: "CA",
  currency: "CAD",
  chargesEnabled: true,
  payoutsEnabled: true,
  requirements: [],
  checkedAt: "2026-11-29T10:00:00.000Z",
  connectedOn: "2026-11-20",
  livemode: false,
};

const SAMPLES: Record<string, PaymentsView> = {
  off: {
    available: false,
    webhookReady: false,
    feePercent: "1",
    account: null,
    payouts: [],
    returned: null,
  },
  new: {
    available: true,
    webhookReady: true,
    feePercent: "1",
    account: null,
    payouts: [],
    returned: { result: "declined", message: null },
  },
  active: {
    available: true,
    webhookReady: true,
    feePercent: "0",
    account,
    payouts: [
      { id: "1", arrivalDate: "2026-11-27", amount: "$1,284.60", status: "paid", matched: null },
      {
        id: "2",
        arrivalDate: "2026-11-24",
        amount: "$612.15",
        status: "paid",
        matched: { entryLabel: "JE-0142" },
      },
      { id: "3", arrivalDate: "2026-11-21", amount: "$96.80", status: "failed", matched: null },
    ],
    returned: { result: "connected", message: null },
  },
  restricted: {
    available: true,
    webhookReady: false,
    feePercent: "1",
    account: {
      ...account,
      status: "restricted",
      chargesEnabled: false,
      payoutsEnabled: false,
      requirements: ["A bank account for payouts", "An identity document"],
      livemode: true,
    },
    payouts: [],
    returned: null,
  },
};

/** Development-only preview of Invoicing → Settings → Card payments with sample data. */
export default async function PaymentsSettingsPreview({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; viewer?: string }>;
}) {
  if (process.env.NODE_ENV === "production" && process.env.EMAIL_DEV_LOG !== "true") notFound();
  const sp = await searchParams;
  const state = sp.state && sp.state in SAMPLES ? sp.state : "active";
  return (
    <div className="mx-auto grid max-w-4xl gap-6 px-4 py-10">
      <nav className="flex flex-wrap gap-3 text-sm">
        {Object.keys(SAMPLES).map((s) => (
          <Link
            key={s}
            href={`?state=${s}`}
            className={s === state ? "font-medium text-primary" : "text-muted-foreground"}
          >
            {s}
          </Link>
        ))}
        <Link href={`?state=${state}&viewer=1`} className="text-muted-foreground">
          as a member
        </Link>
      </nav>
      <section className="grid gap-6">
        <div>
          <h2 className="font-semibold text-lg">Card payments</h2>
          <p className="mt-1 max-w-2xl text-muted-foreground text-sm">
            Let customers pay invoices online with Stripe.
          </p>
        </div>
        <PaymentsSettings
          slug="maple"
          canManage={sp.viewer !== "1"}
          view={SAMPLES[state] as PaymentsView}
        />
      </section>
    </div>
  );
}
