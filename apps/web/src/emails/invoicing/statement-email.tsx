import { DocumentEmail, type DocumentEmailProps, documentEmailSample } from "./document-email";

/** A statement of account, with the PDF attached. */
export function StatementEmail(props: DocumentEmailProps) {
  return <DocumentEmail {...props} />;
}

StatementEmail.PreviewProps = {
  ...documentEmailSample,
  documentLabel: "Statement",
  message:
    "Hi Northwind Traders,\n\nHere's your statement of account. The balance due is CAD 2,400.00. The PDF is attached.",
  summary: {
    label: "Balance due",
    amount: "CAD 2,400.00",
    rows: [{ label: "Period", value: "1 Nov – 30 Nov 2026" }],
  },
  url: null,
  cta: "",
} satisfies DocumentEmailProps;
