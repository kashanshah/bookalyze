import type { Post } from "./types";

export const UAE_TAX_INVOICE_REQUIREMENTS: Post = {
  slug: "uae-tax-invoice-requirements",
  title: "UAE tax invoice requirements: what a VAT invoice must show",
  summary:
    "The fields a UAE tax invoice needs, when a simplified invoice is enough, the AED rules for invoices in other currencies, the 14-day deadline and credit notes. Checked against the VAT Executive Regulation in November 2026.",
  date: "2026-11-27",
  topic: "Tax",
  sections: [
    {
      heading: "Who has to issue one",
      blocks: [
        {
          p: "If your business is registered for VAT in the UAE, you issue a **tax invoice** for taxable supplies. Your customer needs it to recover the VAT they paid you, so a missing field is their problem as much as yours.",
        },
        {
          p: "The rules come from **Federal Decree-Law No. 8 of 2017 on VAT** (as amended) and its **Executive Regulation, Cabinet Decision No. 52 of 2017**. Article 59 of the Executive Regulation lists what goes on a tax invoice. It has been amended since, most recently for e-invoicing, which we cover below.",
        },
        {
          note: "This is a practical summary, written in November 2026. It isn't tax advice. Rules change and your situation may have exceptions, so check with a tax adviser or the Federal Tax Authority (tax.gov.ae) before relying on it.",
          tone: "caution",
        },
      ],
    },
    {
      heading: "A full tax invoice",
      blocks: [
        { p: "Under Article 59(1), a full tax invoice shows:" },
        {
          list: [
            'The words **"Tax Invoice"**, clearly displayed. Many businesses add the Arabic, فاتورة ضريبية.',
            "Your **name, address and Tax Registration Number (TRN)**.",
            "The customer's **name, address and TRN**, if they're registered.",
            "A **sequential or unique invoice number**.",
            "The **date of issue**, and the **date of supply** if it's different.",
            "A **description** of the goods or services.",
            "For each line: the **unit price, quantity, VAT rate and amount payable**, in AED.",
            "Any **discount**.",
            "The **gross amount payable**, in AED.",
            "The **VAT amount payable, in AED**, with the exchange rate used when the invoice is in another currency.",
            "Where the reverse charge applies, a statement that the **customer must account for the VAT**, with a reference to the relevant provision.",
          ],
        },
      ],
    },
    {
      heading: "A simplified tax invoice",
      blocks: [
        {
          p: 'A **simplified tax invoice** carries less detail. It\'s still titled "Tax Invoice", and shows your name, address and TRN, the date of issue, a description of what was supplied, and the total amount with the VAT charged.',
        },
        { p: "Under the Executive Regulation, you may issue a simplified invoice when:" },
        {
          list: [
            "the customer **isn't registered** for VAT, or",
            "the customer **is registered** and the amount **doesn't exceed AED 10,000**.",
          ],
        },
        {
          p: "Above AED 10,000 to a registered customer, use a full tax invoice. In practice, many businesses issue full tax invoices to every business customer anyway: it's one format to maintain, and the customer's TRN on the invoice makes their VAT recovery straightforward.",
        },
        {
          note: "Cabinet Decision No. 100 of 2025 added Article 59(16): for invoices issued as electronic invoices under the UAE e-invoicing system, the simplified-invoice clauses don't apply. Once e-invoicing applies to your business, plan on full tax invoices for everything.",
          tone: "caution",
        },
      ],
    },
    {
      heading: "Invoicing in another currency",
      blocks: [
        {
          p: "You can invoice a customer in USD, EUR or any other currency. The tax invoice still has to show the **VAT in AED**, converted at the rate approved by the UAE Central Bank, and state the rate you used.",
        },
        {
          table: {
            head: ["On the invoice", "Example: USD 5,000 at 5% VAT"],
            rows: [
              ["Net amount", "USD 5,000.00"],
              ["VAT 5%", "USD 250.00"],
              ["Total", "USD 5,250.00"],
              ["Exchange rate", "1 USD = 3.6725 AED"],
              ["VAT in AED", "AED 918.13"],
              ["Gross amount in AED", "AED 19,280.63"],
            ],
          },
        },
        {
          p: "The same rate drives your VAT return, so record it once, on the invoice, and use it everywhere.",
        },
      ],
    },
    {
      heading: "Timing and credit notes",
      blocks: [
        {
          p: "Issue the tax invoice **within 14 days of the date of supply**. The date of supply is usually the earliest of delivery, completion of the service, or receiving payment. For continuous supplies and staged payments there are specific rules, so a long contract may need several invoices.",
        },
        {
          p: "To correct an invoice after it's issued, for a return, a discount given later or a pricing mistake, issue a **tax credit note**. Article 60 of the Executive Regulation sets out its contents. They mirror the invoice:",
        },
        {
          list: [
            'The title **"Tax Credit Note"**.',
            "Your name, address and TRN, and the customer's if they're registered.",
            "The credit note's date, and the number and date of the original tax invoice.",
            "The value of the supply shown on the original invoice, the corrected value, and the difference, with the VAT on that difference, in AED.",
            "A short explanation of why it was issued.",
          ],
        },
        {
          p: 'Cabinet Decision No. 149 of 2026 corrected the wording of Article 60(1)(a): the words "Tax Credit Note" must be clearly displayed on the credit note itself. If you design your own credit note, check the current Article 60 text.',
        },
      ],
    },
    {
      heading: "E-invoicing is coming",
      blocks: [
        {
          p: "The UAE is introducing mandatory e-invoicing, where invoices are exchanged as structured data through accredited service providers rather than as PDFs. The Ministry of Finance has published the framework and phases, starting with larger businesses. The required fields stay much the same, but the format and the way invoices are delivered change.",
        },
        {
          p: "For now, a well-formed PDF tax invoice remains how most businesses invoice. Watch the Ministry of Finance and FTA announcements for when your business falls in scope.",
        },
      ],
    },
    {
      heading: "How Bookalyze handles it",
      blocks: [
        {
          p: "Bookalyze Invoicing, free for every company, switches to a **tax invoice** when your company has an active UAE VAT registration with a TRN. It shows your TRN and the customer's, the VAT per rate, and the VAT in AED with the exchange rate when you invoice in another currency. The **Bilingual** template puts English and Arabic on the same page. Credit notes reference the original invoice and reverse it in your books.",
        },
        {
          p: "Need a single invoice without signing up? Bookalyze's free invoice generator (bookalyze.com/tools/invoice-generator) makes one as a PDF.",
        },
      ],
    },
  ],
  guides: ["invoicing-first-invoice", "invoicing-credit-notes", "sales-tax", "uae-vat-threshold"],
  related: ["canada-gst-hst-invoice-requirements", "amazon-buyer-invoices"],
};
