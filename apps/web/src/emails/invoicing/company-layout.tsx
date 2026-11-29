import {
  Body,
  Button,
  Container,
  Head,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import { brand } from "../components/theme";

/**
 * The frame for emails a company sends its customers through Invoicing: the company's logo and
 * accent colour, not Bookalyze's. A small "Made with Bookalyze" line closes it unless the company
 * has Invoicing Pro.
 */

export type CompanyBrand = {
  name: string;
  /** An image URL the email can load: `cid:company-logo` when sent, any URL in previews. */
  logoSrc: string | null;
  /** The Brand page's accent colour (hex); Bookalyze's indigo when unset. */
  accentColor: string | null;
};

const HEX = /^#[0-9a-f]{6}$/i;

export function accentOf(company: CompanyBrand): string {
  return company.accentColor && HEX.test(company.accentColor) ? company.accentColor : brand.primary;
}

/** White or ink text, whichever reads better on the accent colour. */
export function onAccent(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  // Relative luminance, roughly: light accents get dark text.
  return 0.299 * r + 0.587 * g + 0.114 * b > 170 ? brand.ink : "#FFFFFF";
}

export function CompanyEmailLayout({
  company,
  preview,
  badge,
  footerNote,
  children,
}: {
  company: CompanyBrand;
  preview: string;
  badge: boolean;
  footerNote?: string;
  children: React.ReactNode;
}) {
  const accent = accentOf(company);
  return (
    <Html lang="en">
      <Head>
        <meta name="color-scheme" content="light" />
        <meta name="supported-color-schemes" content="light" />
      </Head>
      <Preview>{preview}</Preview>
      <Body
        style={{
          margin: 0,
          backgroundColor: brand.canvas,
          fontFamily: brand.font,
          padding: "32px 12px",
        }}
      >
        <Container style={{ maxWidth: 560, margin: "0 auto" }}>
          <Section
            style={{
              backgroundColor: brand.card,
              border: `1px solid ${brand.border}`,
              borderTop: `4px solid ${accent}`,
              borderRadius: 16,
              padding: "32px 36px 32px",
            }}
          >
            {company.logoSrc ? (
              <Img
                src={company.logoSrc}
                alt={company.name}
                height={44}
                style={{
                  display: "block",
                  border: 0,
                  maxWidth: 220,
                  height: 44,
                  width: "auto",
                  marginBottom: 24,
                }}
              />
            ) : (
              <Text
                style={{
                  margin: "0 0 24px",
                  fontSize: 17,
                  fontWeight: 650,
                  color: brand.ink,
                  letterSpacing: "-0.01em",
                }}
              >
                {company.name}
              </Text>
            )}
            {children}
          </Section>
          <Section style={{ padding: "20px 8px 0" }}>
            {footerNote ? (
              <Text style={{ margin: 0, fontSize: 12, lineHeight: "18px", color: brand.muted }}>
                {footerNote}
              </Text>
            ) : null}
            {badge ? (
              <>
                <Hr style={{ borderColor: brand.border, margin: "16px 0" }} />
                <Text style={{ margin: 0, fontSize: 12, lineHeight: "18px", color: brand.muted }}>
                  Made with{" "}
                  <Link
                    href="https://bookalyze.com/invoicing?ref=email"
                    style={{ color: brand.muted, textDecoration: "underline" }}
                  >
                    Bookalyze
                  </Link>
                  , free invoicing with real books behind it.
                </Text>
              </>
            ) : null}
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

/** The message the sender wrote, line breaks kept. */
export function Message({ text }: { text: string }) {
  const paragraphs = text.split(/\n{2,}/).filter((p) => p.trim());
  return (
    <>
      {paragraphs.map((p, i) => (
        <Text
          // biome-ignore lint/suspicious/noArrayIndexKey: paragraphs of a fixed message
          key={i}
          style={{ margin: "0 0 14px", fontSize: 15, lineHeight: "24px", color: brand.text }}
        >
          {p.split("\n").map((line, j) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: lines of a fixed paragraph
            <span key={j}>
              {j > 0 ? <br /> : null}
              {line}
            </span>
          ))}
        </Text>
      ))}
    </>
  );
}

/** The figure that matters (amount due, total) with what it is and a second line. */
export function Summary({
  label,
  amount,
  rows,
  tone,
}: {
  label: string;
  amount: string;
  rows: { label: string; value: string }[];
  tone?: "warning" | "good";
}) {
  return (
    <Section
      style={{
        backgroundColor:
          tone === "warning" ? brand.downSoft : tone === "good" ? brand.upSoft : brand.canvas,
        borderRadius: 12,
        padding: "18px 20px",
        margin: "8px 0 24px",
      }}
    >
      <Text style={{ margin: 0, fontSize: 13, color: brand.muted }}>{label}</Text>
      <Text
        style={{
          margin: "2px 0 0",
          fontSize: 28,
          lineHeight: "36px",
          fontWeight: 650,
          color: tone === "warning" ? brand.down : brand.ink,
          letterSpacing: "-0.02em",
        }}
      >
        {amount}
      </Text>
      {rows.map((r) => (
        <Text key={r.label} style={{ margin: "6px 0 0", fontSize: 13, color: brand.text }}>
          <span style={{ color: brand.muted }}>{r.label}</span> {r.value}
        </Text>
      ))}
    </Section>
  );
}

export function AccentButton({
  href,
  accent,
  children,
}: {
  href: string;
  accent: string;
  children: React.ReactNode;
}) {
  return (
    <Section style={{ margin: "8px 0 20px" }}>
      <Button
        href={href}
        style={{
          backgroundColor: accent,
          color: onAccent(accent),
          fontSize: 15,
          fontWeight: 600,
          lineHeight: "20px",
          borderRadius: 10,
          padding: "13px 22px",
          textDecoration: "none",
          display: "inline-block",
        }}
      >
        {children}
      </Button>
    </Section>
  );
}

export function Small({ children }: { children: React.ReactNode }) {
  return (
    <Text style={{ margin: "0", fontSize: 13, lineHeight: "20px", color: brand.muted }}>
      {children}
    </Text>
  );
}
