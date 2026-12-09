import "server-only";
import { randomUUID } from "node:crypto";
import { checkEarlyDiscount, INVOICING_PRO_FEATURES } from "@bookalyze/core";
import {
  addDocumentAttachment,
  type BankDeposit,
  DOCUMENT_ATTACHMENT_LIMITS,
  type DocumentAttachmentRow,
  type DocumentDepositCandidate,
  depositInvoiceSuggestions,
  documentDepositCandidates,
  getDocumentAttachment,
  getDocumentRow,
  type InvoiceSuggestion,
  InvoicingError,
  invoicesForDeposit,
  LedgerError,
  listDocumentAttachments,
  matchDepositToDocument,
  type RefundOptions,
  recordDocumentRefund,
  refundOptions,
  removeDocumentAttachment,
  saveInvoicingSettings,
  setDocumentAttachmentHosted,
  settleRestAsBankFees,
} from "@bookalyze/db";
import { z } from "zod";
import { earlyDiscountSettingsSchema, refundInputSchema } from "@/lib/validation/invoicing";
import { inOrg } from "./accounting";
import { audit } from "./audit";
import type { EmailAttachment } from "./email";
import {
  actor,
  fail,
  friendly,
  gone,
  hasInvoicingPro,
  type InvoicingContext,
  type InvoicingResult,
  invalid,
  logged,
  needsPro,
  validId,
} from "./invoicing";
import { isOrgAdmin } from "./org";
import {
  attachmentKey,
  putStoredFile,
  readStoredFile,
  removeStoredFile,
  storageDriver,
} from "./storage";

/**
 * The money screens beside a document: refunds paid outside Stripe, bank deposits matched to
 * invoices (from either side), files attached to documents, and the company's early-payment
 * discount. Thin wrappers over `@bookalyze/db` that check input, log, and answer with
 * `InvoicingResult` like every other Invoicing write.
 */

// ---------------------------------------------------------------------------------------------
// Early-payment discount (Settings)

/** Saves the company's default early-payment discount (Invoicing Pro, admins). */
export async function saveEarlyDiscountSettings(
  ctx: InvoicingContext,
  input: unknown,
): Promise<InvoicingResult> {
  if (!isOrgAdmin(ctx)) return fail("Only the company's owners and admins can change this.");
  const parsed = earlyDiscountSettingsSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  let value: { percent: string; days: number } | null = null;
  if (parsed.data.enabled) {
    if (!hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.earlyDiscounts)) {
      return needsPro(ctx, "Early-payment discounts", "enabled");
    }
    const checked = checkEarlyDiscount({ percent: parsed.data.percent, days: parsed.data.days });
    if (!checked.ok) return fail(checked.message, checked.field);
    value = checked.terms;
  }
  try {
    await inOrg(ctx, async (tx) => {
      await saveInvoicingSettings(tx, {
        orgId: ctx.org.id,
        userId: ctx.session.user.id,
        patch: { earlyDiscount: value },
      });
      await audit(tx, {
        orgId: ctx.org.id,
        actorUserId: ctx.session.user.id,
        action: "invoicing.early_discount_updated",
        entityType: "invoicing_settings",
        entityId: ctx.org.id,
        after: { earlyDiscount: value },
      });
    });
    return { ok: true };
  } catch (error) {
    return friendly(error);
  }
}

// ---------------------------------------------------------------------------------------------
// Refunds outside Stripe

/** What can be refunded on a document: its payments, a credit note's credit, or why nothing. */
export async function loadRefundOptions(
  ctx: InvoicingContext,
  documentId: string,
): Promise<RefundOptions> {
  if (!validId(documentId)) return { kind: "none", reason: "This document no longer exists." };
  return inOrg(ctx, (tx) => refundOptions(tx, documentId));
}

/**
 * Records money paid back to the customer outside Stripe (a bank transfer, cash): Dr Accounts
 * receivable, Cr the bank account. A refunded payment owes again; credit paid out is used up.
 */
export async function recordRefund(
  ctx: InvoicingContext,
  documentId: string,
  input: unknown,
): Promise<InvoicingResult<{ status: string }>> {
  if (!validId(documentId)) return gone;
  const parsed = refundInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const status = await inOrg(ctx, async (tx) => {
      const result = await recordDocumentRefund(tx, {
        ...actor(ctx),
        documentId,
        paymentId: parsed.data.paymentId,
        amount: parsed.data.amount,
        paidOn: parsed.data.paidOn,
        accountId: parsed.data.accountId,
        method: parsed.data.method,
        reference: parsed.data.reference,
        notes: parsed.data.notes,
      });
      await logged(tx, ctx, "invoicing.refund_recorded", documentId, {
        amount: parsed.data.amount,
        paidOn: parsed.data.paidOn,
        method: parsed.data.method,
        accountId: parsed.data.accountId,
        paymentId: parsed.data.paymentId,
        journalEntryId: result.journalEntryId,
      });
      return result.status;
    });
    return { ok: true, status };
  } catch (error) {
    if (error instanceof LedgerError && error.code === "period_locked") {
      return fail("The books are closed for that date. Choose a later date.", "paidOn");
    }
    return friendly(error);
  }
}

// ---------------------------------------------------------------------------------------------
// Bank deposits matched to invoices

/** Bank deposits that could pay a document (exact fits; `anyAmount` adds part payments). */
export async function loadDepositCandidates(
  ctx: InvoicingContext,
  documentId: string,
  options: { anyAmount?: boolean } = {},
): Promise<DocumentDepositCandidate[]> {
  if (!validId(documentId)) return [];
  return inOrg(ctx, (tx) => documentDepositCandidates(tx, documentId, options));
}

/** Open invoices a deposit could pay, best fits first, for picking one from Banking. */
export async function loadInvoicesForDeposit(
  ctx: InvoicingContext,
  entryId: string,
): Promise<{ deposit: BankDeposit | null; invoices: InvoiceSuggestion[] }> {
  if (!validId(entryId)) return { deposit: null, invoices: [] };
  return inOrg(ctx, (tx) => invoicesForDeposit(tx, entryId));
}

/** Suggestions for a page of bank deposits (the Transactions list), keyed by entry. */
export async function loadDepositSuggestions(
  ctx: InvoicingContext,
  deposits: readonly Pick<
    BankDeposit,
    "entryId" | "amount" | "currency" | "date" | "description"
  >[],
): Promise<Map<string, InvoiceSuggestion[]>> {
  if (!deposits.length) return new Map();
  return inOrg(ctx, (tx) => depositInvoiceSuggestions(tx, deposits));
}

/**
 * Records a bank deposit as the payment on an open invoice. No second entry is posted: the
 * deposit's category moves to Accounts receivable. Removing the payment puts it back.
 */
export async function matchDeposit(
  ctx: InvoicingContext,
  documentId: string,
  entryId: string,
  /** The rest was taken by the banks: settle it as bank fees in this expense account too. */
  bankFeeAccountId?: string | null,
): Promise<
  InvoicingResult<{ status: string; earlyDiscount: string | null; bankFees: string | null }>
> {
  if (!validId(documentId)) return gone;
  if (!validId(entryId)) return fail("That deposit wasn't found.", "entryId");
  if (bankFeeAccountId && !validId(bankFeeAccountId)) {
    return fail("Choose the account for bank fees.", "accountId");
  }
  try {
    const result = await inOrg(ctx, async (tx) => {
      const matched = await matchDepositToDocument(tx, { ...actor(ctx), documentId, entryId });
      await logged(tx, ctx, "invoicing.deposit_matched", documentId, {
        entryId,
        journalEntryId: matched.journalEntryId,
        amount: matched.payment.amount,
        earlyDiscount: matched.earlyDiscount,
      });
      if (!bankFeeAccountId || matched.status === "paid") return { ...matched, bankFees: null };
      const fees = await settleRestAsBankFees(tx, {
        ...actor(ctx),
        documentId,
        accountId: bankFeeAccountId,
      });
      await logged(tx, ctx, "invoicing.bank_fees_settled", documentId, {
        amount: fees.amount,
        accountId: bankFeeAccountId,
        journalEntryId: fees.journalEntryId,
      });
      return { ...matched, status: fees.status, bankFees: fees.amount };
    });
    return {
      ok: true,
      status: result.status,
      earlyDiscount: result.earlyDiscount,
      bankFees: result.bankFees,
    };
  } catch (error) {
    if (error instanceof LedgerError && error.code === "period_locked") {
      return fail("The books are closed for that deposit's date.", "entryId");
    }
    return friendly(error);
  }
}

const bankFeesSchema = z.object({
  accountId: z.uuid({ error: "Choose the account for bank fees." }),
  paidOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-11-30.")
    .nullish(),
});

/**
 * Settles what's left on a part-paid invoice as bank fees (taken out of the payment on its way):
 * books it to the chosen expense account and marks the invoice paid.
 */
export async function settleBankFees(
  ctx: InvoicingContext,
  documentId: string,
  input: unknown,
): Promise<InvoicingResult<{ status: string; amount: string }>> {
  if (!validId(documentId)) return gone;
  const parsed = bankFeesSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const result = await inOrg(ctx, async (tx) => {
      const settled = await settleRestAsBankFees(tx, {
        ...actor(ctx),
        documentId,
        accountId: parsed.data.accountId,
        paidOn: parsed.data.paidOn ?? null,
      });
      await logged(tx, ctx, "invoicing.bank_fees_settled", documentId, {
        amount: settled.amount,
        accountId: parsed.data.accountId,
        journalEntryId: settled.journalEntryId,
      });
      return settled;
    });
    return { ok: true, status: result.status, amount: result.amount };
  } catch (error) {
    if (error instanceof LedgerError && error.code === "period_locked") {
      return fail("The books are closed for that date. Choose a later date.", "paidOn");
    }
    return friendly(error);
  }
}

// ---------------------------------------------------------------------------------------------
// Attachments

export const ATTACHMENT_TYPES = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
} as const;

export type AttachmentType = keyof typeof ATTACHMENT_TYPES;

/** What a file really is, from its first bytes (never the name or the browser's word). */
export function sniffAttachmentType(bytes: Uint8Array): AttachmentType | null {
  const b = (i: number) => bytes[i] ?? -1;
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (ascii(0, 5) === "%PDF-") return "application/pdf";
  if (b(0) === 0x89 && ascii(1, 4) === "PNG") return "image/png";
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return "image/jpeg";
  if (ascii(0, 4) === "GIF8") return "image/gif";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  return null;
}

export type AttachmentView = {
  id: string;
  name: string;
  contentType: string;
  sizeBytes: number;
  onHostedPage: boolean;
  createdAt: string;
  /** For members: opens it (add `?download=1` to save it). */
  url: string;
};

export function attachmentView(slug: string, row: DocumentAttachmentRow): AttachmentView {
  return {
    id: row.id,
    name: row.fileName,
    contentType: row.contentType,
    sizeBytes: row.sizeBytes,
    onHostedPage: row.onHostedPage,
    createdAt: row.createdAt.toISOString(),
    url: `/api/o/${slug}/invoicing/documents/${row.documentId}/attachments/${row.id}`,
  };
}

export async function loadAttachments(
  ctx: InvoicingContext,
  documentId: string,
): Promise<AttachmentView[]> {
  if (!validId(documentId)) return [];
  const rows = await inOrg(ctx, (tx) => listDocumentAttachments(tx, documentId));
  return rows.map((r) => attachmentView(ctx.org.slug, r));
}

export async function loadAttachment(
  ctx: InvoicingContext,
  documentId: string,
  id: string,
): Promise<DocumentAttachmentRow | null> {
  if (!validId(documentId) || !validId(id)) return null;
  const row = await inOrg(ctx, (tx) => getDocumentAttachment(tx, id));
  return row && row.documentId === documentId ? row : null;
}

/** "Contract (signed).pdf" kept readable, up to 200 characters, nothing that breaks a header. */
function cleanFileName(name: string, type: AttachmentType): string {
  const base = [...name]
    .map((c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 || '\\/"'.includes(c) ? " " : c))
    .join("")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
  const ext = ATTACHMENT_TYPES[type];
  if (!base) return `file.${ext}`;
  return /\.[a-z0-9]{2,5}$/i.test(base) ? base : `${base}.${ext}`;
}

/**
 * Stores a file on a document: a PDF or an image (PNG, JPEG, GIF, WebP) up to 4 MB, at most 10
 * per document. It shows on the customer's page unless turned off.
 */
export async function uploadAttachment(
  ctx: InvoicingContext,
  documentId: string,
  file: File | null,
): Promise<InvoicingResult<{ attachment: AttachmentView }>> {
  if (!validId(documentId)) return gone;
  if (!file || typeof file === "string" || file.size === 0) {
    return fail("Choose a file to attach.", "file");
  }
  if (file.size > DOCUMENT_ATTACHMENT_LIMITS.bytes) {
    return fail("Files can be up to 4 MB. Make it smaller and try again.", "file");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffAttachmentType(bytes);
  if (!type) return fail("Attach a PDF or an image (PNG, JPEG, GIF or WebP).", "file");
  if (storageDriver() === "none") {
    return fail("File uploads aren't set up on this server yet.", "file");
  }
  const head = await inOrg(ctx, (tx) => getDocumentRow(tx, documentId));
  if (!head) return gone;
  if (head.status === "void") return fail("A void document can't take new files.", "file");
  const id = randomUUID();
  const fileName = cleanFileName(file.name, type);
  const key = attachmentKey(ctx.org.id, id, fileName);
  await putStoredFile({ key, bytes, contentType: type });
  try {
    const row = await inOrg(ctx, async (tx) => {
      const saved = await addDocumentAttachment(tx, {
        orgId: ctx.org.id,
        userId: ctx.session.user.id,
        id,
        documentId,
        storageKey: key,
        fileName,
        contentType: type,
        sizeBytes: bytes.byteLength,
      });
      await logged(tx, ctx, "invoicing.attachment_added", documentId, {
        attachmentId: id,
        fileName,
        contentType: type,
        sizeBytes: bytes.byteLength,
      });
      return saved;
    });
    return { ok: true, attachment: attachmentView(ctx.org.slug, row) };
  } catch (error) {
    await removeStoredFile(key);
    if (error instanceof InvoicingError) return fail(error.message, error.field ?? "file");
    throw error;
  }
}

export async function removeAttachment(
  ctx: InvoicingContext,
  documentId: string,
  id: string,
): Promise<InvoicingResult> {
  if (!validId(documentId) || !validId(id)) return gone;
  const row = await inOrg(ctx, async (tx) => {
    const removed = await removeDocumentAttachment(tx, { documentId, id });
    if (removed) {
      await logged(tx, ctx, "invoicing.attachment_removed", documentId, undefined, {
        attachmentId: id,
        fileName: removed.fileName,
      });
    }
    return removed;
  });
  if (!row) return fail("That file wasn't found.");
  await removeStoredFile(row.storageKey);
  return { ok: true };
}

/** Shows or hides a file on the customer's page. */
export async function setAttachmentOnHostedPage(
  ctx: InvoicingContext,
  documentId: string,
  id: string,
  onHostedPage: boolean,
): Promise<InvoicingResult> {
  if (!validId(documentId) || !validId(id)) return gone;
  const row = await inOrg(ctx, async (tx) => {
    const updated = await setDocumentAttachmentHosted(tx, { documentId, id, onHostedPage });
    if (updated) {
      await logged(tx, ctx, "invoicing.attachment_updated", documentId, {
        attachmentId: id,
        onHostedPage,
      });
    }
    return updated;
  });
  return row ? { ok: true } : fail("That file wasn't found.");
}

/** All the files an email may carry together (Resend allows 40 MB; leave room for the PDF). */
const EMAIL_FILES_MAX_BYTES = 20 * 1024 * 1024;

/** The chosen files on a document, read from storage, to attach to its email. */
export async function emailAttachmentsFor(
  ctx: InvoicingContext,
  documentId: string,
  ids: readonly string[],
): Promise<{ ok: true; attachments: EmailAttachment[] } | { ok: false; message: string }> {
  const wanted = new Set(ids);
  const rows = (await inOrg(ctx, (tx) => listDocumentAttachments(tx, documentId))).filter((r) =>
    wanted.has(r.id),
  );
  if (rows.length !== wanted.size) {
    return { ok: false, message: "One of the chosen files is no longer on this document." };
  }
  const total = rows.reduce((s, r) => s + r.sizeBytes, 0);
  if (total > EMAIL_FILES_MAX_BYTES) {
    return { ok: false, message: "Those files are too big to email together. Choose fewer." };
  }
  const attachments: EmailAttachment[] = [];
  for (const r of rows) {
    try {
      attachments.push({
        filename: r.fileName,
        content: await readStoredFile(r.storageKey),
        contentType: r.contentType,
      });
    } catch {
      return { ok: false, message: `${r.fileName} couldn't be read. Try again.` };
    }
  }
  return { ok: true, attachments };
}
