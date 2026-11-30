import { DocumentEmail, type DocumentEmailProps, documentEmailSample } from "./document-email";

/** A sales receipt (or any paid document): thanks, and the receipt. */
export function ReceiptEmail(props: DocumentEmailProps) {
  return <DocumentEmail {...props} tone="good" />;
}

ReceiptEmail.PreviewProps = {
  ...documentEmailSample,
  documentLabel: "Receipt SR-0019",
  message:
    "Hi Northwind Traders,\n\nThank you for your payment. Here's your receipt SR-0019 for CAD 89.00.",
  summary: {
    label: "Paid",
    amount: "CAD 89.00",
    rows: [{ label: "Date", value: "29 Nov 2026" }],
  },
  cta: "View receipt",
} satisfies DocumentEmailProps;
