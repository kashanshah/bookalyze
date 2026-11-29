import { AMAZON_BUYER_INVOICES } from "./amazon-buyer-invoices";
import { CANADA_GST_HST_INVOICE_REQUIREMENTS } from "./canada-gst-hst-invoice-requirements";
import { FREE_VS_PAID_INVOICING_SOFTWARE } from "./free-vs-paid-invoicing-software";
import { GET_PAID_FASTER } from "./get-paid-faster";
import { INTRODUCING_INVOICING } from "./introducing-invoicing";
import type { Post } from "./types";
import { UAE_TAX_INVOICE_REQUIREMENTS } from "./uae-tax-invoice-requirements";

export type { Post } from "./types";

/** Every post, newest first. */
export const POSTS: readonly Post[] = [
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
