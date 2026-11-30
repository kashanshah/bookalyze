import "server-only";
import { z } from "zod";
import {
  matchDepositAction,
  recordRefundAction,
  refundOptionsAction,
} from "@/app/o/[slug]/invoicing/money-actions";
import { getInvoicingContext } from "@/server/invoicing";
import {
  loadAttachments,
  loadDepositCandidates,
  loadInvoicesForDeposit,
} from "@/server/invoicing-money";
import { ApiError, defineOperation, unwrap } from "../core";
import { amount, boolish, company, id, isoDate } from "./shared";

/**
 * Money beside an invoice for agents: refunds paid outside Stripe, bank deposits matched to
 * invoices (suggestions, then the match), and the files attached to a document. The same server
 * functions as the document page and Banking, so the rules and the audit trail are the same.
 */

export const invoicingMoneyOperations = [
  defineOperation({
    name: "record_invoice_refund",
    title: "Record a refund paid outside Stripe",
    description:
      "Records money paid back to a customer by bank transfer, cash or cheque. On an invoice give `paymentId` (from get_invoice_document's payments) and up to what's left on it; the invoice owes that amount again (issue a credit note first when the customer shouldn't owe it). On a credit note leave `paymentId` out to pay out its unused credit. Posts Dr Accounts receivable, Cr the bank or cash `accountId` (list_payment_accounts), in the document's currency. Card payments taken with Pay now are refunded in Stripe instead.",
    access: "write",
    module: "invoicing",
    http: "POST /companies/{company}/invoicing/documents/{documentId}/refunds",
    input: z.object({
      company,
      documentId: id("document"),
      paymentId: id("payment").optional(),
      amount: amount("How much was paid back, in the document's currency."),
      paidOn: isoDate("The day the money left."),
      accountId: id("bank or cash account"),
      method: z.enum(["bank_transfer", "card", "cash", "cheque", "other"]).default("bank_transfer"),
      reference: z.string().max(200).optional(),
      notes: z.string().max(1000).optional(),
    }),
    run: async ({ input: { company: slug, documentId, ...value } }) =>
      unwrap(await recordRefundAction(slug, documentId, value)),
  }),

  defineOperation({
    name: "list_refund_options",
    title: "What can be refunded on a document",
    description:
      "Before record_invoice_refund: an invoice's payments with what's left to refund on each (`kind: payments`), a credit note's unused credit (`kind: credit`), or why nothing can be refunded (`kind: none`).",
    access: "read",
    http: "GET /companies/{company}/invoicing/documents/{documentId}/refunds/options",
    input: z.object({ company, documentId: id("document") }),
    run: async ({ input }) => refundOptionsAction(input.company, input.documentId),
  }),

  defineOperation({
    name: "bank_deposit_suggestions",
    title: "Bank deposits that could pay an invoice, or invoices a deposit could pay",
    description:
      "Give `documentId` for the bank deposits that could be an open invoice's payment: exact fits for what's owed, or for what's owed less its early-payment discount while that's open (`discount` shows it); `anyAmount: true` adds smaller deposits (part payments). Or give `entryId` (a deposit's journal entry, from list_transactions) for the open invoices in its currency it could pay, best fits first. Then call match_bank_deposit.",
    access: "read",
    http: "GET /companies/{company}/invoicing/deposit-suggestions",
    input: z.object({
      company,
      documentId: id("document").optional(),
      entryId: id("bank deposit's journal entry").optional(),
      anyAmount: boolish.optional(),
    }),
    run: async ({ input }) => {
      const ctx = await getInvoicingContext(input.company);
      if (input.documentId) {
        return {
          deposits: await loadDepositCandidates(ctx, input.documentId, {
            anyAmount: Boolean(input.anyAmount),
          }),
        };
      }
      if (input.entryId) return loadInvoicesForDeposit(ctx, input.entryId);
      throw new ApiError(422, "invalid_request", "Give documentId or entryId.");
    },
  }),

  defineOperation({
    name: "match_bank_deposit",
    title: "Record a bank deposit as an invoice's payment",
    description:
      "Records a deposit already in the books (`entryId`, see bank_deposit_suggestions) as the payment on an open invoice, without a second entry: what the deposit was categorized as (usually Uncategorized income) moves to Accounts receivable, and the invoice becomes partly paid or paid. Same currency only (record a payment for a converted deposit). Within an early-payment window a deposit that settles the rest books the discount too. Removing the payment on the invoice puts the deposit back as it was.",
    access: "write",
    module: "invoicing",
    http: "POST /companies/{company}/invoicing/documents/{documentId}/deposit-match",
    input: z.object({
      company,
      documentId: id("document"),
      entryId: id("bank deposit's journal entry"),
    }),
    run: async ({ input }) =>
      unwrap(await matchDepositAction(input.company, input.documentId, input.entryId)),
  }),

  defineOperation({
    name: "list_document_attachments",
    title: "List the files attached to a document",
    description:
      "Files attached to an invoice or other document (PDFs and images): name, type, size, whether the customer's page shows it, and `downloadUrl` (GET it with the same API key).",
    access: "read",
    http: "GET /companies/{company}/invoicing/documents/{documentId}/attachments",
    input: z.object({ company, documentId: id("document") }),
    run: async ({ input, origin }) => {
      const ctx = await getInvoicingContext(input.company);
      const files = await loadAttachments(ctx, input.documentId);
      return {
        attachments: files.map(({ url, ...f }) => ({
          ...f,
          downloadUrl: `${origin}${url}?download=1`,
        })),
      };
    },
  }),
];
