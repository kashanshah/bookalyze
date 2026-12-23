import type { DocumentStatus, InvoiceDocumentKind } from "@bookalyze/core";
import type { DocumentListFilter } from "@bookalyze/db";

/**
 * The three document lists (Invoices, Quotes, Other documents): their kinds, tabs and filters,
 * shared by the list pages and their exports (CSV, PDFs) so an export holds what the list shows.
 * Archived documents (void ones put away) show only on the Archived tab.
 */

export type ListScope = "invoices" | "quotes" | "documents";

type Tab = {
  key: string;
  label: string;
  filter: (today: string) => DocumentListFilter;
  /** Which count from `documentStatusCounts` to show beside it. */
  count?: (counts: Record<string, number>) => number;
};

export const OPEN: DocumentStatus[] = ["issued", "sent", "viewed", "partly_paid"];
const sum = (counts: Record<string, number>, keys: string[]) =>
  keys.reduce((n, k) => n + (counts[k] ?? 0), 0);

export const SCOPES: Record<
  ListScope,
  {
    title: string;
    description: string;
    kinds: InvoiceDocumentKind[];
    primary: InvoiceDocumentKind;
    noun: readonly [string, string];
    tabs: Tab[];
    empty: { title: string; body: string };
  }
> = {
  invoices: {
    title: "Invoices",
    description:
      "Everything you've billed. Unpaid invoices count toward what customers owe you; record a payment when the money arrives.",
    kinds: ["invoice", "deposit_invoice", "commercial_invoice"],
    primary: "invoice",
    noun: ["invoice", "invoices"],
    tabs: [
      { key: "all", label: "All", filter: () => ({}) },
      {
        key: "unpaid",
        label: "Unpaid",
        filter: () => ({ statuses: OPEN }),
        count: (c) => sum(c, OPEN),
      },
      {
        key: "overdue",
        label: "Overdue",
        filter: (today) => ({ overdueOn: today }),
        count: (c) => c.overdue ?? 0,
      },
      {
        key: "draft",
        label: "Drafts",
        filter: () => ({ statuses: ["draft"] }),
        count: (c) => c.draft ?? 0,
      },
      { key: "paid", label: "Paid", filter: () => ({ statuses: ["paid"] }) },
      { key: "void", label: "Void", filter: () => ({ statuses: ["void"] }) },
      {
        key: "archived",
        label: "Archived",
        filter: () => ({ archived: true }),
        count: (c) => c.archived ?? 0,
      },
    ],
    empty: {
      title: "No invoices yet",
      body: "Create your first invoice: pick a customer, add what you sold, and issue it. It goes into your books as money owed to you.",
    },
  },
  quotes: {
    title: "Quotes",
    description:
      "Price offers to customers. Nothing goes into your books until a quote becomes an invoice, which takes one click.",
    kinds: ["quote"],
    primary: "quote",
    noun: ["quote", "quotes"],
    tabs: [
      { key: "all", label: "All", filter: () => ({}) },
      {
        key: "open",
        label: "Waiting",
        filter: (today) => ({ statuses: ["issued", "sent", "viewed"], notExpiredOn: today }),
      },
      {
        key: "expired",
        label: "Expired",
        filter: (today) => ({ expiredOn: today }),
        count: (c) => c.expired ?? 0,
      },
      {
        key: "draft",
        label: "Drafts",
        filter: () => ({ statuses: ["draft"] }),
        count: (c) => c.draft ?? 0,
      },
      {
        key: "accepted",
        label: "Accepted",
        filter: () => ({ statuses: ["accepted", "converted"] }),
      },
      { key: "declined", label: "Declined", filter: () => ({ statuses: ["declined"] }) },
      {
        key: "archived",
        label: "Archived",
        filter: () => ({ archived: true }),
        count: (c) => c.archived ?? 0,
      },
    ],
    empty: {
      title: "No quotes yet",
      body: "Send a quote when a customer wants a price first. When they say yes, turn it into an invoice without typing it again.",
    },
  },
  documents: {
    title: "Other documents",
    description:
      "Credit notes, sales receipts, proformas, delivery notes and the rest. Credit notes and receipts go into your books; the others are paperwork only.",
    kinds: ["credit_note", "sales_receipt", "debit_note", "proforma", "delivery_note"],
    primary: "sales_receipt",
    noun: ["document", "documents"],
    tabs: [
      { key: "all", label: "All", filter: () => ({}) },
      {
        key: "draft",
        label: "Drafts",
        filter: () => ({ statuses: ["draft"] }),
        count: (c) => c.draft ?? 0,
      },
      {
        key: "issued",
        label: "Issued",
        filter: () => ({
          statuses: ["issued", "sent", "viewed", "partly_paid", "paid", "accepted", "converted"],
        }),
      },
      { key: "void", label: "Void", filter: () => ({ statuses: ["void"] }) },
      {
        key: "archived",
        label: "Archived",
        filter: () => ({ archived: true }),
        count: (c) => c.archived ?? 0,
      },
    ],
    empty: {
      title: "Nothing here yet",
      body: "Make a credit note from an invoice to refund or correct it, or record a sale paid on the spot with a sales receipt.",
    },
  },
};

/** What a list's query string (`status`, `q`, `kind`) asks for. */
export function documentListQuery(
  scope: ListScope,
  searchParams: Record<string, string | string[] | undefined> | URLSearchParams,
  today: string,
) {
  const config = SCOPES[scope];
  const get = (key: string) => {
    if (searchParams instanceof URLSearchParams) return searchParams.get(key) ?? "";
    const v = searchParams[key];
    return (Array.isArray(v) ? v[0] : v) ?? "";
  };
  const tab = config.tabs.find((t) => t.key === get("status")) ?? config.tabs[0];
  if (!tab) throw new Error("A list needs tabs.");
  const q = get("q").trim().slice(0, 100);
  const kindParam = get("kind");
  const kind = config.kinds.includes(kindParam as InvoiceDocumentKind)
    ? (kindParam as InvoiceDocumentKind)
    : null;
  const kinds = kind ? [kind] : config.kinds;
  const filter: DocumentListFilter = { kinds, ...tab.filter(today), ...(q ? { search: q } : {}) };
  const query = {
    ...(tab.key !== "all" ? { status: tab.key } : {}),
    ...(q ? { q } : {}),
    ...(kind ? { kind } : {}),
  };
  return { config, tab, q, kind, kinds, filter, query };
}

export function isListScope(value: string): value is ListScope {
  return value in SCOPES;
}
