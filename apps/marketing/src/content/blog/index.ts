import { AMAZON_BUYER_INVOICES } from "./amazon-buyer-invoices";
import { CANADA_GST_HST_INVOICE_REQUIREMENTS } from "./canada-gst-hst-invoice-requirements";
import { CHATGPT_INVOICE_GENERATOR_VS_REAL_INVOICING } from "./chatgpt-invoice-generator-vs-real-invoicing";
import { FREE_BOOKKEEPING_SOFTWARE } from "./free-bookkeeping-software";
import { FREE_VS_PAID_INVOICING_SOFTWARE } from "./free-vs-paid-invoicing-software";
import { GET_PAID_FASTER } from "./get-paid-faster";
import { HOW_TO_CREATE_INVOICES_WITH_AI_AGENTS } from "./how-to-create-invoices-with-ai-agents";
import { INTRODUCING_INVOICING } from "./introducing-invoicing";
import { INTRODUCING_SUBSCRIPTIONS } from "./introducing-subscriptions";
import { INVOICING_WITH_CLAUDE } from "./invoicing-with-claude";
import { KAZOMO_CUSTOMER_STORY } from "./kazomo-customer-story";
import { SHOPIFY_AND_WOOCOMMERCE_ORDERS } from "./shopify-and-woocommerce-orders";
import type { Post } from "./types";
import { UAE_TAX_INVOICE_REQUIREMENTS } from "./uae-tax-invoice-requirements";

export type { Post } from "./types";

/** Every post, newest first. */
export const POSTS: readonly Post[] = [
  INTRODUCING_SUBSCRIPTIONS,
  FREE_BOOKKEEPING_SOFTWARE,
  SHOPIFY_AND_WOOCOMMERCE_ORDERS,
  KAZOMO_CUSTOMER_STORY,
  HOW_TO_CREATE_INVOICES_WITH_AI_AGENTS,
  INVOICING_WITH_CLAUDE,
  CHATGPT_INVOICE_GENERATOR_VS_REAL_INVOICING,
  INTRODUCING_INVOICING,
  FREE_VS_PAID_INVOICING_SOFTWARE,
  GET_PAID_FASTER,
  AMAZON_BUYER_INVOICES,
  UAE_TAX_INVOICE_REQUIREMENTS,
  CANADA_GST_HST_INVOICE_REQUIREMENTS,
].sort((a: Post, b: Post) => b.date.localeCompare(a.date));

export function post(slug: string): Post | undefined {
  return POSTS.find((p) => p.slug === slug);
}

/** Roughly how long a post takes to read, at 220 words a minute. */
export function readingMinutes(p: Post): number {
  const text = p.sections
    .flatMap((s) => [s.heading, ...s.blocks.map((b) => JSON.stringify(b))])
    .join(" ");
  return Math.max(1, Math.round(text.split(/\s+/).length / 220));
}
