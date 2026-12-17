import {
  type ConnectAccountSnapshot,
  type ConnectStatus,
  formatMoney,
  requirementLabel,
} from "@bookalyze/core";

export type PaymentsView = {
  /** Stripe Connect is set up on this server. */
  available: boolean;
  /** Payments come back to Bookalyze (the Connect webhook is set up). */
  webhookReady: boolean;
  /** Bookalyze's share of each card payment ("1" or "0"). */
  feePercent: string;
  account: {
    status: "pending" | "active" | "restricted";
    name: string | null;
    email: string | null;
    country: string | null;
    currency: string | null;
    chargesEnabled: boolean;
    payoutsEnabled: boolean;
    /** Plain words for what Stripe still needs. */
    requirements: string[];
    checkedAt: string | null;
    connectedOn: string | null;
    livemode: boolean;
  } | null;
  payouts: {
    id: string;
    arrivalDate: string;
    amount: string;
    status: "paid" | "failed" | "canceled";
    matched: { entryLabel: string } | null;
  }[];
  /** Back from Stripe's consent page. */
  returned: { result: "connected" | "declined" | "failed"; message: string | null } | null;
};

/** The settings page's data (server) in the shape this screen shows. Pure, no secrets. */
export function paymentsView(
  panel: {
    available: boolean;
    webhookReady: boolean;
    feePercent: string;
    /** From the platform's Stripe key: Stripe's Account object has no livemode. */
    livemode: boolean;
    account: {
      status: ConnectStatus;
      snapshot: ConnectAccountSnapshot | null;
      connectedOn: string | null;
    } | null;
    payouts: {
      id: string;
      arrivalDate: string;
      amount: string;
      currency: string;
      status: string;
      matched: { entryLabel: string } | null;
    }[];
  },
  stripe?: string,
  message?: string,
): PaymentsView {
  const s = panel.account?.snapshot ?? null;
  const result =
    stripe === "connected" || stripe === "declined" || stripe === "failed" ? stripe : null;
  return {
    available: panel.available,
    webhookReady: panel.webhookReady,
    feePercent: panel.feePercent,
    account: panel.account
      ? {
          status: panel.account.status,
          name: s?.name ?? null,
          email: s?.email ?? null,
          country: s?.country ?? null,
          currency: s?.defaultCurrency ?? null,
          chargesEnabled: s?.chargesEnabled ?? false,
          payoutsEnabled: s?.payoutsEnabled ?? false,
          requirements: [...new Set((s?.requirementsDue ?? []).map(requirementLabel))],
          checkedAt: s?.checkedAt ?? null,
          connectedOn: panel.account.connectedOn,
          livemode: panel.livemode,
        }
      : null,
    payouts: panel.payouts.map((p) => ({
      id: p.id,
      arrivalDate: p.arrivalDate,
      amount: formatMoney(p.amount, p.currency),
      status: p.status === "failed" || p.status === "canceled" ? p.status : "paid",
      matched: p.matched ? { entryLabel: p.matched.entryLabel } : null,
    })),
    returned: result ? { result, message: message?.slice(0, 200) || null } : null,
  };
}
