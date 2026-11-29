import { Link } from "@react-email/components";
import { brand } from "../components/theme";
import {
  AccentButton,
  accentOf,
  type CompanyBrand,
  CompanyEmailLayout,
  Message,
  Small,
  Summary,
} from "./company-layout";

/**
 * One email for every document a company sends: the message, the figure that matters, a button to
 * the hosted page and (usually) the PDF attached. Each kind sets its own words in a small wrapper
 * (invoice-email.tsx, quote-email.tsx…), so previews and sends stay in step.
 */
export type DocumentEmailProps = {
  company: CompanyBrand;
  /** What the sender wrote (placeholders already filled). */
  message: string;
  /** "Invoice INV-0012". */
  documentLabel: string;
  summary: { label: string; amount: string; rows: { label: string; value: string }[] } | null;
  tone?: "warning" | "good";
  /** The hosted page (none for a statement: its PDF is attached). */
  url: string | null;
  cta: string;
  pdfAttached: boolean;
  badge: boolean;
  /** Replies go to this address (the company's billing email), shown as a hint. */
  replyTo?: string | null;
};

export function DocumentEmail(props: DocumentEmailProps) {
  const accent = accentOf(props.company);
  const first = props.message.split("\n").find((l) => l.trim() && !/^(hi|hello|dear)\b/i.test(l));
  return (
    <CompanyEmailLayout
      company={props.company}
      badge={props.badge}
      preview={first?.slice(0, 140) ?? `${props.documentLabel} from ${props.company.name}`}
      footerNote={`${props.documentLabel} from ${props.company.name}.${props.replyTo ? ` Questions? Reply to this email and it goes to ${props.replyTo}.` : ""}`}
    >
      <Message text={props.message} />
      {props.summary ? <Summary {...props.summary} tone={props.tone} /> : null}
      {props.url ? (
        <>
          <AccentButton href={props.url} accent={accent}>
            {props.cta}
          </AccentButton>
          <Small>
            {props.pdfAttached ? "The PDF is attached. " : ""}
            Or open it at{" "}
            <Link href={props.url} style={{ color: brand.muted, wordBreak: "break-all" }}>
              {props.url}
            </Link>
          </Small>
        </>
      ) : props.pdfAttached ? (
        <Small>The PDF is attached.</Small>
      ) : null}
    </CompanyEmailLayout>
  );
}

const sampleCompany: CompanyBrand = {
  name: "Maple & Co. Design",
  logoSrc: null,
  accentColor: "#0F766E",
};

export const documentEmailSample = {
  company: sampleCompany,
  url: "http://localhost:3000/d/sample-token-for-previews-only-0123456789",
  pdfAttached: true,
  badge: true,
  replyTo: "billing@maple.example",
};
