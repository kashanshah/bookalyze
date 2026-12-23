import type { CompanyUsageRow } from "@bookalyze/db";

export const PERIODS = [
  { key: "7", label: "7 days", days: 7 },
  { key: "30", label: "30 days", days: 30 },
  { key: "90", label: "90 days", days: 90 },
] as const;

export type Period = (typeof PERIODS)[number];

export function periodOf(key: string | undefined): Period {
  return PERIODS.find((p) => p.key === key) ?? PERIODS[1];
}

export const count = new Intl.NumberFormat("en-CA");

export const when = new Intl.DateTimeFormat("en-CA", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

const regions = new Intl.DisplayNames(["en"], { type: "region" });
export function country(code: string | null): string {
  if (!code) return "No country";
  try {
    return regions.of(code) ?? code;
  } catch {
    return code;
  }
}

/** "3 hours ago", "2 days ago", from `now`. */
export function ago(at: Date | null, now: Date): string {
  if (!at) return "Never";
  const minutes = Math.max(0, Math.round((now.getTime() - at.getTime()) / 60_000));
  if (minutes < 2) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.round(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

type Variant = "success" | "primary" | "warning" | "destructive" | "secondary";

const PLAN: Record<string, { label: string; variant: Variant }> = {
  active: { label: "Paying", variant: "success" },
  trialing: { label: "Trial", variant: "primary" },
  past_due: { label: "Payment failed", variant: "destructive" },
  unpaid: { label: "Payment failed", variant: "destructive" },
  canceled: { label: "Cancelled", variant: "secondary" },
  incomplete: { label: "Card not finished", variant: "warning" },
  incomplete_expired: { label: "Card not finished", variant: "warning" },
};

export function plan(row: Pick<CompanyUsageRow, "planStatus">): {
  label: string;
  variant: Variant;
} {
  if (!row.planStatus) return { label: "Free", variant: "secondary" };
  return PLAN[row.planStatus] ?? { label: row.planStatus, variant: "secondary" };
}

/** How often a company was here in the period, in words, from its active days. */
export function frequency(
  activeDays: number,
  periodDays: number,
): { label: string; variant: Variant } {
  if (activeDays === 0) return { label: "Not used", variant: "secondary" };
  const share = activeDays / periodDays;
  if (share >= 0.5) return { label: "Most days", variant: "success" };
  if (share >= 0.15) return { label: "Weekly", variant: "primary" };
  return { label: "Now and then", variant: "warning" };
}

const humanize = (s: string) => s.replace(/[-_]/g, " ").replace(/^./, (c) => c.toUpperCase());

/** Screen areas by their first path part. */
const AREAS: Record<string, string> = {
  overview: "Overview",
  accounting: "Accounting",
  banking: "Banking",
  invoicing: "Invoicing",
  commerce: "Commerce",
  inventory: "Inventory",
  analytics: "Analytics",
  reviews: "Reviews",
  settings: "Settings",
  company: "Company",
  help: "Help",
  switch: "Switch company",
};

/** "accounting/reports" → "Accounting › Reports". */
export function areaLabel(area: string): string {
  const [top, sub] = area.split("/");
  const first = AREAS[top ?? ""] ?? humanize(top ?? area);
  return sub ? `${first} › ${humanize(sub)}` : first;
}

/** Kinds of change, by the audit action's first part. */
const CHANGES: Record<string, string> = {
  invoicing: "Invoicing",
  transaction: "Transactions",
  journal_entry: "Journal entries",
  connection: "Bank and marketplace connections",
  bank: "Banking",
  bank_sync: "Bank sync",
  banking: "Banking",
  rule: "Rules",
  attachment: "Receipts and files",
  receipt: "Receipts",
  reconciliation: "Reconciliation",
  account: "Chart of accounts",
  accounts: "Chart of accounts",
  contact: "Contacts",
  commerce: "Commerce",
  settlements: "Marketplace settlements",
  orders: "Orders",
  orders_api: "Website orders",
  order_invoice: "Order invoices",
  channel: "Sales channels",
  channel_key: "Sales channel keys",
  purchase_order: "Purchase orders",
  purchase_receipt: "Purchase receipts",
  inventory: "Inventory",
  inventory_lot: "Stock lots",
  inventory_ledger: "Stock movements",
  stock_count: "Stock counts",
  product: "Products",
  cogs: "Cost of goods sold",
  import: "Imports",
  tax: "Tax",
  tax_rate: "Tax rates",
  tax_registration: "Tax registrations",
  billing: "Plan and billing",
  organization: "Company settings",
  entity: "Company details",
  analytics: "Analytics",
  review_settings: "Reviews",
  review_requests: "Review requests",
  support_ticket: "Support",
};

export function changeLabel(kind: string): string {
  return CHANGES[kind] ?? humanize(kind);
}

/** What a company has in Bookalyze, as short phrases, leaving out what it has none of. */
export function holdings(row: CompanyUsageRow): string[] {
  const parts: [number, string, string][] = [
    [row.transactions, "transaction", "transactions"],
    [row.invoices, "invoice", "invoices"],
    [row.otherDocuments, "quote or other document", "quotes and other documents"],
    [row.bankConnections, "bank connection", "bank connections"],
    [row.marketplaces, "marketplace", "marketplaces"],
    [row.products, "product", "products"],
    [row.files, "file", "files"],
  ];
  return parts
    .filter(([n]) => n > 0)
    .map(([n, one, many]) => `${count.format(n)} ${n === 1 ? one : many}`);
}
