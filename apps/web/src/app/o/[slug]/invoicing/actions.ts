"use server";

import { revalidatePath } from "next/cache";
import {
  answerQuote,
  archiveAllVoidNow,
  archiveDocumentNow,
  archiveItem,
  convertDocument,
  createDocumentForAgent,
  deleteDocumentDraft,
  duplicateDocument,
  getInvoicingContext,
  type InvoicingResult,
  issueDocumentNow,
  markDocumentSent,
  quickAddCustomer,
  recordPayment,
  removePayment,
  removePreset,
  saveBadgeSetting,
  saveCustomFieldDefs,
  saveDocumentDraft,
  saveItem,
  saveLabelOverrides,
  savePresetFor,
  saveSeriesFor,
  saveSettings,
  setDefaultTemplate,
  suggestInvoicingRate,
  voidDocumentNow,
} from "@/server/invoicing";
import {
  saveRecurring,
  saveSendingSettings,
  sendCustomerStatement,
  sendDocumentEmail,
  sendReminderNow,
  setRecurringState,
} from "@/server/invoicing-send";

import { isListScope, SCOPES } from "./_components/document-list-scopes";

const base = (slug: string) => `/o/${slug}/invoicing`;

/** Every Invoicing screen shows totals, statuses or lists that a write may change. */
function refresh<T extends InvoicingResult>(slug: string, result: T): T {
  if (result.ok) revalidatePath(base(slug), "layout");
  return result;
}

/** Creates a draft document of any kind, or saves changes to a draft (`id`). */
export async function saveDocumentAction(slug: string, input: unknown, id?: string) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await saveDocumentDraft(ctx, input, id));
}

/**
 * Issues a draft: numbers it, posts it to the books when its kind does, and freezes what it
 * prints. `fxRate` for a document in another currency (else the day's published rate);
 * `paidInto` for a sales receipt.
 */
export async function issueDocumentAction(slug: string, id: string, input?: unknown) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await issueDocumentNow(ctx, id, input ?? {}));
}

/** Saves a draft and issues it in one step, as the editor's Issue button does. */
export async function saveAndIssueAction(
  slug: string,
  input: unknown,
  id?: string,
  options?: unknown,
) {
  const ctx = await getInvoicingContext(slug);
  const saved = await saveDocumentDraft(ctx, input, id);
  if (!saved.ok) return saved;
  const issued = await issueDocumentNow(ctx, saved.id, options ?? {});
  revalidatePath(base(slug), "layout");
  // The draft is kept either way, so the editor can carry on from it.
  return { ...issued, id: saved.id };
}

/** Records a payment received against an open document. */
export async function recordInvoicePaymentAction(slug: string, id: string, input: unknown) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await recordPayment(ctx, id, input));
}

/** Removes a payment from a document; its entry in the books is reversed. */
export async function removeInvoicePaymentAction(slug: string, id: string, paymentId: string) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await removePayment(ctx, id, paymentId));
}

/** Voids an issued document with a reason; everything it posted is reversed. */
export async function voidDocumentAction(slug: string, id: string, input: unknown) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await voidDocumentNow(ctx, id, input));
}

/** Deletes a draft document. */
/** Archives a void document (out of the lists, still in the books), or brings it back. */
export async function archiveDocumentAction(slug: string, id: string, archived: boolean) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await archiveDocumentNow(ctx, id, archived));
}

/** Archives every void document in one of the lists (Invoices, Quotes, Other documents). */
export async function archiveAllVoidAction(slug: string, scope: string) {
  const ctx = await getInvoicingContext(slug);
  if (!isListScope(scope)) return { ok: false as const, message: "Choose a list." };
  return refresh(slug, await archiveAllVoidNow(ctx, SCOPES[scope].kinds));
}

export async function deleteDocumentAction(slug: string, id: string) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await deleteDocumentDraft(ctx, id));
}

/** Marks an issued document as sent by hand (emailed from elsewhere, printed, handed over). */
export async function markDocumentSentAction(slug: string, id: string) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await markDocumentSent(ctx, id));
}

/** Marks a quote accepted or declined by the customer. */
export async function answerQuoteAction(slug: string, id: string, answer: "accepted" | "declined") {
  const ctx = await getInvoicingContext(slug);
  if (answer !== "accepted" && answer !== "declined") {
    return { ok: false as const, message: "Choose accepted or declined." };
  }
  return refresh(slug, await answerQuote(ctx, id, answer));
}

/** Copies a document into a new draft of the same kind, dated today. */
export async function duplicateDocumentAction(slug: string, id: string) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await duplicateDocument(ctx, id));
}

/** Turns an issued document into another kind (quote → invoice, invoice → credit note). */
export async function convertDocumentAction(slug: string, id: string, to: string) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await convertDocument(ctx, id, to));
}

/** Adds a customer (or finds the one with that name) from the editor. */
export async function addInvoiceCustomerAction(slug: string, input: unknown) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await quickAddCustomer(ctx, input));
}

/** Saves an item to the catalog, or changes one (`id`). */
export async function saveInvoiceItemAction(slug: string, input: unknown, id?: string | null) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await saveItem(ctx, input, id));
}

/** Archives an item (or brings it back); old documents keep it. */
export async function archiveInvoiceItemAction(slug: string, id: string, archived: boolean) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await archiveItem(ctx, id, archived === true));
}

/** Saves a preset (customer, currency, terms, lines…) to start documents from. */
export async function saveInvoicePresetAction(slug: string, input: unknown, id?: string | null) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await savePresetFor(ctx, input, id));
}

/** Deletes a preset. */
export async function deleteInvoicePresetAction(slug: string, id: string) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await removePreset(ctx, id));
}

/** Saves the invoicing defaults: terms, tax mode, notes, footer, payment details, contact. */
export async function saveInvoicingSettingsAction(slug: string, input: unknown) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await saveSettings(ctx, input));
}

/** Saves a kind's numbering: prefix, suffix and (forward only) the next number. */
export async function saveInvoiceSeriesAction(slug: string, input: unknown) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await saveSeriesFor(ctx, input));
}

/** Sets the template a kind of document prints with by default. */
export async function setDefaultInvoiceTemplateAction(slug: string, input: unknown) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await setDefaultTemplate(ctx, input));
}

/** The day's published exchange rate for a currency, into the main currency. */
export async function suggestInvoiceRateAction(slug: string, currency: string, date: string) {
  const ctx = await getInvoicingContext(slug);
  return suggestInvoicingRate(ctx, currency, date);
}

/**
 * Creates a document from names (customer, saved items, tax rates, preset, template), as an
 * agent would; saved as a draft or issued at once.
 */
export async function createInvoiceAction(slug: string, input: unknown) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await createDocumentForAgent(ctx, input));
}

/** Emails an issued document to the customer, with the PDF and a link to its page. */
export async function sendDocumentAction(slug: string, id: string, input: unknown) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await sendDocumentEmail(ctx, id, input));
}

/** Emails the customer a payment reminder now, as written in the reminder dialog. */
export async function sendReminderAction(slug: string, id: string, input: unknown) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await sendReminderNow(ctx, id, input));
}

/** Creates a recurring schedule, or changes one (`id`). */
export async function saveRecurringAction(slug: string, input: unknown, id?: string | null) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await saveRecurring(ctx, input, id));
}

/** Pauses, resumes or deletes a recurring schedule. */
export async function setRecurringStateAction(slug: string, id: string, state: string) {
  const ctx = await getInvoicingContext(slug);
  if (state !== "pause" && state !== "resume" && state !== "delete") {
    return { ok: false as const, message: "Choose pause, resume or delete." };
  }
  return refresh(slug, await setRecurringState(ctx, id, state));
}

/** Emails a customer their statement for a period, as a PDF. */
export async function sendStatementAction(slug: string, input: unknown, send: unknown) {
  const ctx = await getInvoicingContext(slug);
  return sendCustomerStatement(ctx, input, send);
}

/** Saves reminders, late fees, saved emails and "send me a copy". */
export async function saveSendingSettingsAction(slug: string, input: unknown) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await saveSendingSettings(ctx, input));
}

/** Saves the custom fields documents, lines and customers can have (Invoicing Pro). */
export async function saveCustomFieldsAction(slug: string, input: unknown) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await saveCustomFieldDefs(ctx, input));
}

/** Saves renamed or translated labels, for every kind or one kind (Invoicing Pro). */
/** Shows or hides "Made with Bookalyze" (hiding needs Invoicing Pro). */
export async function saveBadgeAction(slug: string, input: { show: boolean }) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await saveBadgeSetting(ctx, input));
}

export async function saveLabelsAction(slug: string, input: unknown) {
  const ctx = await getInvoicingContext(slug);
  return refresh(slug, await saveLabelOverrides(ctx, input));
}
