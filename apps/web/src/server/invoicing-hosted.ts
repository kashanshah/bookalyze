import "server-only";
import {
  addDaysToDate,
  type DocumentStatus,
  daysOverdue,
  displayStatus,
  documentEarlyPayAmount,
  documentKindInfo,
  formatDecimal,
  formatDocumentDate,
  formatMoneyText,
  type InvoiceDocumentKind,
  isOpen,
  nextMilestoneDue,
  parseDecimal,
  readDocumentEarlyDiscount,
  readSchedule,
} from "@bookalyze/core";
import {
  answerQuoteFromLink,
  documentByToken,
  getDb,
  getDocument,
  getDocumentAttachment,
  getDocumentRow,
  getInvoicingSettings,
  getRecurringProfile,
  listDocumentAttachments,
  recordDocumentViewed,
} from "@bookalyze/db";
import { cache, createElement } from "react";
import { z } from "zod";
import { QuoteAnswered } from "@/emails/invoicing/quote-answered";
import { nowIn } from "@/lib/dates";
import { inOrg } from "./accounting";
import { audit } from "./audit";
import { loadDocumentBrand } from "./brand";
import { sendEmail } from "./email";
import { env } from "./env";
import { type InvoicingContext, showsBadge } from "./invoicing";
import { renderBrandOf, renderDocument } from "./invoicing-render";
import { scheduleAmount } from "./invoicing-send";
import { type HostedSubscription, hostedSubscriptionOf } from "./invoicing-subscriptions";
import { logError } from "./log";
import { loadSystemOrgContext, orgAdminEmails } from "./org";
import { payNowCharge, payNowOpen } from "./stripe-connect";

/**
 * The customer's page for a document (`/d/<token>`): no sign-in, found only by its long random
 * token through the security-definer `document_by_token()`, then read inside that company's
 * `withOrg()` like any other request, so row-level security still applies. Drafts never have a
 * page. Everything the page shows is in `HostedView`, a plain object, so the page (and its
 * development preview) is just rendering.
 */

export type HostedView = {
  token: string;
  kind: InvoiceDocumentKind;
  kindLabel: string;
  /** "Invoice INV-0042". */
  title: string;
  status: DocumentStatus;
  /** "overdue" and "expired" are worked out for today. */
  state:
    | "open"
    | "overdue"
    | "paid"
    | "partly_paid"
    | "void"
    | "expired"
    | "accepted"
    | "declined"
    | "converted"
    | "done";
  /** The figure that matters: what's owed, or the total. */
  amountLabel: string;
  amount: string;
  total: string;
  paid: string | null;
  dateLines: { label: string; value: string; tone?: "warning" }[];
  daysLate: number;
  company: {
    name: string;
    logoUrl: string | null;
    accentColor: string | null;
    email: string | null;
    phone: string | null;
    website: string | null;
  };
  customerName: string | null;
  /** The document as it prints. */
  html: string;
  paymentInstructions: string | null;
  /**
   * Pay now (Stripe Connect): the link that starts Checkout, while the document is open and the
   * company's Stripe account takes payments; null otherwise.
   */
  payNow: { url: string } | null;
  quote: {
    canAnswer: boolean;
    answer: { answer: "accepted" | "declined"; name: string | null; on: string } | null;
  } | null;
  badge: boolean;
  pdfUrl: string;
  /** What Pay now charges when it isn't the amount shown (an early-payment discount). */
  payAmount?: string;
  /** Files the company attached and chose to show here (`/d/<token>/files/<id>`). */
  files?: { id: string; name: string; size: string; url: string }[];
  /** The invoice belongs to a subscription: its terms, card and whether it can be cancelled. */
  subscription?: HostedSubscription | null;
};

const TOKEN = /^[A-Za-z0-9_-]{32,64}$/;

type Found = { ctx: InvoicingContext; documentId: string };

/** The company and document behind a token, or null. */
async function find(token: string): Promise<Found | null> {
  if (!TOKEN.test(token)) return null;
  const hit = await documentByToken(getDb(), token);
  if (!hit) return null;
  const ctx = await loadSystemOrgContext(hit.orgId);
  if (!ctx?.profile) return null;
  return { ctx: ctx as InvoicingContext, documentId: hit.documentId };
}

const HEX = /^#[0-9a-f]{3,8}$/i;

/** Everything the hosted page shows for a token, or null (unknown token or a draft). */
export const loadHostedDocument = cache(async (token: string): Promise<HostedView | null> => {
  const found = await find(token);
  if (!found) return null;
  const { ctx, documentId } = found;
  const loaded = await inOrg(ctx, async (tx) => {
    const doc = await getDocument(tx, documentId);
    if (!doc || doc.status === "draft") return null;
    const [settings, brand, files, profile] = await Promise.all([
      getInvoicingSettings(tx),
      loadDocumentBrand(tx),
      doc.status === "void" ? [] : listDocumentAttachments(tx, documentId, { hostedOnly: true }),
      doc.recurringProfileId ? getRecurringProfile(tx, doc.recurringProfileId) : null,
    ]);
    return { doc, settings, brand, files, profile };
  });
  if (!loaded) return null;
  const rendered = await renderDocument(ctx, documentId, "screen");
  if (!rendered) return null;
  const { doc, settings, brand, files, profile } = loaded;
  const today = nowIn(ctx.profile.timezone).date;
  const kind = doc.kind as InvoiceDocumentKind;
  const status = doc.status as DocumentStatus;
  const info = documentKindInfo(kind);
  const shown = displayStatus(
    { kind, status, dueDate: doc.dueDate, expiryDate: doc.expiryDate },
    today,
  );
  const total = String(doc.total);
  const paid = String(doc.amountPaid);
  const balance = formatDecimal(parseDecimal(total) - parseDecimal(paid));
  const money = (v: string) => formatMoneyText(v, doc.currency);
  const late = info.payable && isOpen(status) ? daysOverdue(doc.dueDate, today) : 0;

  const state: HostedView["state"] =
    shown === "overdue"
      ? "overdue"
      : shown === "expired"
        ? "expired"
        : status === "paid" || (info.posting === "paid" && status !== "void")
          ? "paid"
          : status === "partly_paid"
            ? "partly_paid"
            : status === "void"
              ? "void"
              : status === "accepted" || status === "declined" || status === "converted"
                ? status
                : isOpen(status)
                  ? "open"
                  : "done";

  const dateLines: HostedView["dateLines"] = [
    { label: "Issued", value: formatDocumentDate(doc.issueDate) },
  ];
  if (info.hasDueDate && doc.dueDate) {
    dateLines.push({
      label: "Due",
      value: `${formatDocumentDate(doc.dueDate)}${late > 0 ? ` (${late} ${late === 1 ? "day" : "days"} late)` : ""}`,
      ...(late > 0 ? { tone: "warning" as const } : {}),
    });
  }
  // A payment schedule (Invoicing Pro): what's due next, and when.
  const next =
    info.payable && isOpen(status)
      ? nextMilestoneDue(readSchedule((doc.data as { schedule?: unknown }).schedule), paid)
      : null;
  if (next) {
    dateLines.push({
      label: "Next payment",
      value: `${next.label}: ${money(next.balance)}, due ${formatDocumentDate(next.dueDate)}`,
      ...(next.dueDate < today ? { tone: "warning" as const } : {}),
    });
  }
  // An early-payment discount still open today (Invoicing Pro, frozen when it was issued).
  const early = info.payable && isOpen(status) ? hostedEarlyDiscount(doc, today) : null;
  if (early) {
    dateLines.push({ label: "Pay early", value: `${money(early.pay)} by ${early.deadline}` });
  }
  if (info.hasExpiry && doc.expiryDate) {
    dateLines.push({
      label: "Valid until",
      value: formatDocumentDate(doc.expiryDate),
      ...(shown === "expired" ? { tone: "warning" as const } : {}),
    });
  }

  const answerEvent = [...doc.events]
    .reverse()
    .find((e) => e.type === "accepted" || e.type === "declined");
  const seller = (doc.data as { seller?: { tradeName?: string | null; legalName?: string | null } })
    .seller;
  const rbrand = renderBrandOf(brand, "screen");
  const companyName = seller?.tradeName || seller?.legalName || ctx.org.name;
  const subscription =
    profile?.collection === "subscription"
      ? hostedSubscriptionOf(
          ctx,
          profile,
          doc,
          companyName,
          info.payable && isOpen(status) ? (early?.pay ?? payNowCharge(doc)) : undefined,
          await scheduleAmount(ctx, profile),
        )
      : null;

  return {
    token,
    kind,
    kindLabel: info.label,
    title: `${rendered.model.title} ${doc.numberText ?? ""}`.trim(),
    status,
    state,
    amountLabel: info.payable
      ? status === "paid"
        ? "Paid"
        : status === "void"
          ? "Total"
          : "Amount due"
      : kind === "credit_note"
        ? "Credit"
        : "Total",
    amount: money(info.payable && status !== "void" && status !== "paid" ? balance : total),
    total: money(total),
    paid: info.payable && parseDecimal(paid) > 0n ? money(paid) : null,
    dateLines,
    daysLate: late,
    company: {
      name: companyName,
      logoUrl: rbrand.logoUrl,
      accentColor: brand.accentColor && HEX.test(brand.accentColor) ? brand.accentColor : null,
      email: settings?.sellerEmail ?? null,
      phone: settings?.sellerPhone ?? null,
      website: settings?.sellerWebsite ?? null,
    },
    customerName: doc.contact?.name ?? null,
    html: rendered.html,
    paymentInstructions:
      info.payable && isOpen(status) ? (settings?.paymentInstructions ?? null) : null,
    payNow: payNowOpen(doc, settings) ? { url: `/d/${token}/pay` } : null,
    subscription,
    ...(early ? { payAmount: money(early.pay) } : {}),
    quote:
      kind === "quote"
        ? {
            canAnswer: isOpen(status) && shown !== "expired",
            answer: answerEvent
              ? {
                  answer: answerEvent.type as "accepted" | "declined",
                  name: typeof answerEvent.data.name === "string" ? answerEvent.data.name : null,
                  on: formatDocumentDate(answerEvent.at.toISOString().slice(0, 10)),
                }
              : null,
          }
        : null,
    badge: showsBadge(ctx, settings),
    pdfUrl: `/d/${token}/pdf`,
    files: files.map((f) => ({
      id: f.id,
      name: f.fileName,
      size: fileSizeText(f.sizeBytes),
      url: `/d/${token}/files/${f.id}`,
    })),
  };
});

/** "Pay 4,321.00 by 9 Dec 2026" while the document's early-payment window is open. */
function hostedEarlyDiscount(
  doc: {
    data: unknown;
    total: string | number;
    amountPaid: string | number;
    currency: string;
    issueDate: string;
    payments: { method: string; voidedAt: Date | null }[];
  },
  today: string,
): { pay: string; deadline: string } | null {
  const pay = documentEarlyPayAmount({
    data: doc.data,
    total: String(doc.total),
    amountPaid: String(doc.amountPaid),
    currency: doc.currency,
    issueDate: doc.issueDate,
    payments: doc.payments,
    today,
  });
  const terms = readDocumentEarlyDiscount(doc.data);
  if (!pay || !terms || terms === "off") return null;
  return { pay, deadline: formatDocumentDate(addDaysToDate(doc.issueDate, terms.days)) };
}

/** "240 KB", "1.2 MB". */
export function fileSizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** A file attached to a hosted document, for its download link. */
export async function hostedDocumentFile(token: string, fileId: string) {
  const found = await find(token);
  if (!found) return null;
  return inOrg(found.ctx, async (tx) => {
    const row = await getDocumentRow(tx, found.documentId);
    if (!row || row.status === "draft" || row.status === "void") return null;
    const file = await getDocumentAttachment(tx, fileId);
    if (!file || file.documentId !== row.id || !file.onHostedPage) return null;
    return file;
  });
}

/** The context and document for the PDF download. */
export async function hostedDocumentForPdf(token: string) {
  const found = await find(token);
  if (!found) return null;
  const row = await inOrg(found.ctx, (tx) => getDocumentRow(tx, found.documentId));
  if (!row || row.status === "draft") return null;
  return { ctx: found.ctx, row };
}

/** User agents that are robots or link scanners, not a person opening the page. */
const BOT =
  /bot|crawl|spider|slurp|preview|scanner|fetch|monitor|lighthouse|python|curl|wget|httpclient|go-http|java\/|okhttp|axios|node-fetch|facebookexternalhit|whatsapp|skypeuripreview|barracuda|proofpoint|mimecast/i;

export function looksLikeBot(userAgent: string | null): boolean {
  return !userAgent || BOT.test(userAgent);
}

/**
 * Records that the customer opened the page: called by the page's script after it loads, so mail
 * scanners and link previews (which fetch but never run scripts) don't count.
 */
export async function recordHostedView(token: string, userAgent: string | null): Promise<boolean> {
  if (looksLikeBot(userAgent)) return false;
  const found = await find(token);
  if (!found) return false;
  return inOrg(found.ctx, async (tx) => {
    const row = await getDocumentRow(tx, found.documentId);
    if (!row || row.status === "draft") return false;
    return recordDocumentViewed(tx, { orgId: found.ctx.org.id, documentId: found.documentId });
  });
}

export const quoteAnswerSchema = z.object({
  answer: z.enum(["accepted", "declined"]),
  name: z.string().trim().min(2, "Type your name.").max(120, "Keep it under 120 characters."),
  comment: z
    .string()
    .trim()
    .max(1000, "Keep it under 1,000 characters.")
    .nullish()
    .transform((v) => v || null),
});

/**
 * The customer accepts or declines a quote on its page. The quote's status changes, the name and
 * comment go on its timeline and in the audit log, and the company is told by email.
 */
export async function answerHostedQuote(
  token: string,
  input: unknown,
): Promise<
  | { ok: true; answer: "accepted" | "declined" }
  | { ok: false; message: string; errors?: Record<string, string> }
> {
  const parsed = quoteAnswerSchema.safeParse(input);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues)
      errors[issue.path.join(".") || "form"] ??= issue.message;
    return { ok: false, message: Object.values(errors)[0] ?? "Check the form.", errors };
  }
  const found = await find(token);
  if (!found) return { ok: false, message: "This link doesn't work any more." };
  const { ctx, documentId } = found;
  const v = parsed.data;
  const today = nowIn(ctx.profile.timezone).date;
  let doc: Awaited<ReturnType<typeof getDocumentRow>> = null;
  try {
    doc = await inOrg(ctx, async (tx) => {
      const row = await getDocumentRow(tx, documentId);
      if (row?.kind !== "quote") throw new Error("not a quote");
      await answerQuoteFromLink(tx, {
        orgId: ctx.org.id,
        documentId,
        answer: v.answer,
        name: v.name,
        comment: v.comment,
        today,
      });
      await audit(tx, {
        orgId: ctx.org.id,
        actorUserId: null,
        action: `invoicing.quote_${v.answer}`,
        entityType: "invoicing_document",
        entityId: documentId,
        after: { number: row.numberText, by: v.name, via: "link", comment: v.comment },
      });
      return row;
    });
  } catch {
    return { ok: false, message: "This quote can't be answered any more. Contact the sender." };
  }
  if (doc) {
    notifyQuoteAnswered(ctx, doc, v).catch((error) =>
      logError("invoicing.quote_notice_failed", error, { documentId }),
    );
  }
  return { ok: true, answer: v.answer };
}

async function notifyQuoteAnswered(
  ctx: InvoicingContext,
  doc: NonNullable<Awaited<ReturnType<typeof getDocumentRow>>>,
  v: z.output<typeof quoteAnswerSchema>,
) {
  const detail = await inOrg(ctx, async (tx) => ({
    settings: await getInvoicingSettings(tx),
    full: await getDocument(tx, doc.id),
  }));
  const to = detail.settings?.sellerEmail
    ? [detail.settings.sellerEmail]
    : await orgAdminEmails(ctx.org.id);
  if (to.length === 0) return;
  await sendEmail({
    to,
    subject:
      `${detail.full?.contact?.name ?? "Your customer"} ${v.answer} quote ${doc.numberText ?? ""}`.trim(),
    react: createElement(QuoteAnswered, {
      organizationName: ctx.org.name,
      quoteNumber: doc.numberText ?? "",
      customerName: detail.full?.contact?.name ?? "your customer",
      answer: v.answer,
      signedBy: v.name,
      comment: v.comment,
      amount: formatMoneyText(String(doc.total), doc.currency),
      url: new URL(`/o/${ctx.org.slug}/invoicing/documents/${doc.id}`, env().BETTER_AUTH_URL).href,
    }),
  });
}
