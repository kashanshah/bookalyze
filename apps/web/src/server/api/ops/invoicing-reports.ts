import "server-only";
import { z } from "zod";
import {
  loadArAging,
  loadInvoiceTaxSummary,
  loadSalesByCustomer,
  loadSalesByItem,
} from "@/app/o/[slug]/invoicing/reports/data";
import { getInvoicingContext } from "@/server/invoicing";
import { defineOperation } from "../core";
import { boolish, company, isoDate } from "./shared";

/**
 * Invoicing reports, from the same loaders as Invoicing → Reports (and their CSV downloads), so
 * the API shows the numbers the screens do. Worked out from documents, so they work on the free
 * plan too. Amounts are decimal strings in the main currency unless a row says otherwise.
 */

const range = {
  from: isoDate("First issue date (default: start of the current financial year).").optional(),
  to: isoDate("Last issue date (default: end of the current financial year).").optional(),
};
const marketplace = {
  includeMarketplace: boolish
    .optional()
    .describe(
      "Count invoices made from marketplace orders (Amazon…) too. Off by default: their sales are already in the books through the marketplace's payouts.",
    ),
};

const query = (input: {
  includeMarketplace?: boolean | undefined;
  from?: string;
  to?: string;
}) => ({
  from: input.from,
  to: input.to,
  marketplace: input.includeMarketplace ? "1" : undefined,
});

export const invoicingReportOperations = [
  defineOperation({
    name: "ar_aging",
    title: "AR aging (who owes what, how late)",
    description:
      "What customers owe on a day, from the documents: per customer, buckets current / 1–30 / 31–60 / 61–90 / over 90 days past due (`days_1_30`…), each customer's open documents with balance, days overdue and bucket, totals, and a breakdown per document currency. Amounts are in the main currency at each document's rate; `balance` on a document is in its own currency. Payments and credit notes dated after `date` aren't counted; unused credit is negative in Current.",
    access: "read",
    http: "GET /companies/{company}/invoicing/reports/ar-aging",
    input: z.object({
      company,
      date: isoDate("As of this day (default: today).").optional(),
      ...marketplace,
    }),
    run: async ({ input }) => {
      const ctx = await getInvoicingContext(input.company);
      const { date, includeMarketplace, aging } = await loadArAging(ctx, {
        date: input.date,
        marketplace: input.includeMarketplace ? "1" : undefined,
      });
      return { date, includeMarketplace, ...aging };
    },
  }),

  defineOperation({
    name: "sales_by_customer",
    title: "Sales by customer",
    description:
      "Sales per customer for a period (by issue date), from issued invoices, debit notes, sales receipts, commercial and deposit invoices, less credit notes: net (before tax), tax, total and document counts, biggest first, with totals and a breakdown per document currency. Drafts, void documents, quotes, proformas and delivery notes don't count.",
    access: "read",
    http: "GET /companies/{company}/invoicing/reports/sales-by-customer",
    input: z.object({ company, ...range, ...marketplace }),
    run: async ({ input }) => {
      const ctx = await getInvoicingContext(input.company);
      const { from, to, includeMarketplace, report } = await loadSalesByCustomer(ctx, query(input));
      return { from, to, includeMarketplace, ...report };
    },
  }),

  defineOperation({
    name: "sales_by_item",
    title: "Sales by item",
    description:
      "Sales per item for a period, before tax and net of credit notes: saved items grouped by item, other lines by description, plus Discounts and Shipping rows. Each row has quantity (null for discounts and shipping), net in the main currency and the number of documents. The total equals sales_by_customer's net total.",
    access: "read",
    http: "GET /companies/{company}/invoicing/reports/sales-by-item",
    input: z.object({ company, ...range, ...marketplace }),
    run: async ({ input }) => {
      const ctx = await getInvoicingContext(input.company);
      const { from, to, includeMarketplace, report } = await loadSalesByItem(ctx, query(input));
      return { from, to, includeMarketplace, ...report };
    },
  }),

  defineOperation({
    name: "invoice_tax_summary",
    title: "Invoice tax summary",
    description:
      "Tax charged on documents for a period, per tax rate: taxable sales and tax collected in the main currency, net of credit notes, with the total and a breakdown per document currency. Documents only; for a full sales tax return (with tax paid on purchases) use sales_tax_report.",
    access: "read",
    http: "GET /companies/{company}/invoicing/reports/tax-summary",
    input: z.object({ company, ...range, ...marketplace }),
    run: async ({ input }) => {
      const ctx = await getInvoicingContext(input.company);
      const { from, to, includeMarketplace, report } = await loadInvoiceTaxSummary(
        ctx,
        query(input),
      );
      return { from, to, includeMarketplace, ...report };
    },
  }),
];
