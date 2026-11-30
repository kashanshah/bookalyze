import { DocumentEmail, type DocumentEmailProps, documentEmailSample } from "./document-email";

/** A credit note: money taken off what the customer owes. */
export function CreditNoteEmail(props: DocumentEmailProps) {
  return <DocumentEmail {...props} tone="good" />;
}

CreditNoteEmail.PreviewProps = {
  ...documentEmailSample,
  documentLabel: "Credit note CN-0003",
  message:
    "Hi Northwind Traders,\n\nHere's credit note CN-0003 for CAD 150.00. It has been taken off what you owe us.",
  summary: {
    label: "Credit",
    amount: "CAD 150.00",
    rows: [{ label: "Against", value: "INV-0042" }],
  },
  cta: "View credit note",
} satisfies DocumentEmailProps;
