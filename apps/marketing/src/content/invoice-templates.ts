import type { TemplateId } from "./invoicing";

/**
 * The free generator's template pages (/tools/invoice-generator/<slug>): an invoice for one
 * country or one kind of work, with what it must show, and the generator filled in to match.
 * General guidance only: each page says to check the rules with the tax office or an adviser.
 */
export type GeneratorPage = {
  slug: string;
  /** The page's h1 and the link text. */
  name: string;
  /** The meta title, as people search for it. */
  metaTitle: string;
  summary: string;
  /** Which sample fills the generator (content/invoicing.ts `SAMPLES`). */
  sample: string;
  template: TemplateId;
  /** What this invoice should show, in plain words. */
  musts: readonly string[];
  tips: readonly string[];
  /** A blog post or guide to read for the detail. */
  readMore?: { href: string; label: string };
};

export const GENERATOR_PAGES: readonly GeneratorPage[] = [
  {
    slug: "uae-tax-invoice",
    name: "UAE tax invoice template",
    metaTitle: "Free UAE tax invoice template (VAT, English and Arabic)",
    summary:
      "Make a UAE VAT tax invoice in English and Arabic, with both TRNs and VAT shown in dirhams, and download it as a PDF. Free, no sign-up.",
    sample: "uae",
    template: "bilingual",
    musts: [
      "The words “Tax Invoice”, prominently",
      "Your name, address and Tax Registration Number (TRN)",
      "The customer's name, address and TRN, if they're registered",
      "A sequential invoice number, and the date it's issued",
      "The date of supply, if it's different from the invoice date",
      "Each item: description, quantity, unit price, tax rate and VAT payable",
      "Any discount",
      "The total payable, and the VAT in dirhams (AED), with the exchange rate if you invoice in another currency",
    ],
    tips: [
      "Arabic isn't required, but many customers in the Gulf expect it; the bilingual template prints both.",
      "Simplified tax invoices have fewer details; the rules for when you may use one are in the blog post below.",
    ],
    readMore: {
      href: "/blog/uae-tax-invoice-requirements",
      label: "What a UAE tax invoice must show",
    },
  },
  {
    slug: "canada-hst-invoice",
    name: "Canada GST/HST invoice template",
    metaTitle: "Free Canada GST/HST invoice template",
    summary:
      "Make a Canadian invoice with your GST/HST number and the right rate for your province, and download it as a PDF. Free, no sign-up.",
    sample: "canada",
    template: "classic",
    musts: [
      "Your business name and GST/HST registration number",
      "The invoice date",
      "The total amount paid or payable",
      "The GST/HST charged, either for each item or as a total with the rate",
      "On larger invoices: the customer's name, the payment terms and a description of each item",
    ],
    tips: [
      "HST is 13% in Ontario, 14% in Nova Scotia and 15% in New Brunswick, Newfoundland and Labrador and Prince Edward Island; elsewhere GST is 5%, with provincial sales tax charged separately where it applies.",
      "What you must show grows with the invoice's amount: the blog post below has the thresholds.",
    ],
    readMore: {
      href: "/blog/canada-gst-hst-invoice-requirements",
      label: "Canada's GST/HST invoice rules",
    },
  },
  {
    slug: "freelancer-invoice",
    name: "Freelancer invoice template",
    metaTitle: "Free freelancer invoice template",
    summary:
      "An invoice for freelance and consulting work, with hours, rates and payment terms, ready to download as a PDF. Free, no sign-up.",
    sample: "canada",
    template: "minimal",
    musts: [
      "Your name or business name, and how to reach you",
      "Your client's name and address",
      "A unique invoice number and the date",
      "What you did: the project, the hours and your rate, or a fixed fee",
      "The total, any tax you're registered to charge, and when it's due",
      "How to pay you",
    ],
    tips: [
      "Send it the day the work is done, with the due date in the email's first line.",
      "For a long project, ask for a deposit up front, then invoice the rest at milestones.",
    ],
    readMore: { href: "/blog/get-paid-faster", label: "How to get paid faster" },
  },
  {
    slug: "us-invoice",
    name: "US invoice template",
    metaTitle: "Free US invoice template with sales tax",
    summary:
      "A US invoice with sales tax where it applies, payment terms and your logo colour, ready to download as a PDF. Free, no sign-up.",
    sample: "us",
    template: "modern",
    musts: [
      "Your business name, address and contact details",
      "The customer's name and address",
      "A unique invoice number, the date and the due date",
      "Each item or service, with quantity, price and amount",
      "Sales tax, where the state (and city) requires it on what you sell",
      "The total, and how to pay",
    ],
    tips: [
      "Sales tax depends on the state, the city and what you sell; services are often exempt.",
      "Net 30 is common, but a shorter term like Net 14 gets paid sooner.",
    ],
    readMore: {
      href: "/blog/free-vs-paid-invoicing-software",
      label: "Free vs paid invoicing tools",
    },
  },
];

export function generatorPage(slug: string): GeneratorPage | undefined {
  return GENERATOR_PAGES.find((p) => p.slug === slug);
}
