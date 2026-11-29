import "server-only";
import {
  buildStatement,
  type DocumentStatus,
  displayStatus,
  documentKindInfo,
  formatDecimal,
  formatDocumentDate,
  formatMoneyText,
  INVOICING_PRO_FEATURES,
  type InvoiceDocumentKind,
  isOpen,
  parseDecimal,
} from "@bookalyze/core";
import {
  customerCurrencies,
  customerPortalByToken,
  getContact,
  getDb,
  getInvoicingSettings,
  listCustomerDocuments,
  statementEntries,
} from "@bookalyze/db";
import { cache } from "react";
import { nowIn } from "@/lib/dates";
import { inOrg } from "./accounting";
import { loadDocumentBrand } from "./brand";
import { hasInvoicingPro, type InvoicingContext } from "./invoicing";
import { renderBrandOf } from "./invoicing-render";
import { loadSystemOrgContext } from "./org";

/**
 * The customer portal (`/p/<token>`, Invoicing Pro): one link per customer that lists every
 * document the company has issued them, what they owe in each currency, open quotes, and a
 * statement for the last twelve months. No sign-in: the long random token is found through the
 * security-definer `customer_portal_by_token()`, then everything is read inside that company's
 * `withOrg()`, so row-level security still applies. Drafts never show. When the company is no
 * longer on Invoicing Pro the link shows a short "not available" page instead.
 */

export type PortalTone =
  | "success"
  | "warning"
  | "destructive"
  | "secondary"
  | "primary"
  | "outline";

export type PortalDocument = {
  id: string;
  kind: InvoiceDocumentKind;
  kindLabel: string;
  number: string;
  issued: string;
  /** "Due 12 Dec 2026" or "Valid until …", or null. */
  dateNote: string | null;
  total: string;
  /** What's still owed on an open payable document, else null. */
  balance: string | null;
  status: { label: string; tone: PortalTone };
  /** The document's own page and PDF (null when it has no link yet). */
  href: string | null;
  pdfHref: string | null;
};

export type PortalBalance = {
  currency: string;
  /** Owed on open invoices, formatted ("AED 5,580.00"). */
  owed: string;
  overdue: string | null;
  openCount: number;
};

export type PortalStatement = {
  currency: string;
  currencies: string[];
  period: string;
  opening: string;
  billed: string;
  paid: string;
  closing: string;
  lines: { date: string; description: string; charge: string; credit: string; balance: string }[];
};

export type PortalView = {
  token: string;
  company: {
    name: string;
    logoUrl: string | null;
    accentColor: string | null;
    email: string | null;
    phone: string | null;
    website: string | null;
  };
  customerName: string;
  balances: PortalBalance[];
  /** Open quotes waiting for an answer. */
  quotes: PortalDocument[];
  documents: PortalDocument[];
  statement: PortalStatement | null;
  badge: boolean;
};

export type PortalLoad =
  | { state: "ok"; view: PortalView }
  /** The company is no longer on Invoicing Pro. */
  | { state: "unavailable"; companyName: string; companyEmail: string | null };

const TOKEN = /^[A-Za-z0-9_-]{32,64}$/;
const HEX = /^#[0-9a-f]{3,8}$/i;
const CURRENCY = /^[A-Z]{3}$/;

/** A year back from `on`, plus a day: "2025-11-30" for "2026-11-29". */
export function yearBefore(on: string): string {
  const [y, m, d] = on.split("-").map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y - 1, m - 1, d + 1));
  return date.toISOString().slice(0, 10);
}

/** How a status reads to the customer: "Overdue", "Paid", "Awaiting your answer"… */
function statusFor(
  kind: InvoiceDocumentKind,
  status: DocumentStatus,
  shown: ReturnType<typeof displayStatus>,
): PortalDocument["status"] {
  if (shown === "overdue") return { label: "Overdue", tone: "destructive" };
  if (shown === "expired") return { label: "Expired", tone: "warning" };
  if (status === "void") return { label: "Cancelled", tone: "outline" };
  if (status === "paid") return { label: "Paid", tone: "success" };
  if (status === "partly_paid") return { label: "Partly paid", tone: "warning" };
  if (status === "accepted" || status === "converted")
    return { label: "Accepted", tone: "success" };
  if (status === "declined") return { label: "Declined", tone: "secondary" };
  const info = documentKindInfo(kind);
  if (isOpen(status)) {
    if (kind === "quote") return { label: "Awaiting your answer", tone: "primary" };
    if (info.payable) return { label: "To pay", tone: "primary" };
  }
  return { label: "Issued", tone: "secondary" };
}

/** Everything the portal shows for a token, or null (unknown, removed or malformed token). */
export const loadCustomerPortal = cache(
  async (token: string, wantedCurrency?: string | null): Promise<PortalLoad | null> => {
    if (!TOKEN.test(token)) return null;
    const hit = await customerPortalByToken(getDb(), token);
    if (!hit) return null;
    const org = await loadSystemOrgContext(hit.orgId);
    if (!org?.profile) return null;
    const ctx = org as InvoicingContext;
    const companyName = ctx.profile.tradeName || ctx.profile.legalName || ctx.org.name;

    if (!hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.portal)) {
      const settings = await inOrg(ctx, (tx) => getInvoicingSettings(tx));
      return { state: "unavailable", companyName, companyEmail: settings?.sellerEmail ?? null };
    }

    const today = nowIn(ctx.profile.timezone).date;
    const from = yearBefore(today);
    const loaded = await inOrg(ctx, async (tx) => {
      const contact = await getContact(tx, hit.contactId);
      if (!contact) return null;
      const [docs, settings, brand, currencies] = await Promise.all([
        listCustomerDocuments(tx, hit.contactId, 200),
        getInvoicingSettings(tx),
        loadDocumentBrand(tx),
        customerCurrencies(tx, hit.contactId),
      ]);
      const wanted = wantedCurrency?.toUpperCase() ?? "";
      const currency =
        CURRENCY.test(wanted) && currencies.includes(wanted) ? wanted : (currencies[0] ?? null);
      const entries = currency
        ? await statementEntries(tx, { contactId: hit.contactId, currency, to: today })
        : null;
      return { contact, docs, settings, brand, currencies, currency, entries };
    });
    if (!loaded) return null;
    const { contact, docs, settings, brand, currencies, currency, entries } = loaded;

    const owed = new Map<string, { owed: bigint; overdue: bigint; count: number }>();
    const documents: PortalDocument[] = [];
    for (const d of docs) {
      const kind = d.kind as InvoiceDocumentKind;
      const status = d.status as DocumentStatus;
      const info = documentKindInfo(kind);
      const shown = displayStatus(
        { kind, status, dueDate: d.dueDate, expiryDate: d.expiryDate },
        today,
      );
      const total = parseDecimal(String(d.total));
      const left = total - parseDecimal(String(d.amountPaid));
      const payableOpen = info.payable && isOpen(status) && left > 0n;
      if (payableOpen) {
        const sum = owed.get(d.currency) ?? { owed: 0n, overdue: 0n, count: 0 };
        sum.owed += left;
        if (shown === "overdue") sum.overdue += left;
        sum.count += 1;
        owed.set(d.currency, sum);
      }
      const money = (units: bigint) => formatMoneyText(formatDecimal(units), d.currency);
      documents.push({
        id: d.id,
        kind,
        kindLabel: info.label,
        number: d.numberText ?? info.label,
        issued: formatDocumentDate(d.issueDate),
        dateNote:
          info.hasDueDate && d.dueDate && isOpen(status)
            ? `Due ${formatDocumentDate(d.dueDate)}`
            : info.hasExpiry && d.expiryDate && isOpen(status)
              ? `Valid until ${formatDocumentDate(d.expiryDate)}`
              : null,
        total: money(total),
        balance: payableOpen ? money(left) : null,
        status: statusFor(kind, status, shown),
        href: d.shareToken ? `/d/${d.shareToken}` : null,
        pdfHref: d.shareToken ? `/d/${d.shareToken}/pdf` : null,
      });
    }

    const balances: PortalBalance[] = [...owed.entries()]
      .sort(([a], [b]) =>
        a === ctx.profile.baseCurrency
          ? -1
          : b === ctx.profile.baseCurrency
            ? 1
            : a.localeCompare(b),
      )
      .map(([c, s]) => ({
        currency: c,
        owed: formatMoneyText(formatDecimal(s.owed), c),
        overdue: s.overdue > 0n ? formatMoneyText(formatDecimal(s.overdue), c) : null,
        openCount: s.count,
      }));

    let statement: PortalStatement | null = null;
    if (currency && entries) {
      const built = buildStatement({ from, to: today, currency, ...entries });
      const money = (v: string) => formatMoneyText(v, currency);
      const blank = (v: string) => (parseDecimal(v) === 0n ? "" : money(v));
      statement = {
        currency,
        currencies,
        period: `${formatDocumentDate(from)} to ${formatDocumentDate(today)}`,
        opening: money(built.opening),
        billed: money(built.billed),
        paid: money(built.paid),
        closing: money(built.closing),
        lines: built.lines.map((l) => ({
          date: formatDocumentDate(l.date),
          description: l.description,
          charge: blank(l.charge),
          credit: blank(l.credit),
          balance: money(l.balance),
        })),
      };
    }

    const rbrand = renderBrandOf(brand, "screen");
    return {
      state: "ok",
      view: {
        token,
        company: {
          name: companyName,
          logoUrl: rbrand.logoUrl,
          accentColor: brand.accentColor && HEX.test(brand.accentColor) ? brand.accentColor : null,
          email: settings?.sellerEmail ?? null,
          phone: settings?.sellerPhone ?? null,
          website: settings?.sellerWebsite ?? null,
        },
        customerName: contact.name,
        balances,
        quotes: documents.filter(
          (d) => d.kind === "quote" && d.status.label === "Awaiting your answer",
        ),
        documents,
        statement,
        badge: !hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.noBadge),
      },
    };
  },
);
