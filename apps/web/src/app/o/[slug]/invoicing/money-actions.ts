"use server";

import { revalidatePath } from "next/cache";
import { getInvoicingContext, type InvoicingResult } from "@/server/invoicing";
import {
  loadAttachments,
  loadDepositCandidates,
  loadInvoicesForDeposit,
  loadRefundOptions,
  matchDeposit,
  recordRefund,
  removeAttachment,
  saveEarlyDiscountSettings,
  setAttachmentOnHostedPage,
  settleBankFees,
} from "@/server/invoicing-money";

/** A refund or a matched deposit changes the document, Banking and the reports. */
function refresh<T extends InvoicingResult>(slug: string, result: T): T {
  if (result.ok) {
    revalidatePath(`/o/${slug}/invoicing`, "layout");
    revalidatePath(`/o/${slug}/accounting`, "layout");
  }
  return result;
}

/**
 * Saves the company's default early-payment discount (Invoicing Pro): `{ enabled, percent,
 * days }`, e.g. 2% if paid within 10 days. Documents issued after this take it unless they set
 * their own; documents already issued keep theirs.
 */
export async function saveEarlyDiscountSettingsAction(slug: string, input: unknown) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await saveEarlyDiscountSettings(ctx, input));
}

/**
 * What can be refunded on a document outside Stripe: its payments with what's left on each
 * (invoices), the unused credit (credit notes), or why nothing can be.
 */
export async function refundOptionsAction(slug: string, documentId: string) {
  const ctx = await getInvoicingContext(slug);
  return loadRefundOptions(ctx, documentId);
}

/**
 * Records money paid back to the customer outside Stripe: `{ paymentId?, amount, paidOn,
 * method, accountId, reference?, notes? }`. On an invoice name the payment refunded; on a credit
 * note leave it out to pay out unused credit. Posts Dr Accounts receivable, Cr the bank account.
 */
export async function recordRefundAction(slug: string, documentId: string, input: unknown) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await recordRefund(ctx, documentId, input));
}

/**
 * Bank deposits that could pay an open invoice: exact fits for what's owed (or what's owed less
 * an early-payment discount still open). `anyAmount` adds smaller deposits (part payments).
 */
export async function depositCandidatesAction(
  slug: string,
  documentId: string,
  anyAmount?: boolean,
) {
  const ctx = await getInvoicingContext(slug);
  return loadDepositCandidates(ctx, documentId, { anyAmount: Boolean(anyAmount) });
}

/** Open invoices a bank deposit could pay, best fits first (from Banking). */
export async function invoicesForDepositAction(slug: string, entryId: string) {
  const ctx = await getInvoicingContext(slug);
  return loadInvoicesForDeposit(ctx, entryId);
}

/**
 * Records a bank deposit (its journal entry) as the payment on an open invoice, without a second
 * entry: the deposit's category moves to Accounts receivable. Within an early-payment window, a
 * deposit that settles the rest books the discount too. Removing the payment undoes it.
 */
export async function matchDepositAction(
  slug: string,
  documentId: string,
  entryId: string,
  bankFeeAccountId?: string | null,
) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await matchDeposit(ctx, documentId, entryId, bankFeeAccountId));
}

/** Settles what's left on a part-paid invoice as bank fees: `{ accountId, paidOn? }`. */
export async function settleBankFeesAction(slug: string, documentId: string, input: unknown) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await settleBankFees(ctx, documentId, input));
}

/** Files attached to a document (name, type, size, whether the customer's page shows it). */
export async function listAttachmentsAction(slug: string, documentId: string) {
  const ctx = await getInvoicingContext(slug);
  return loadAttachments(ctx, documentId);
}

/** Removes a file from a document. */
export async function removeAttachmentAction(slug: string, documentId: string, id: string) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await removeAttachment(ctx, documentId, id));
}

/** Shows or hides a file on the customer's page for the document. */
export async function setAttachmentHostedAction(
  slug: string,
  documentId: string,
  id: string,
  onHostedPage: boolean,
) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await setAttachmentOnHostedPage(ctx, documentId, id, onHostedPage));
}
