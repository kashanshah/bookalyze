import "server-only";
import {
  advanceRecurring,
  buildStatement,
  type CustomerStatement,
  type DocumentRepeat,
  type DocumentStatus,
  daysOverdue,
  documentKindInfo,
  type EmailVars,
  emailKindFor,
  firstRecurringOn,
  formatDecimal,
  formatDocumentDate,
  formatMoneyText,
  INVOICING_PRO_FEATURES,
  type InvoiceDocumentKind,
  type InvoicingEmailKind,
  invoicingEmailText,
  isOpen,
  type LateFeeRule,
  lateFeeSummary,
  parseDecimal,
  payNowTurnedOff,
  type RecurringFrequency,
  readSchedule,
  recurringLabel,
  recurringPreview,
  reminderDueDate,
  renderStatementHtml,
  scheduleLines,
} from "@bookalyze/core";
import {
  addDocumentEvent,
  cancelSubscription,
  claimLateFee,
  claimRecurringRun,
  completeLateFee,
  computeDocumentTotals,
  customerCurrencies,
  customerParties,
  type DocumentDetail,
  deleteDraftDocument,
  deleteRecurringProfile,
  getContact,
  getDocument,
  getDocumentRow,
  getInvoicingSettings,
  getRecurringProfile,
  InvoicingError,
  type InvoicingSettingsRow,
  linkDocumentToRecurring,
  listPresets,
  listRecurringProfiles,
  markDocumentEmailed,
  markReminded,
  type RecurringProfileRow,
  recurringLastInvoices,
  recurringRunCounts,
  releaseLateFee,
  releaseRecurringRun,
  saveInvoicingSettings,
  saveRecurringProfile,
  setRecurringStatus,
  statementEntries,
  type Transaction,
} from "@bookalyze/db";
import { createElement, type FC } from "react";
import { InvoicingEmailSet } from "@/emails/invoicing";
import type { CompanyBrand } from "@/emails/invoicing/company-layout";
import type { DocumentEmailProps } from "@/emails/invoicing/document-email";
import {
  type DocumentValues,
  documentInputSchema,
  type RecurringInput,
  recurringInputSchema,
  sendDocumentSchema,
  sendingSettingsSchema,
  sendStatementSchema,
  statementInputSchema,
} from "@/lib/validation/invoicing";
import { inOrg } from "./accounting";
import { productEvent } from "./analytics";
import { audit } from "./audit";
import { type DocumentBrand, loadDocumentBrand } from "./brand";
import { type EmailAttachment, sendEmail } from "./email";
import { env } from "./env";
import {
  actor,
  copyOf,
  fail,
  friendly,
  gone,
  hasInvoicingPro,
  type InvoicingContext,
  type InvoicingResult,
  invalid,
  issueDocumentNow,
  logged,
  needsPro,
  type RepeatOutcome,
  saveDocumentDraft,
  showsBadge,
  today,
  validId,
  withoutLapsedPro,
} from "./invoicing";
import { emailAttachmentsFor } from "./invoicing-money";
import { documentPdfBytes } from "./invoicing-pdf";
import { renderBrandOf } from "./invoicing-render";
import { chargeSubscriptionInvoice } from "./invoicing-subscriptions";
import { logError, logWarn } from "./log";
import { sellerOf } from "./order-invoices";
import { isOrgAdmin, isSystemContext } from "./org";
import { renderPdf } from "./pdf-render";

/**
 * Sending and getting paid on time (docs/INVOICING.md §2): emailing documents with the PDF,
 * reminders, late fees, recurring schedules and customer statements. Jobs call the same functions
 * with a system context (no one signed in), so a reminder sent by the job and one sent by hand are
 * the same email.
 */

/** The customer's link to a document (the hosted page). */
export function hostedUrl(token: string): string {
  return new URL(`/d/${token}`, env().BETTER_AUTH_URL).href;
}

const LOGO_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

/** The company as its emails show it: name, accent and logo (sent inline, never fetched). */
export function emailBrandOf(
  brand: DocumentBrand,
  name: string,
): { company: CompanyBrand; attachments: EmailAttachment[] } {
  const logo = brand.logo && LOGO_TYPES.has(brand.logo.contentType) ? brand.logo : null;
  return {
    company: {
      name,
      accentColor: brand.accentColor,
      logoSrc: logo ? "cid:company-logo" : null,
    },
    attachments: logo
      ? [
          {
            filename: `logo.${logo.contentType.split("/")[1] ?? "png"}`,
            content: logo.bytes,
            contentType: logo.contentType,
            contentId: "company-logo",
          },
        ]
      : [],
  };
}

/** The name a document was issued under (its frozen seller), else the company's. */
export function sellerName(doc: Pick<DocumentDetail, "data">, ctx: InvoicingContext): string {
  const seller = (doc.data as { seller?: { tradeName?: string | null; legalName?: string | null } })
    .seller;
  return seller?.tradeName || seller?.legalName || ctx.org.name;
}

const balanceOf = (doc: Pick<DocumentDetail, "total" | "amountPaid">) =>
  formatDecimal(parseDecimal(String(doc.total)) - parseDecimal(String(doc.amountPaid)));

function plural(n: number, unit: string) {
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}

/** The placeholders' values for a document's email. */
function varsFor(ctx: InvoicingContext, doc: DocumentDetail, on: string, url: string): EmailVars {
  const info = documentKindInfo(doc.kind as InvoiceDocumentKind);
  const amount = info.payable && isOpen(doc.status as never) ? balanceOf(doc) : String(doc.total);
  const late = daysOverdue(doc.dueDate, on);
  return {
    customer: doc.contact?.name ?? "there",
    contact: doc.contact?.contactName || doc.contact?.name || "there",
    company: sellerName(doc, ctx),
    number: doc.numberText ?? info.label,
    amount: formatMoneyText(amount, doc.currency),
    due_date: formatDocumentDate(doc.dueDate ?? doc.expiryDate ?? doc.issueDate),
    days_late: plural(late, "day"),
    link: url,
  };
}

/** The figure, the button and the template for a document's email. */
function partsFor(
  emailKind: InvoicingEmailKind,
  doc: DocumentDetail,
  vars: EmailVars,
  relatedNumber: string | null,
  payNow: boolean,
  /** The invoice belongs to a running subscription: "Every month", and whether they've subscribed. */
  subscription: { cadence: string; pending: boolean } | null = null,
): Pick<DocumentEmailProps, "documentLabel" | "summary" | "cta" | "tone"> {
  const info = documentKindInfo(doc.kind as InvoiceDocumentKind);
  const subRow = subscription ? [{ label: "Subscription", value: subscription.cadence }] : [];
  const payCta =
    subscription?.pending && payNow && isOpen(doc.status as never)
      ? "Subscribe and pay"
      : "View and pay";
  const label = `${info.label} ${doc.numberText ?? ""}`.trim();
  const number = doc.numberText ?? info.label;
  switch (emailKind) {
    case "quote":
      return {
        documentLabel: label,
        summary: {
          label: "Quote total",
          amount: vars.amount ?? "",
          rows: doc.expiryDate
            ? [{ label: "Valid until", value: formatDocumentDate(doc.expiryDate) }]
            : [],
        },
        cta: "Review and accept",
      };
    case "credit_note":
      return {
        documentLabel: label,
        summary: {
          label: "Credit",
          amount: vars.amount ?? "",
          rows: relatedNumber ? [{ label: "Against", value: relatedNumber }] : [],
        },
        tone: "good",
        cta: "View credit note",
      };
    case "receipt":
      return {
        documentLabel: label,
        summary: {
          label: "Paid",
          amount: vars.amount ?? "",
          rows: [{ label: "Date", value: formatDocumentDate(doc.issueDate) }],
        },
        tone: "good",
        cta: "View receipt",
      };
    case "reminder":
    case "reminder_overdue":
      return {
        documentLabel: label,
        summary: {
          label: emailKind === "reminder_overdue" ? "Overdue" : "Amount due",
          amount: vars.amount ?? "",
          rows: [
            {
              label: emailKind === "reminder_overdue" ? "Was due" : "Due",
              value: `${vars.due_date}${emailKind === "reminder_overdue" ? ` (${vars.days_late} ago)` : ""}`,
            },
            ...subRow,
          ],
        },
        tone: emailKind === "reminder_overdue" ? "warning" : undefined,
        cta: payNow ? payCta : "View invoice",
      };
    case "invoice":
      return {
        documentLabel: label,
        summary: {
          label: doc.status === "paid" ? "Paid" : "Amount due",
          amount: vars.amount ?? "",
          rows: [
            ...(doc.dueDate ? [{ label: "Due", value: formatDocumentDate(doc.dueDate) }] : []),
            { label: info.label, value: number },
            ...subRow,
          ],
        },
        tone: doc.status === "paid" ? "good" : undefined,
        cta: payNow && isOpen(doc.status as never) ? payCta : `View ${info.label.toLowerCase()}`,
      };
    default:
      return {
        documentLabel: label,
        summary: info.showsPrices ? { label: "Total", amount: vars.amount ?? "", rows: [] } : null,
        cta: `View ${info.label.toLowerCase()}`,
      };
  }
}

/** Saved emails (Pro) when the company has them, else none (the defaults apply). */
function customEmails(ctx: InvoicingContext, settings: InvoicingSettingsRow | null) {
  return hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customEmails)
    ? (settings?.emailTemplates ?? null)
    : null;
}

type LoadedForEmail = {
  doc: DocumentDetail;
  settings: InvoicingSettingsRow | null;
  brand: DocumentBrand;
  relatedNumber: string | null;
  subscription: { cadence: string; pending: boolean } | null;
};

async function loadForEmail(ctx: InvoicingContext, id: string): Promise<LoadedForEmail | null> {
  return inOrg(ctx, async (tx) => {
    const doc = await getDocument(tx, id);
    if (!doc) return null;
    const [settings, brand, related, profile] = await Promise.all([
      getInvoicingSettings(tx),
      loadDocumentBrand(tx),
      doc.relatedDocumentId ? getDocumentRow(tx, doc.relatedDocumentId) : Promise.resolve(null),
      doc.recurringProfileId ? getRecurringProfile(tx, doc.recurringProfileId) : null,
    ]);
    const subscription =
      profile?.collection === "subscription" &&
      profile.subscriptionStatus !== "cancelled" &&
      profile.status !== "ended"
        ? {
            cadence: recurringLabel(profile.frequency as RecurringFrequency, profile.every),
            pending: profile.subscriptionStatus !== "active",
          }
        : null;
    return { doc, settings, brand, relatedNumber: related?.numberText ?? null, subscription };
  });
}

/** What the Send dialog starts with: the customer's email, the subject and message to send. */
export async function sendDefaults(
  ctx: InvoicingContext,
  id: string,
): Promise<{
  to: string[];
  subject: string;
  message: string;
  attachPdf: boolean;
  copyMe: boolean;
  replyTo: string | null;
} | null> {
  if (!validId(id)) return null;
  const loaded = await loadForEmail(ctx, id);
  const token = loaded?.doc.shareToken;
  if (!loaded || !token) return null;
  const { doc, settings } = loaded;
  const kind = emailKindFor(doc.kind as InvoiceDocumentKind);
  const text = invoicingEmailText(
    kind,
    varsFor(ctx, doc, today(ctx), hostedUrl(token)),
    customEmails(ctx, settings),
  );
  return {
    to: doc.contact?.email ? [doc.contact.email] : [],
    subject: text.subject,
    message: text.body,
    attachPdf: true,
    copyMe: settings?.copyMe ?? false,
    replyTo: settings?.sellerEmail ?? null,
  };
}

/** Builds and sends one document email; doesn't record anything. */
async function deliver(
  ctx: InvoicingContext,
  loaded: LoadedForEmail,
  input: {
    emailKind: InvoicingEmailKind;
    to: string[];
    cc?: string[];
    bcc?: string[];
    subject: string;
    message: string;
    attachPdf: boolean;
    /** Files on the document to attach too (chosen in the Send dialog). */
    attachmentIds?: string[];
    /** A reminder still goes out when the PDF can't be printed; a send by hand says so instead. */
    pdfOptional?: boolean;
  },
): Promise<InvoicingResult<{ attached: boolean }>> {
  const { doc, settings, brand } = loaded;
  if (!doc.shareToken) return fail("Issue it first, then send it.");
  const url = hostedUrl(doc.shareToken);
  const vars = varsFor(ctx, doc, today(ctx), url);
  const payNow =
    Boolean(settings?.stripeAccountId) &&
    settings?.stripeAccountStatus === "active" &&
    !payNowTurnedOff(doc.data);
  const parts = partsFor(
    input.emailKind,
    doc,
    vars,
    loaded.relatedNumber,
    payNow,
    loaded.subscription,
  );
  const { company, attachments } = emailBrandOf(brand, sellerName(doc, ctx));

  let attached = false;
  if (input.attachPdf) {
    try {
      const pdf = await documentPdfBytes(ctx, doc);
      if (pdf) {
        attachments.push({
          filename: pdf.fileName,
          content: pdf.bytes,
          contentType: "application/pdf",
        });
        attached = true;
      }
    } catch (error) {
      logWarn("invoicing.email_pdf_failed", { documentId: doc.id }, error);
      if (!input.pdfOptional) {
        return fail(
          "The PDF couldn't be made just now. Try again, or send it without the PDF (the link still works).",
          "attachPdf",
        );
      }
    }
  }

  if (input.attachmentIds?.length) {
    const files = await emailAttachmentsFor(ctx, doc.id, input.attachmentIds);
    if (!files.ok) return fail(files.message, "attachmentIds");
    attachments.push(...files.attachments);
  }

  const Component = InvoicingEmailSet[input.emailKind] as FC<DocumentEmailProps>;
  const props: DocumentEmailProps = {
    company,
    message: input.message,
    ...parts,
    url,
    pdfAttached: attached,
    badge: showsBadge(ctx, settings),
    replyTo: settings?.sellerEmail ?? null,
  };
  try {
    await sendEmail({
      to: input.to,
      cc: input.cc,
      bcc: input.bcc,
      subject: input.subject,
      react: createElement(Component, props),
      fromName: `${company.name} via Bookalyze`,
      ...(settings?.sellerEmail ? { replyTo: settings.sellerEmail } : {}),
      attachments,
    });
  } catch (error) {
    logError("invoicing.email_failed", error, { documentId: doc.id });
    return fail("The email couldn't be sent. Check the addresses and try again.");
  }
  return { ok: true, attached };
}

/**
 * Emails an issued document to the customer (and anyone copied), with the PDF attached and a
 * link to its page. An issued document becomes sent; the timeline records who it went to.
 */
export async function sendDocumentEmail(
  ctx: InvoicingContext,
  id: string,
  input: unknown,
): Promise<InvoicingResult<{ to: string[] }>> {
  if (!validId(id)) return gone;
  const parsed = sendDocumentSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const loaded = await loadForEmail(ctx, id);
  if (!loaded) return gone;
  const { doc } = loaded;
  if (doc.status === "draft") return fail("Issue it first, then send it.");
  if (doc.status === "void") return fail("A void document can't be sent.");
  const v = parsed.data;
  const me = isSystemContext(ctx) ? null : ctx.session.user.email;
  const sent = await deliver(ctx, loaded, {
    emailKind: emailKindFor(doc.kind as InvoiceDocumentKind),
    to: v.to,
    cc: v.cc,
    bcc: v.copyMe && me && !v.to.includes(me) ? [me] : [],
    subject: v.subject,
    message: v.message,
    attachPdf: v.attachPdf,
    attachmentIds: v.attachmentIds,
  });
  if (!sent.ok) return sent;
  await inOrg(ctx, async (tx) => {
    await markDocumentEmailed(tx, {
      ...actor(ctx),
      documentId: id,
      data: { to: v.to, cc: v.cc, subject: v.subject, pdf: sent.attached },
    });
    await logged(tx, ctx, "invoicing.document_emailed", id, {
      number: doc.numberText,
      to: v.to,
      cc: v.cc,
      pdf: sent.attached,
    });
  });
  productEvent(ctx, "document_sent", { kind: doc.kind, pdf: Boolean(sent.attached) });
  return { ok: true, to: v.to };
}

/** For agents: the customer's email and the default words unless given. */
export async function sendDocumentForAgent(
  ctx: InvoicingContext,
  id: string,
  input: { to?: string[]; cc?: string[]; subject?: string; message?: string; attachPdf?: boolean },
): Promise<InvoicingResult<{ to: string[] }>> {
  const defaults = await sendDefaults(ctx, id);
  if (!defaults) {
    const row = validId(id) ? await inOrg(ctx, (tx) => getDocumentRow(tx, id)) : null;
    if (!row) return gone;
    return fail("Issue it first (issue_document), then send it.");
  }
  const to = input.to?.length ? input.to : defaults.to;
  if (to.length === 0) {
    return fail(
      "The customer has no email address. Pass `to` with the address to send it to.",
      "to",
    );
  }
  return sendDocumentEmail(ctx, id, {
    to,
    cc: input.cc ?? [],
    subject: input.subject?.trim() || defaults.subject,
    message: input.message?.trim() || defaults.message,
    attachPdf: input.attachPdf ?? true,
    copyMe: false,
  });
}

// ---------------------------------------------------------------------------------------------
// Reminders (one document, called by the job)

/** Emails one payment reminder. The caller has already claimed it (`claimReminder`). */
export async function sendReminder(
  ctx: InvoicingContext,
  id: string,
  step: { day: number },
): Promise<InvoicingResult> {
  const loaded = await loadForEmail(ctx, id);
  if (!loaded) return gone;
  const { doc, settings } = loaded;
  const email = doc.contact?.email;
  if (!email || !doc.shareToken) return fail("No email address for this customer.");
  const emailKind: InvoicingEmailKind = step.day > 0 ? "reminder_overdue" : "reminder";
  const text = invoicingEmailText(
    emailKind,
    varsFor(ctx, doc, today(ctx), hostedUrl(doc.shareToken)),
    customEmails(ctx, settings),
  );
  const sent = await deliver(ctx, loaded, {
    emailKind,
    to: [email],
    subject: text.subject,
    message: text.body,
    attachPdf: true,
    pdfOptional: true,
  });
  if (!sent.ok) return sent;
  await inOrg(ctx, async (tx) => {
    await addDocumentEvent(tx, {
      orgId: ctx.org.id,
      documentId: id,
      type: "reminded",
      userId: actor(ctx).userId,
      data: { day: step.day, to: [email] },
    });
    await logged(tx, ctx, "invoicing.reminder_sent", id, {
      number: doc.numberText,
      day: step.day,
    });
  });
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// Reminders by hand ("Send a reminder" on an invoice, and send_reminder for agents)

/** Where a document stands for a reminder: which email, and the day from its due date. */
function reminderStepFor(
  ctx: InvoicingContext,
  doc: DocumentDetail,
): { emailKind: InvoicingEmailKind; day: number | null } {
  const schedule = readSchedule((doc.data as { schedule?: unknown } | null)?.schedule);
  const due = reminderDueDate(doc.dueDate, schedule, String(doc.amountPaid));
  if (!due) return { emailKind: "reminder", day: null };
  const late = daysOverdue(due, today(ctx));
  if (late > 0) return { emailKind: "reminder_overdue", day: late };
  return { emailKind: "reminder", day: -daysOverdue(today(ctx), due) };
}

/** Why a document can't be chased, or null when it can. */
function reminderBlocked(doc: DocumentDetail): string | null {
  if (!documentKindInfo(doc.kind as InvoiceDocumentKind).payable) {
    return "Only invoices and other documents the customer pays can be chased.";
  }
  if (doc.status === "draft") return "Issue it first, then send a reminder.";
  if (!isOpen(doc.status as DocumentStatus)) {
    return doc.status === "void"
      ? "A void document can't be chased."
      : "It's paid, so there's nothing to remind them about.";
  }
  if (!doc.shareToken) return "Issue it first, then send a reminder.";
  return null;
}

/**
 * What the reminder dialog starts with: the customer's email, and the company's reminder words
 * (before or after the due date, whichever it is today). Null when it can't be chased.
 */
export async function reminderDefaults(
  ctx: InvoicingContext,
  id: string,
): Promise<{
  to: string[];
  subject: string;
  message: string;
  attachPdf: boolean;
  copyMe: boolean;
  replyTo: string | null;
} | null> {
  if (!validId(id)) return null;
  const loaded = await loadForEmail(ctx, id);
  if (!loaded || reminderBlocked(loaded.doc)) return null;
  const { doc, settings } = loaded;
  const { emailKind } = reminderStepFor(ctx, doc);
  const text = invoicingEmailText(
    emailKind,
    varsFor(ctx, doc, today(ctx), hostedUrl(doc.shareToken ?? "")),
    customEmails(ctx, settings),
  );
  return {
    to: doc.contact?.email ? [doc.contact.email] : [],
    subject: text.subject,
    message: text.body,
    attachPdf: true,
    copyMe: settings?.copyMe ?? false,
    replyTo: settings?.sellerEmail ?? null,
  };
}

/**
 * Emails a payment reminder now, as written in the reminder dialog. The timeline records it, and
 * the daily reminders count it, so the customer doesn't get a second one the same day.
 */
export async function sendReminderNow(
  ctx: InvoicingContext,
  id: string,
  input: unknown,
): Promise<InvoicingResult<{ to: string[] }>> {
  if (!validId(id)) return gone;
  const parsed = sendDocumentSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const loaded = await loadForEmail(ctx, id);
  if (!loaded) return gone;
  const { doc } = loaded;
  const blocked = reminderBlocked(doc);
  if (blocked) return fail(blocked);
  const v = parsed.data;
  const step = reminderStepFor(ctx, doc);
  const me = isSystemContext(ctx) ? null : ctx.session.user.email;
  const sent = await deliver(ctx, loaded, {
    emailKind: step.emailKind,
    to: v.to,
    cc: v.cc,
    bcc: v.copyMe && me && !v.to.includes(me) ? [me] : [],
    subject: v.subject,
    message: v.message,
    attachPdf: v.attachPdf,
    attachmentIds: v.attachmentIds,
  });
  if (!sent.ok) return sent;
  await inOrg(ctx, async (tx) => {
    await markReminded(tx, { documentId: id });
    await addDocumentEvent(tx, {
      orgId: ctx.org.id,
      documentId: id,
      type: "reminded",
      userId: actor(ctx).userId,
      data: { day: step.day, to: v.to, cc: v.cc, manual: true, pdf: sent.attached },
    });
    await logged(tx, ctx, "invoicing.reminder_sent", id, {
      number: doc.numberText,
      day: step.day,
      to: v.to,
      manual: true,
    });
  });
  productEvent(ctx, "reminder_sent", { kind: doc.kind, manual: true });
  return { ok: true, to: v.to };
}

/** For agents: the customer's email and the company's reminder words unless given. */
export async function sendReminderForAgent(
  ctx: InvoicingContext,
  id: string,
  input: { to?: string[]; cc?: string[]; subject?: string; message?: string; attachPdf?: boolean },
): Promise<InvoicingResult<{ to: string[] }>> {
  const defaults = await reminderDefaults(ctx, id);
  if (!defaults) {
    const doc = validId(id) ? await inOrg(ctx, (tx) => getDocument(tx, id)) : null;
    if (!doc) return gone;
    const blocked = reminderBlocked(doc);
    return fail(
      blocked === "Issue it first, then send a reminder."
        ? "Issue it first (issue_document), then send a reminder."
        : (blocked ?? "This document can't be chased."),
    );
  }
  const to = input.to?.length ? input.to : defaults.to;
  if (to.length === 0) {
    return fail(
      "The customer has no email address. Pass `to` with the address to send it to.",
      "to",
    );
  }
  return sendReminderNow(ctx, id, {
    to,
    cc: input.cc ?? [],
    subject: input.subject?.trim() || defaults.subject,
    message: input.message?.trim() || defaults.message,
    attachPdf: input.attachPdf ?? true,
    copyMe: false,
  });
}

// ---------------------------------------------------------------------------------------------
// Late fees (Pro)

/**
 * Adds a late fee to an overdue invoice as its own debit note ("Late fee on INV-0012"), issued at
 * once (posted to receivables and income) and emailed to the customer when they have an address.
 * The invoice itself never changes: issued documents and their entries are immutable.
 */
export async function addLateFee(
  ctx: InvoicingContext,
  invoiceId: string,
  fee: { amount: string; number: number; rule: LateFeeRule },
): Promise<InvoicingResult<{ id: string | null }>> {
  const on = today(ctx);
  const invoice = await inOrg(ctx, (tx) => getDocument(tx, invoiceId));
  if (!invoice) return gone;
  const values = documentInputSchema.safeParse({
    kind: "debit_note",
    contactId: invoice.contactId,
    currency: invoice.currency,
    issueDate: on,
    terms: "due_on_receipt",
    taxMode: "exclusive",
    title: "Late fee",
    reference: invoice.numberText,
    notes: `Late fee on ${invoice.numberText ?? "an overdue invoice"}: ${lateFeeSummary(fee.rule, invoice.currency)}.`,
    // The invoice's look: its built-in or custom template (late fees are Pro, like templates).
    builtinTemplate: invoice.builtinTemplate,
    templateId: invoice.templateId,
    lines: [
      {
        type: "service",
        description:
          `Late fee on invoice ${invoice.numberText ?? ""}${fee.number > 1 ? ` (${fee.number})` : ""}`.trim(),
        quantity: "1",
        unitPrice: fee.amount,
        taxRateIds: [],
      },
    ],
  });
  if (!values.success) return invalid(values.error);

  // Claim this fee first (committed on its own), so a run that overlaps skips it. Anything that
  // goes wrong below deletes the draft and frees the claim for the next run.
  const claim = { invoiceId, feeNumber: fee.number };
  const claimed = await inOrg(ctx, (tx) =>
    claimLateFee(tx, { orgId: ctx.org.id, ...claim, feeOn: on }),
  );
  if (!claimed) return { ok: true, id: null };
  let draftId: string | null = null;
  const release = async () => {
    await inOrg(ctx, async (tx) => {
      if (draftId) {
        const row = await getDocumentRow(tx, draftId);
        if (row?.status === "draft") await deleteDraftDocument(tx, draftId);
      }
      await releaseLateFee(tx, claim);
    });
  };
  let issued: { numberText: string };
  try {
    const saved = await saveDocumentDraft(ctx, values.data, undefined, {
      source: "late_fee",
      relatedDocumentId: invoiceId,
    });
    if (!saved.ok) {
      await release();
      return saved;
    }
    draftId = saved.id;
    const result = await issueDocumentNow(ctx, saved.id, {});
    if (!result.ok) {
      await release();
      return result;
    }
    issued = result;
  } catch (error) {
    await release().catch((e) =>
      logWarn("invoicing.late_fee_release_failed", { documentId: invoiceId, problem: String(e) }),
    );
    throw error;
  }
  const debitNoteId = draftId;
  await inOrg(ctx, async (tx) => {
    await completeLateFee(tx, { ...claim, debitNoteId });
    await addDocumentEvent(tx, {
      orgId: ctx.org.id,
      documentId: invoiceId,
      type: "late_fee",
      userId: actor(ctx).userId,
      data: {
        on,
        amount: fee.amount,
        number: fee.number,
        debitNote: issued.numberText,
        documentId: debitNoteId,
      },
    });
    await logged(tx, ctx, "invoicing.late_fee_added", invoiceId, {
      number: invoice.numberText,
      amount: fee.amount,
      debitNote: issued.numberText,
    });
  });
  if (invoice.contact?.email) {
    const defaults = await sendDefaults(ctx, debitNoteId);
    if (defaults) {
      const sent = await sendDocumentEmail(ctx, debitNoteId, { ...defaults, copyMe: false });
      if (!sent.ok)
        logWarn("invoicing.late_fee_email_failed", {
          documentId: debitNoteId,
          problem: sent.message,
        });
    }
  }
  return { ok: true, id: debitNoteId };
}

// ---------------------------------------------------------------------------------------------
// Recurring

/** The fields of a document a schedule copies each time (not its kind, customer or dates). */
function blueprintOf(values: Partial<DocumentValues>): Record<string, unknown> {
  const {
    kind: _kind,
    contactId: _contact,
    issueDate: _issue,
    dueDate: _due,
    expiryDate: _expiry,
    ...rest
  } = values as DocumentValues;
  return rest as Record<string, unknown>;
}

/**
 * The invoice a schedule makes on `on`. Lines marked "first invoice only" (a setup fee, say) go
 * on its first invoice and are left off the rest (`first` false).
 */
function invoiceFromBlueprint(
  profile: Pick<RecurringProfileRow, "blueprint" | "contactId">,
  on: string,
  fallbackCurrency: string,
  first = false,
) {
  const b = profile.blueprint as Partial<DocumentValues>;
  return documentInputSchema.safeParse({
    ...b,
    kind: "invoice",
    contactId: profile.contactId,
    currency: b.currency ?? fallbackCurrency,
    issueDate: on,
    dueDate: null,
    expiryDate: null,
    terms: b.terms ?? "net_30",
    lines: scheduleLines(b.lines ?? [], first),
  });
}

/**
 * What each invoice of a schedule comes to (its total, with tax), in its currency: the amount a
 * subscriber agrees to pay each time. It can differ from the invoice they subscribe on, which may
 * carry a one-off charge such as a setup fee. Null when the blueprint can't be read.
 */
export async function scheduleAmount(
  ctx: InvoicingContext,
  profile: Pick<RecurringProfileRow, "blueprint" | "contactId" | "startsOn">,
): Promise<{ total: string; currency: string } | null> {
  const parsed = invoiceFromBlueprint(profile, profile.startsOn, ctx.profile.baseCurrency);
  if (!parsed.success) return null;
  const v = parsed.data;
  try {
    const totals = await inOrg(ctx, (tx) =>
      computeDocumentTotals(
        tx,
        {
          currency: v.currency,
          taxMode: v.taxMode,
          discount: v.discount,
          shipping: v.shipping,
          shippingTaxRateIds: v.shippingTaxRateIds,
          lines: v.lines,
        },
        { allowArchived: true },
      ),
    );
    return { total: totals.total, currency: v.currency };
  } catch {
    return null;
  }
}

export type RecurringRow = RecurringProfileRow & {
  contactName: string | null;
  /** The next few run dates (empty when it has ended). */
  preview: string[];
  runs: number;
  lastInvoice: { id: string; numberText: string | null; total: string; currency: string } | null;
  /** The currency and line count of what it makes. */
  currency: string;
  lineCount: number;
};

/** Every schedule, soonest first, with what the list shows. */
export async function listRecurring(ctx: InvoicingContext): Promise<RecurringRow[]> {
  return inOrg(ctx, async (tx) => {
    const [profiles, counts, last, customers] = await Promise.all([
      listRecurringProfiles(tx),
      recurringRunCounts(tx),
      recurringLastInvoices(tx),
      customerParties(tx),
    ]);
    return profiles.map((p) => {
      const b = p.blueprint as Partial<DocumentValues>;
      return {
        ...p,
        contactName: customers.find((c) => c.id === p.contactId)?.name ?? null,
        preview:
          p.status === "ended" || !p.nextOn ? [] : recurringPreview(scheduleOf(p), p.nextOn, 3),
        runs: counts.get(p.id) ?? 0,
        lastInvoice: last.get(p.id) ?? null,
        currency: b.currency ?? ctx.profile.baseCurrency,
        lineCount: Array.isArray(b.lines) ? b.lines.length : 0,
      };
    });
  });
}

/** Creates a schedule, or changes one (`id`). */
export async function saveRecurring(
  ctx: InvoicingContext,
  input: unknown,
  id?: string | null,
): Promise<InvoicingResult<{ id: string; nextOn: string | null; preview: string[] }>> {
  if (id && !validId(id)) return fail("That schedule wasn't found.");
  const parsed = recurringInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;
  try {
    const row = await inOrg(ctx, async (tx) => {
      const contact = await getContact(tx, v.contactId);
      if (!contact) throw new InvoicingError("That customer wasn't found.", "contactId");
      const current = id ? await getRecurringProfile(tx, id) : null;
      if (id && !current) throw new InvoicingError("That schedule wasn't found.");

      let blueprint: Record<string, unknown> | null = current?.blueprint ?? null;
      if (v.sourceDocumentId) {
        const copy = await copyOf(tx, ctx, v.sourceDocumentId, "invoice");
        if (!copy) throw new InvoicingError("That document wasn't found.", "sourceDocumentId");
        blueprint = blueprintOf(copy.values);
      } else if (v.presetId) {
        const preset = (await listPresets(tx)).find((p) => p.id === v.presetId);
        if (!preset) throw new InvoicingError("That preset wasn't found.", "presetId");
        blueprint = blueprintOf(preset.data as Partial<DocumentValues>);
      }
      if (!blueprint) {
        throw new InvoicingError("Choose an invoice or preset to repeat.", "sourceDocumentId");
      }
      const check = invoiceFromBlueprint(
        { blueprint, contactId: v.contactId },
        v.startsOn,
        ctx.profile.baseCurrency,
      );
      if (!check.success) {
        throw new InvoicingError(
          "That invoice can't be repeated as it is. Open it, fix it, and try again.",
          "sourceDocumentId",
        );
      }
      if (!check.data.lines.length) {
        throw new InvoicingError(
          (blueprint.lines as unknown[] | undefined)?.length
            ? "Every line is set to go on the first invoice only. Let at least one line repeat."
            : "The invoice to repeat has no lines.",
          "sourceDocumentId",
        );
      }

      // A subscription takes card payments: Stripe has to be connected and taking them.
      if (v.collection === "subscription") {
        const settings = await getInvoicingSettings(tx);
        if (!settings?.stripeAccountId || settings.stripeAccountStatus !== "active") {
          throw new InvoicingError(
            "Subscriptions are paid by card. Connect Stripe in Invoicing → Settings → Payments first.",
            "collection",
          );
        }
      }
      // What a subscribed customer agreed to can't be made stricter behind their back.
      if (
        current?.collection === "subscription" &&
        current.subscriptionStatus === "active" &&
        current.cancelPolicy === "anytime" &&
        v.collection === "subscription" &&
        v.cancelPolicy === "end_of_term"
      ) {
        throw new InvoicingError(
          "The customer subscribed on terms that let them cancel any time. To change that, start a new schedule they can agree to.",
          "cancelPolicy",
        );
      }
      const subscriptionStatus =
        v.collection === "invoice"
          ? null
          : current?.collection === "subscription" && current.subscriptionStatus
            ? current.subscriptionStatus === "cancelled"
              ? "pending"
              : (current.subscriptionStatus as "pending" | "active")
            : "pending";

      // Started from an open invoice: that invoice is the first, so the schedule starts on its
      // date and its next run is the one after (never earlier than today).
      const first =
        v.firstInvoice && !id && v.sourceDocumentId
          ? await getDocumentRow(tx, v.sourceDocumentId)
          : null;
      if (v.firstInvoice && !id) {
        if (
          first?.kind !== "invoice" ||
          !isOpen(first.status as never) ||
          parseDecimal(String(first.amountPaid)) !== 0n ||
          first.recurringProfileId ||
          first.contactId !== v.contactId
        ) {
          throw new InvoicingError(
            "That invoice can't start the subscription: it needs to be issued, unpaid, for this customer and in no other schedule.",
            "sourceDocumentId",
          );
        }
      }
      const startsOn = first ? first.issueDate : v.startsOn;
      const schedule = {
        startsOn,
        frequency: v.frequency as RecurringFrequency,
        every: v.every,
      };
      const ran = current ? await recurringRuns(tx, current.id) : first ? 1 : 0;
      const remaining = v.end === "after" && v.count ? Math.max(0, v.count - ran) : null;
      const endsOn = v.end === "on" ? (v.endsOn ?? null) : null;
      let nextOn: string | null = firstRecurringOn(schedule, today(ctx));
      if (first) {
        const after = recurringPreview(
          { ...schedule, endsOn: null, remaining: null },
          first.issueDate,
          2,
        )[1] as string;
        nextOn = nextOn > first.issueDate && nextOn > after ? nextOn : after;
      }
      if (current?.lastRunAt && current.nextOn && current.nextOn > nextOn) nextOn = current.nextOn;
      if ((endsOn && nextOn > endsOn) || remaining === 0) nextOn = null;

      const saved = await saveRecurringProfile(tx, {
        ...actor(ctx),
        id: id ?? null,
        profile: {
          name: v.name,
          contactId: v.contactId,
          blueprint,
          frequency: v.frequency,
          every: v.every,
          startsOn,
          nextOn,
          endsOn,
          remaining,
          autoSend: v.autoSend,
          collection: v.collection,
          cancelPolicy: v.cancelPolicy,
          subscriptionStatus,
        },
      });
      await audit(tx, {
        orgId: ctx.org.id,
        actorUserId: actor(ctx).userId,
        action: id ? "invoicing.recurring_updated" : "invoicing.recurring_created",
        entityType: "recurring_profile",
        entityId: saved.id,
        after: {
          name: saved.name,
          frequency: saved.frequency,
          every: saved.every,
          startsOn: saved.startsOn,
          nextOn: saved.nextOn,
          endsOn: saved.endsOn,
          remaining: saved.remaining,
          autoSend: saved.autoSend,
          collection: saved.collection,
          cancelPolicy: saved.cancelPolicy,
          firstDocumentId: first?.id ?? null,
        },
      });
      if (first) {
        const linked = await linkDocumentToRecurring(tx, {
          documentId: first.id,
          profileId: saved.id,
          subscription:
            saved.collection === "subscription"
              ? { frequency: saved.frequency, every: saved.every }
              : null,
        });
        if (!linked) {
          throw new InvoicingError(
            "That invoice is already part of another schedule.",
            "sourceDocumentId",
          );
        }
        await addDocumentEvent(tx, {
          orgId: ctx.org.id,
          documentId: first.id,
          type: "subscription_first",
          userId: actor(ctx).userId,
          data: { name: saved.name },
        });
      }
      return saved;
    });
    return {
      ok: true,
      id: row.id,
      nextOn: row.nextOn,
      preview: recurringPreview(scheduleOf(row), row.nextOn),
    };
  } catch (error) {
    return friendly(error);
  }
}

/**
 * An invoice was just issued with "Repeat this invoice": makes the schedule with it as the
 * first invoice, named after the customer and how often. If it can't (no customer, card
 * payments not connected…), the invoice stays issued and the reason comes back to show.
 */
export async function startScheduleFromIssued(
  ctx: InvoicingContext,
  documentId: string,
  repeat: DocumentRepeat,
): Promise<RepeatOutcome> {
  const doc = await inOrg(ctx, (tx) => getDocumentRow(tx, documentId));
  if (!doc?.contactId) {
    return { ok: false, message: "It couldn't repeat: the invoice has no customer." };
  }
  const contact = await inOrg(ctx, (tx) => getContact(tx, doc.contactId as string));
  const cadence = recurringLabel(repeat.frequency, repeat.every).toLowerCase();
  const result = await saveRecurring(ctx, {
    name: `${contact?.name ?? "Customer"}, ${cadence}`.slice(0, 120),
    contactId: doc.contactId,
    sourceDocumentId: doc.id,
    presetId: null,
    frequency: repeat.frequency,
    every: repeat.every,
    startsOn: doc.issueDate,
    end: repeat.end,
    count: repeat.end === "after" ? repeat.count : null,
    endsOn: repeat.end === "on" ? repeat.endsOn : null,
    autoSend: true,
    collection: repeat.collection,
    cancelPolicy: repeat.cancelPolicy,
    firstInvoice: true,
  });
  if (!result.ok) {
    return {
      ok: false,
      message: `It was issued, but couldn't be set to repeat: ${result.message}`,
    };
  }
  return { ok: true, id: result.id, collection: repeat.collection, nextOn: result.nextOn };
}

async function recurringRuns(tx: Transaction, id: string): Promise<number> {
  return (await recurringRunCounts(tx)).get(id) ?? 0;
}

export function scheduleOf(row: RecurringProfileRow) {
  return {
    startsOn: row.startsOn,
    frequency: row.frequency as RecurringFrequency,
    every: row.every,
    endsOn: row.endsOn,
    remaining: row.remaining,
  };
}

/** Pauses, resumes or deletes a schedule. Resuming skips runs missed while paused. */
export async function setRecurringState(
  ctx: InvoicingContext,
  id: string,
  state: "pause" | "resume" | "delete",
): Promise<InvoicingResult<{ nextOn: string | null }>> {
  if (!validId(id)) return fail("That schedule wasn't found.");
  try {
    const nextOn = await inOrg(ctx, async (tx) => {
      const current = await getRecurringProfile(tx, id);
      if (!current) throw new InvoicingError("That schedule wasn't found.");
      let next: string | null = current.nextOn;
      if (state === "delete") {
        if (current.collection === "subscription" && current.subscriptionStatus === "active") {
          // A running subscription is cancelled, never deleted: what the customer agreed to stays.
          await cancelSubscription(tx, { id, by: "company" });
        } else {
          await deleteRecurringProfile(tx, id);
        }
        next = null;
      } else if (state === "pause") {
        if (current.status !== "active") throw new InvoicingError("It isn't running.");
        await setRecurringStatus(tx, id, { status: "paused" });
      } else {
        if (current.status !== "paused") throw new InvoicingError("It isn't paused.");
        const from = firstRecurringOn(scheduleOf(current), today(ctx));
        next = current.nextOn && current.nextOn >= today(ctx) ? current.nextOn : from;
        const ended = (current.endsOn && next > current.endsOn) || current.remaining === 0;
        await setRecurringStatus(tx, id, {
          status: ended ? "ended" : "active",
          nextOn: ended ? null : next,
        });
        if (ended) next = null;
      }
      await audit(tx, {
        orgId: ctx.org.id,
        actorUserId: actor(ctx).userId,
        action: `invoicing.recurring_${state === "pause" ? "paused" : state === "resume" ? "resumed" : "deleted"}`,
        entityType: "recurring_profile",
        entityId: id,
        before: { name: current.name, status: current.status, nextOn: current.nextOn },
      });
      return next;
    });
    return { ok: true, nextOn };
  } catch (error) {
    return friendly(error);
  }
}

/**
 * Makes a schedule's invoice for `on`: claims the run (so it's made once), saves the invoice,
 * issues it (numbered and posted) and emails it when the schedule sends automatically. A run
 * whose invoice couldn't even be saved is put back to try again next time; one saved but not
 * issued stays as a draft for someone to finish.
 */
export async function runRecurringProfile(
  ctx: InvoicingContext,
  profile: RecurringProfileRow,
): Promise<{
  status: "made" | "sent" | "draft" | "skipped" | "failed";
  documentId?: string;
  problem?: string;
}> {
  const on = profile.nextOn;
  if (!on || profile.status !== "active") return { status: "skipped" };
  const next = advanceRecurring(scheduleOf(profile), on);
  const claimed = await inOrg(ctx, (tx) =>
    claimRecurringRun(tx, { id: profile.id, ranOn: on, ...next }),
  );
  if (!claimed) return { status: "skipped" };

  // Its first invoice (nothing made for it yet) also carries the "first invoice only" lines. A
  // subscription started on an invoice counts that one, so it never gets them twice.
  const first = (await inOrg(ctx, (tx) => recurringRuns(tx, profile.id))) === 0;
  const values = invoiceFromBlueprint(profile, on, ctx.profile.baseCurrency, first);
  const saved = values.success
    ? await saveDocumentDraft(ctx, withoutLapsedPro(ctx, values.data), undefined, {
        source: "recurring",
        recurringProfileId: profile.id,
        data: {
          recurring: { profileId: profile.id, on },
          // A subscription's invoice prints its price per period ("CA$50.00 / year").
          ...(profile.collection === "subscription"
            ? { subscription: { frequency: profile.frequency, every: profile.every } }
            : {}),
        },
      })
    : invalid(values.error);
  if (!saved.ok) {
    await inOrg(ctx, (tx) =>
      releaseRecurringRun(tx, {
        id: profile.id,
        ranOn: on,
        remaining: profile.remaining,
        claimedNextOn: next.nextOn,
      }),
    );
    return { status: "failed", problem: saved.message };
  }
  const issued = await issueDocumentNow(ctx, saved.id, {});
  if (!issued.ok) {
    await inOrg(ctx, (tx) =>
      addDocumentEvent(tx, {
        orgId: ctx.org.id,
        documentId: saved.id,
        type: "recurring_held",
        data: { reason: issued.message },
      }),
    );
    return { status: "draft", documentId: saved.id, problem: issued.message };
  }
  // A subscription: the saved card pays it now and the customer gets a receipt instead of the
  // invoice. If the card doesn't go through, the invoice goes out to be paid by hand (even when
  // the schedule keeps invoices for the company to send, so the customer knows).
  const charged =
    profile.collection === "subscription"
      ? await chargeSubscriptionInvoice(ctx, profile, saved.id)
      : null;
  if (charged?.status === "charged") return { status: "made", documentId: saved.id };
  if (!profile.autoSend && charged?.status !== "failed") {
    return { status: "made", documentId: saved.id };
  }
  const defaults = await sendDefaults(ctx, saved.id);
  if (!defaults?.to.length) return { status: "made", documentId: saved.id, problem: "no email" };
  const sent = await sendDocumentEmail(ctx, saved.id, { ...defaults, copyMe: false });
  return sent.ok
    ? { status: "sent", documentId: saved.id }
    : { status: "made", documentId: saved.id, problem: sent.message };
}

/** For agents: a schedule from an existing invoice, by its id. */
export async function createRecurringForAgent(
  ctx: InvoicingContext,
  input: {
    documentId: string;
    name?: string;
    frequency: RecurringFrequency;
    every?: number;
    startsOn?: string;
    endAfter?: number;
    endsOn?: string;
    autoSend?: boolean;
    subscription?: boolean;
    cancelPolicy?: "anytime" | "end_of_term";
    startWithInvoice?: boolean;
  },
): Promise<InvoicingResult<{ id: string; nextOn: string | null; preview: string[] }>> {
  if (!validId(input.documentId)) return fail("That document wasn't found.", "documentId");
  const doc = await inOrg(ctx, (tx) => getDocument(tx, input.documentId));
  if (!doc) return fail("That document wasn't found.", "documentId");
  if (!doc.contactId) {
    return fail("That document has no customer. Add one, then repeat it.", "documentId");
  }
  const body: RecurringInput = {
    name: input.name ?? `${doc.contact?.name ?? "Customer"}: ${doc.numberText ?? "invoice"}`,
    contactId: doc.contactId,
    sourceDocumentId: doc.id,
    frequency: input.frequency,
    every: input.every ?? 1,
    startsOn: input.startsOn ?? today(ctx),
    end: input.endAfter ? "after" : input.endsOn ? "on" : "never",
    count: input.endAfter ?? null,
    endsOn: input.endsOn ?? null,
    autoSend: input.autoSend ?? true,
    collection: input.subscription ? "subscription" : "invoice",
    cancelPolicy: input.cancelPolicy ?? "anytime",
    firstInvoice: Boolean(input.subscription && input.startWithInvoice),
  };
  return saveRecurring(ctx, body);
}

// ---------------------------------------------------------------------------------------------
// Statements

export type StatementResult = {
  statement: CustomerStatement;
  customer: { id: string; name: string; contactName: string | null; email: string | null };
  currencies: string[];
  html: string;
};

/** A customer's statement for a period, worked out and printed as HTML. */
export async function customerStatement(
  ctx: InvoicingContext,
  input: unknown,
): Promise<InvoicingResult<StatementResult>> {
  const parsed = statementInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;
  const loaded = await inOrg(ctx, async (tx) => {
    const contact = await getContact(tx, v.contactId);
    if (!contact) return null;
    const currencies = await customerCurrencies(tx, v.contactId);
    const currency = v.currency ?? currencies[0] ?? ctx.profile.baseCurrency;
    const [entries, brand, seller, settings] = await Promise.all([
      statementEntries(tx, { contactId: v.contactId, currency, to: v.to }),
      loadDocumentBrand(tx),
      sellerOf(tx, ctx.profile),
      getInvoicingSettings(tx),
    ]);
    return { contact, currencies, currency, entries, brand, seller, settings };
  });
  if (!loaded) return fail("That customer wasn't found.", "contactId");
  const statement = buildStatement({
    from: v.from,
    to: v.to,
    currency: loaded.currency,
    ...loaded.entries,
  });
  const rbrand = renderBrandOf(loaded.brand, "pdf");
  const html = renderStatementHtml({
    statement,
    seller: {
      name: loaded.seller.seller.tradeName || loaded.seller.seller.legalName || ctx.org.name,
      address: loaded.seller.seller.address,
      taxNumber: loaded.seller.seller.taxNumber,
    },
    customer: {
      name: loaded.contact.name,
      contactName: loaded.contact.contactName,
      address: loaded.contact.address,
      email: loaded.contact.email,
      taxNumber: loaded.contact.taxNumber,
    },
    accentColor: rbrand.accentColor,
    logoUrl: rbrand.logoUrl,
    badge: showsBadge(ctx, loaded.settings),
  });
  return {
    ok: true,
    statement,
    customer: {
      id: loaded.contact.id,
      name: loaded.contact.name,
      contactName: loaded.contact.contactName,
      email: loaded.contact.email,
    },
    currencies: loaded.currencies,
    html,
  };
}

/** The statement printed to PDF. */
export async function customerStatementPdf(
  ctx: InvoicingContext,
  input: unknown,
): Promise<InvoicingResult<{ bytes: Uint8Array; fileName: string; result: StatementResult }>> {
  const result = await customerStatement(ctx, input);
  if (!result.ok) return result;
  const { ok: _ok, ...data } = result;
  const bytes = await renderPdf(data.html, { title: `Statement ${data.customer.name}` });
  const safe = data.customer.name.replace(/[^\w .-]+/g, "-").trim() || "customer";
  return {
    ok: true,
    bytes,
    fileName: `Statement ${safe} ${data.statement.to}.pdf`,
    result: data,
  };
}

/** Emails a customer their statement as a PDF. */
export async function sendCustomerStatement(
  ctx: InvoicingContext,
  input: unknown,
  send: unknown,
): Promise<InvoicingResult<{ to: string[] }>> {
  const parsedSend = sendStatementSchema.safeParse(send);
  if (!parsedSend.success) return invalid(parsedSend.error);
  let pdf: Awaited<ReturnType<typeof customerStatementPdf>>;
  try {
    pdf = await customerStatementPdf(ctx, input);
  } catch (error) {
    logWarn("invoicing.statement_pdf_failed", {}, error);
    return fail("The statement's PDF couldn't be made just now. Try again in a moment.");
  }
  if (!pdf.ok) return pdf;
  const { statement, customer } = pdf.result;
  const loaded = await inOrg(ctx, async (tx) => ({
    settings: await getInvoicingSettings(tx),
    brand: await loadDocumentBrand(tx),
    seller: await sellerOf(tx, ctx.profile),
  }));
  const name = loaded.seller.seller.tradeName || loaded.seller.seller.legalName || ctx.org.name;
  const amount = formatMoneyText(statement.due, statement.currency);
  const text = invoicingEmailText(
    "statement",
    {
      customer: customer.name,
      contact: customer.contactName || customer.name,
      company: name,
      amount,
    },
    customEmails(ctx, loaded.settings),
  );
  const { company, attachments } = emailBrandOf(loaded.brand, name);
  attachments.push({ filename: pdf.fileName, content: pdf.bytes, contentType: "application/pdf" });
  const props: DocumentEmailProps = {
    company,
    message: parsedSend.data.message ?? text.body,
    documentLabel: "Statement",
    summary: {
      label: "Balance due",
      amount,
      rows: [
        {
          label: "Period",
          value: `${formatDocumentDate(statement.from)} – ${formatDocumentDate(statement.to)}`,
        },
      ],
    },
    url: null,
    cta: "",
    pdfAttached: true,
    badge: showsBadge(ctx, loaded.settings),
    replyTo: loaded.settings?.sellerEmail ?? null,
  };
  try {
    await sendEmail({
      to: parsedSend.data.to,
      subject: text.subject,
      react: createElement(InvoicingEmailSet.statement, props),
      fromName: `${name} via Bookalyze`,
      ...(loaded.settings?.sellerEmail ? { replyTo: loaded.settings.sellerEmail } : {}),
      attachments,
    });
  } catch (error) {
    logError("invoicing.statement_email_failed", error, {});
    return fail("The email couldn't be sent. Check the addresses and try again.");
  }
  await inOrg(ctx, (tx) =>
    audit(tx, {
      orgId: ctx.org.id,
      actorUserId: actor(ctx).userId,
      action: "invoicing.statement_emailed",
      entityType: "contact",
      entityId: customer.id,
      after: {
        to: parsedSend.data.to,
        from: statement.from,
        toDate: statement.to,
        due: statement.due,
      },
    }),
  );
  return { ok: true, to: parsedSend.data.to };
}

/** A statement's default period: the start of last month to today. */
export function defaultStatementPeriod(on: string): { from: string; to: string } {
  const [y, m] = on.split("-").map(Number) as [number, number];
  const start = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 10);
  return { from: start, to: on };
}

// ---------------------------------------------------------------------------------------------
// Settings → Sending (admins)

/**
 * Saves reminders, late fees, saved emails and "send me a copy". The reminder schedule, late fees
 * and saved emails are Invoicing Pro; free invoicing can turn reminders on or off.
 */
export async function saveSendingSettings(
  ctx: InvoicingContext,
  input: unknown,
): Promise<InvoicingResult> {
  if (!isOrgAdmin(ctx)) {
    return fail("Only the company's owners and admins can change invoicing settings.");
  }
  const parsed = sendingSettingsSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;
  const customEmailsOn = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customEmails);
  const lateFeesOn = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.lateFees);
  const defaultDays = [-3, 1, 7, 14];
  const days = [...new Set(v.reminderDays)].sort((a, b) => a - b);
  if (!customEmailsOn && days.join() !== defaultDays.join()) {
    return needsPro(ctx, "Your own reminder schedule", "reminderDays");
  }
  const templates = Object.fromEntries(
    Object.entries(v.emailTemplates).filter(([, t]) => t.subject || t.body),
  );
  if (!customEmailsOn && Object.keys(templates).length > 0) {
    return needsPro(ctx, "Your own emails", "emailTemplates");
  }
  if (!lateFeesOn && v.lateFee) return needsPro(ctx, "Late fees", "lateFee");
  if (!customEmailsOn && v.reminderRepeatDays) {
    return needsPro(ctx, "Reminders until it's paid", "reminderRepeatDays");
  }
  try {
    await inOrg(ctx, async (tx) => {
      // Without Pro the form sends the usual days; a schedule set while on Pro is kept for later.
      const stored = customEmailsOn ? null : (await getInvoicingSettings(tx))?.reminders;
      const storedDays = stored?.days ?? null;
      await saveInvoicingSettings(tx, {
        orgId: ctx.org.id,
        userId: actor(ctx).userId,
        patch: {
          reminders: {
            enabled: v.remindersEnabled,
            days: storedDays ?? (days.length ? days : defaultDays),
            repeatDays: customEmailsOn ? v.reminderRepeatDays : (stored?.repeatDays ?? null),
          },
          copyMe: v.copyMe,
          ...(lateFeesOn ? { lateFee: v.lateFee } : {}),
          ...(customEmailsOn ? { emailTemplates: templates } : {}),
        },
      });
      await audit(tx, {
        orgId: ctx.org.id,
        actorUserId: actor(ctx).userId,
        action: "invoicing.sending_settings_updated",
        entityType: "invoicing_settings",
        entityId: ctx.org.id,
        after: {
          remindersEnabled: v.remindersEnabled,
          reminderDays: days,
          reminderRepeatDays: v.reminderRepeatDays,
          copyMe: v.copyMe,
          lateFee: v.lateFee,
          emailTemplates: Object.keys(templates),
        },
      });
    });
    return { ok: true };
  } catch (error) {
    return friendly(error);
  }
}
