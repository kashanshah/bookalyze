import { Column, Link, Row, Section, Text } from "@react-email/components";
import { EmailLayout } from "./components/layout";
import { CallToAction, Paragraph, Title } from "./components/parts";
import { brand } from "./components/theme";

export type DigestProduct = {
  name: string;
  /** "Amazon.ca · MUG-2PK", or "Not sold anywhere in the period". */
  detail: string;
  /** The first reason, with its number. */
  reason: string;
  /** How many more reasons it has (shown on the page). */
  more: number;
};

export type DigestHeadline = {
  label: string;
  value: string;
  /** "▲ 12%" against the week before, or null with nothing to compare. */
  change: string | null;
  /** Whether the change is good news (sales up, ad spend down). */
  good: boolean | null;
};

export type AnalyticsDigestProps = {
  organizationName: string;
  /** "8–14 Dec": the seven days the headline covers. */
  weekLabel: string;
  url: string;
  reorderUrl: string;
  headline: DigestHeadline[];
  discontinue: DigestProduct[];
  watch: DigestProduct[];
  reorder: { name: string; quantity: string; orderBy: string }[];
};

/** Products shown per section; the rest are on the page. */
const SHOWN = 6;

function Heading({ children, tone }: { children: React.ReactNode; tone?: "bad" | "warn" }) {
  return (
    <Text
      style={{
        margin: "24px 0 4px",
        fontSize: 12,
        lineHeight: "18px",
        fontWeight: 650,
        letterSpacing: "0.04em",
        textTransform: "uppercase",
        color: tone === "bad" ? brand.down : tone === "warn" ? "#B54708" : brand.muted,
      }}
    >
      {children}
    </Text>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <Section
      style={{
        border: `1px solid ${brand.border}`,
        borderRadius: 14,
        padding: "4px 16px",
        backgroundColor: brand.card,
      }}
    >
      {children}
    </Section>
  );
}

function ProductRow({ item, first }: { item: DigestProduct; first: boolean }) {
  return (
    <Section style={{ borderTop: first ? "none" : `1px solid ${brand.border}`, padding: "10px 0" }}>
      <Text
        style={{ margin: 0, fontSize: 14, lineHeight: "20px", fontWeight: 600, color: brand.ink }}
      >
        {item.name}
      </Text>
      <Text style={{ margin: "1px 0 0", fontSize: 12, lineHeight: "18px", color: brand.muted }}>
        {item.detail}
      </Text>
      <Text style={{ margin: "4px 0 0", fontSize: 14, lineHeight: "21px", color: brand.text }}>
        {item.reason}
        {item.more > 0 ? (
          <span style={{ color: brand.muted }}>
            {" "}
            (+{item.more} more {item.more === 1 ? "reason" : "reasons"})
          </span>
        ) : null}
      </Text>
    </Section>
  );
}

function ProductList({ items, url }: { items: DigestProduct[]; url: string }) {
  const shown = items.slice(0, SHOWN);
  const more = items.length - shown.length;
  return (
    <Card>
      {shown.map((item, i) => (
        <ProductRow key={`${item.name}-${item.detail}`} item={item} first={i === 0} />
      ))}
      {more > 0 ? (
        <Text style={{ margin: "0 0 10px", fontSize: 13, lineHeight: "20px" }}>
          <Link href={url} style={{ color: brand.primary, fontWeight: 600 }}>
            See {more} more →
          </Link>
        </Text>
      ) : null}
    </Card>
  );
}

/** The weekly analytics email: the week in numbers, what's newly flagged, what to reorder. */
export function AnalyticsDigest({
  organizationName,
  weekLabel,
  url,
  reorderUrl,
  headline,
  discontinue,
  watch,
  reorder,
}: AnalyticsDigestProps) {
  const company = organizationName;
  const stop = company.endsWith(".") ? "" : ".";
  const parts = [
    discontinue.length ? `${discontinue.length} to discontinue` : null,
    watch.length ? `${watch.length} to watch` : null,
    reorder.length ? `${reorder.length} to reorder` : null,
  ].filter(Boolean);
  return (
    <EmailLayout
      preview={`${parts.join(", ")}. Your week for ${company}${stop}`}
      footerNote={`You're receiving this because you're an owner or admin of ${company} in Bookalyze. To stop it, turn off "Email me every Monday" on Products to act on.`}
    >
      <Title>Your week in products</Title>
      <Paragraph muted>
        For <strong style={{ color: brand.ink }}>{company}</strong>, {weekLabel}.
      </Paragraph>

      {headline.length ? (
        <Section style={{ margin: "8px 0 0" }}>
          <Row>
            {headline.map((h) => (
              <Column key={h.label} style={{ verticalAlign: "top", paddingInlineEnd: 12 }}>
                <Text style={{ margin: 0, fontSize: 12, lineHeight: "18px", color: brand.muted }}>
                  {h.label}
                </Text>
                <Text
                  style={{
                    margin: "2px 0 0",
                    fontSize: 18,
                    lineHeight: "26px",
                    fontWeight: 650,
                    color: brand.ink,
                  }}
                >
                  {h.value}
                </Text>
                {h.change ? (
                  <Text
                    style={{
                      margin: 0,
                      fontSize: 12,
                      lineHeight: "18px",
                      fontWeight: 600,
                      color: h.good === null ? brand.muted : h.good ? brand.up : brand.down,
                    }}
                  >
                    {h.change} on the week before
                  </Text>
                ) : null}
              </Column>
            ))}
          </Row>
        </Section>
      ) : null}

      {discontinue.length ? (
        <>
          <Heading tone="bad">Newly to discontinue</Heading>
          <Paragraph muted>
            Stop reordering these. Raise the price or clear the stock you have.
          </Paragraph>
          <ProductList items={discontinue} url={url} />
        </>
      ) : null}

      {watch.length ? (
        <>
          <Heading tone="warn">Newly to watch</Heading>
          <Paragraph muted>Worth keeping, but something needs fixing.</Paragraph>
          <ProductList items={watch} url={url} />
        </>
      ) : null}

      {reorder.length ? (
        <>
          <Heading>Reorder now</Heading>
          <Card>
            {reorder.slice(0, SHOWN).map((r, i) => (
              <Section
                key={r.name}
                style={{
                  borderTop: i === 0 ? "none" : `1px solid ${brand.border}`,
                  padding: "10px 0",
                }}
              >
                <Row>
                  <Column style={{ verticalAlign: "top" }}>
                    <Text
                      style={{
                        margin: 0,
                        fontSize: 14,
                        lineHeight: "20px",
                        fontWeight: 600,
                        color: brand.ink,
                      }}
                    >
                      {r.name}
                    </Text>
                    <Text
                      style={{
                        margin: "1px 0 0",
                        fontSize: 12,
                        lineHeight: "18px",
                        color: brand.muted,
                      }}
                    >
                      Order by {r.orderBy}
                    </Text>
                  </Column>
                  <Column style={{ verticalAlign: "top", textAlign: "right", width: 110 }}>
                    <Text
                      style={{
                        margin: 0,
                        fontSize: 14,
                        lineHeight: "20px",
                        fontWeight: 650,
                        color: brand.ink,
                      }}
                    >
                      {r.quantity}
                    </Text>
                  </Column>
                </Row>
              </Section>
            ))}
            {reorder.length > SHOWN ? (
              <Text style={{ margin: "0 0 10px", fontSize: 13, lineHeight: "20px" }}>
                <Link href={reorderUrl} style={{ color: brand.primary, fontWeight: 600 }}>
                  See {reorder.length - SHOWN} more →
                </Link>
              </Text>
            ) : null}
          </Card>
        </>
      ) : null}

      <CallToAction href={url}>Open Products to act on</CallToAction>
    </EmailLayout>
  );
}

AnalyticsDigest.PreviewProps = {
  organizationName: "Kazomo Inc.",
  weekLabel: "8–14 Dec",
  url: "http://localhost:3000/o/kazomo/analytics",
  reorderUrl: "http://localhost:3000/o/kazomo/inventory/reorder",
  headline: [
    { label: "Sales", value: "CA$4,812.40", change: "▲ 12%", good: true },
    { label: "Profit after ads", value: "CA$903.15", change: "▼ 4%", good: false },
    { label: "Ad spend", value: "CA$611.90", change: "▲ 9%", good: false },
  ],
  discontinue: [
    {
      name: "Linen towel, sand",
      detail: "Amazon.ca · TOWEL-SAND",
      reason: "Loses CA$42.10 in the period, and would lose money even without ads.",
      more: 1,
    },
  ],
  watch: [
    {
      name: "Stone coaster set of 4",
      detail: "Amazon.ca · COASTER-4",
      reason: "Keeps 6.2% of its sales after ads, below your 10%.",
      more: 0,
    },
    {
      name: "Ceramic mug",
      detail: "Not sold anywhere in the period",
      reason: "40 in stock and none sold in the period.",
      more: 0,
    },
  ],
  reorder: [{ name: "Stone coaster set of 4", quantity: "240 units", orderBy: "19 Dec 2026" }],
} satisfies AnalyticsDigestProps;
