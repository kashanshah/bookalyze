import { DocumentEmail, type DocumentEmailProps, documentEmailSample } from "./document-email";

/** A payment reminder, before or after the due date (overdue ones are shown in red). */
export function ReminderEmail(props: DocumentEmailProps) {
  return <DocumentEmail {...props} />;
}

ReminderEmail.PreviewProps = {
  ...documentEmailSample,
  documentLabel: "Invoice INV-0042",
  message:
    "Hi Northwind Traders,\n\nInvoice INV-0042 for CAD 1,250.00 was due on 29 Nov 2026 and is now 7 days late. Please arrange payment at your earliest convenience. If you've already paid, thank you, and please ignore this email.",
  summary: {
    label: "Overdue",
    amount: "CAD 1,250.00",
    rows: [{ label: "Was due", value: "29 Nov 2026 (7 days ago)" }],
  },
  tone: "warning",
  cta: "View and pay",
} satisfies DocumentEmailProps;
