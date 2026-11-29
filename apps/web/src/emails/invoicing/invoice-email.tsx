import { DocumentEmail, type DocumentEmailProps, documentEmailSample } from "./document-email";

/** An invoice (or debit note, commercial or deposit invoice) sent to the customer. */
export function InvoiceEmail(props: DocumentEmailProps) {
  return <DocumentEmail {...props} />;
}

InvoiceEmail.PreviewProps = {
  ...documentEmailSample,
  documentLabel: "Invoice INV-0042",
  message:
    "Hi Northwind Traders,\n\nHere's invoice INV-0042 for CAD 1,250.00, due 29 Dec 2026. You can view it, download the PDF and see how to pay from the link below.\n\nThank you for your business.",
  summary: {
    label: "Amount due",
    amount: "CAD 1,250.00",
    rows: [
      { label: "Due", value: "29 Dec 2026" },
      { label: "Invoice", value: "INV-0042" },
    ],
  },
  cta: "View invoice",
} satisfies DocumentEmailProps;
