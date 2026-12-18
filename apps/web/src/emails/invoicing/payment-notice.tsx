import { EmailLayout } from "../components/layout";
import { CallToAction, Paragraph, Title } from "../components/parts";
import { brand } from "../components/theme";

export type PaymentNoticeProps = {
  organizationName: string;
  /** What happened: paid online, refunded, disputed, or paid but couldn't be applied. */
  kind:
    | "paid"
    | "refunded"
    | "dispute"
    | "unapplied"
    | "subscribed"
    | "subscription_cancelled"
    | "charge_failed";
  /** "Invoice INV-0042". */
  documentLabel: string;
  customerName: string;
  amount: string;
  /** Left to pay after this, when something is. */
  balance: string | null;
  /**
   * The card network's reason for a dispute ("fraudulent"…), in plain words; for a payment that
   * couldn't be recorded, why (books closed on its day) and what to do.
   */
  reason: string | null;
  url: string;
};

const TITLE: Record<PaymentNoticeProps["kind"], string> = {
  paid: "Paid online",
  refunded: "Refund recorded",
  dispute: "Payment disputed",
  unapplied: "A payment needs you",
  subscribed: "New subscription",
  subscription_cancelled: "Subscription cancelled",
  charge_failed: "A subscription payment didn't go through",
};

/** Tells the company what happened to a Pay now payment (Stripe Connect). */
export function PaymentNotice(props: PaymentNoticeProps) {
  const who = <strong style={{ color: brand.ink }}>{props.customerName}</strong>;
  return (
    <EmailLayout
      preview={`${TITLE[props.kind]}: ${props.documentLabel}, ${props.amount}.`}
      footerNote={`You're receiving this because ${props.organizationName.replace(/\.$/, "")} takes card payments with Pay now in Bookalyze.`}
    >
      <Title>
        {TITLE[props.kind]}: {props.documentLabel}
      </Title>
      {props.kind === "paid" ? (
        <Paragraph>
          {who} paid {props.amount} by card for {props.documentLabel}.{" "}
          {props.balance
            ? `${props.balance} is still to pay.`
            : "It's paid in full, and it's in your books."}
        </Paragraph>
      ) : props.kind === "refunded" ? (
        <Paragraph>
          {props.amount} was refunded to {who} in Stripe for {props.documentLabel}. The refund is in
          your books and the invoice shows what's owed again.
        </Paragraph>
      ) : props.kind === "dispute" ? (
        <Paragraph>
          {who} disputed a {props.amount} card payment for {props.documentLabel}
          {props.reason ? ` (${props.reason})` : ""}. Stripe holds the money until it's decided.
          Respond with your evidence in your Stripe dashboard before the deadline it shows.
        </Paragraph>
      ) : props.kind === "subscribed" ? (
        <Paragraph>
          {who} subscribed and paid {props.amount} for {props.documentLabel}
          {props.reason ? ` (${props.reason})` : ""}. Their next invoices are paid with the same
          card automatically, and they get a receipt each time.
        </Paragraph>
      ) : props.kind === "subscription_cancelled" ? (
        <Paragraph>
          {who} cancelled their subscription{props.reason ? ` (${props.reason})` : ""} from{" "}
          {props.documentLabel}. No more invoices will be made or charged. Invoices already issued
          stay as they are.
        </Paragraph>
      ) : props.kind === "charge_failed" ? (
        <Paragraph>
          {who}&apos;s saved card couldn&apos;t be charged {props.amount} for {props.documentLabel}
          {props.reason ? `: ${props.reason}` : "."} We emailed them the invoice with a link to pay
          it (and save a new card); reminders follow as usual. The subscription carries on.
        </Paragraph>
      ) : (
        <Paragraph>
          {props.reason
            ? `${who} paid ${props.amount} by card for ${props.documentLabel}, but it couldn't go in your books: ${props.reason}`
            : `${who} paid ${props.amount} by card for ${props.documentLabel}, but the invoice was already paid or cancelled, so it isn't in your books. Refund it in Stripe, or record it yourself.`}
        </Paragraph>
      )}
      <CallToAction href={props.url}>Open {props.documentLabel}</CallToAction>
    </EmailLayout>
  );
}

PaymentNotice.PreviewProps = {
  organizationName: "Maple & Co. Design",
  kind: "paid",
  documentLabel: "Invoice INV-0042",
  customerName: "Northwind Traders",
  amount: "CAD 4,746.00",
  balance: null,
  reason: null,
  url: "http://localhost:3000/o/maple/invoicing/documents/00000000-0000-0000-0000-000000000000",
} satisfies PaymentNoticeProps;
