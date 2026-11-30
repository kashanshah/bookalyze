import { DocumentEmail, type DocumentEmailProps, documentEmailSample } from "./document-email";

/** A quote: the customer accepts or declines it on its page. */
export function QuoteEmail(props: DocumentEmailProps) {
  return <DocumentEmail {...props} />;
}

QuoteEmail.PreviewProps = {
  ...documentEmailSample,
  documentLabel: "Quote QUO-0007",
  message:
    "Hi Northwind Traders,\n\nHere's our quote QUO-0007 for CAD 4,800.00. Open it to review the details, then accept or decline it online.\n\nWe look forward to working with you.",
  summary: {
    label: "Quote total",
    amount: "CAD 4,800.00",
    rows: [{ label: "Valid until", value: "29 Dec 2026" }],
  },
  cta: "Review and accept",
} satisfies DocumentEmailProps;
