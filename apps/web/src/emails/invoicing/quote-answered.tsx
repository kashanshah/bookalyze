import { Section, Text } from "@react-email/components";
import { EmailLayout } from "../components/layout";
import { CallToAction, Paragraph, Title } from "../components/parts";
import { brand } from "../components/theme";

export type QuoteAnsweredProps = {
  organizationName: string;
  quoteNumber: string;
  customerName: string;
  answer: "accepted" | "declined";
  /** The name typed when answering. */
  signedBy: string;
  comment: string | null;
  amount: string;
  url: string;
};

/** Tells the company a customer accepted or declined a quote on its page. */
export function QuoteAnswered(props: QuoteAnsweredProps) {
  const accepted = props.answer === "accepted";
  return (
    <EmailLayout
      preview={`${props.customerName} ${props.answer} quote ${props.quoteNumber}.`}
      footerNote={`You're receiving this because you send quotes for ${props.organizationName.replace(/\.$/, "")} in Bookalyze.`}
    >
      <Title>
        {accepted ? "Quote accepted" : "Quote declined"}: {props.quoteNumber}
      </Title>
      <Paragraph>
        <strong style={{ color: brand.ink }}>{props.signedBy}</strong> {props.answer} quote{" "}
        {props.quoteNumber} ({props.amount}) for {props.customerName}.
        {accepted ? " Turn it into an invoice when you're ready." : ""}
      </Paragraph>
      {props.comment ? (
        <Section
          style={{
            borderInlineStart: `3px solid ${brand.border}`,
            padding: "4px 0 4px 14px",
            margin: "0 0 16px",
          }}
        >
          <Text style={{ margin: 0, fontSize: 15, lineHeight: "24px", color: brand.text }}>
            “{props.comment}”
          </Text>
        </Section>
      ) : null}
      <CallToAction href={props.url}>{accepted ? "Open the quote" : "See the quote"}</CallToAction>
    </EmailLayout>
  );
}

QuoteAnswered.PreviewProps = {
  organizationName: "Maple & Co. Design",
  quoteNumber: "QUO-0007",
  customerName: "Northwind Traders",
  answer: "accepted",
  signedBy: "Jordan Lee",
  comment: "Looks good. Can we start the week of the 7th?",
  amount: "CAD 4,800.00",
  url: "http://localhost:3000/o/maple/invoicing/documents/00000000-0000-0000-0000-000000000000",
} satisfies QuoteAnsweredProps;
