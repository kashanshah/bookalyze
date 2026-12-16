import { ASSISTANTS, BILLING_PACKAGES, CHAT_ASSISTANTS, DEVELOPER_TOOLS } from "@bookalyze/core";
import {
  ArrowRight,
  BookOpen,
  Check,
  CreditCard,
  ExternalLink,
  KeyRound,
  Mail,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/button";
import { ClosingCta } from "@/components/cta";
import { Faq } from "@/components/faq";
import { InView } from "@/components/in-view";
import { timing } from "@/components/previews";
import { Checklist, Section, SectionHeading } from "@/components/section";
import {
  AI_INVOICING_FAQ,
  FLOW,
  FREE_FOR_AGENTS,
  MCP_LINK,
  PRO_FOR_AGENTS,
  PROMPTS,
  SETUP_STEPS,
} from "@/content/ai-invoicing";
import { APP_URL, INVOICING_SIGN_UP_URL, PRO_SIGN_UP_URL, SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "AI invoicing: create and send invoices from Claude, ChatGPT or Cursor (MCP)",
  description:
    "Invoice a client in one sentence from Claude, ChatGPT, Gemini, Cursor or any MCP client. Bookalyze finds or adds the customer, adds your tax, shows you the draft, then sends a real invoice with a Pay now link. Free, no card required.",
  alternates: { canonical: "/ai-invoicing" },
};

const PRO = BILLING_PACKAGES.invoicing_pro;
const dollars = (amount: string) => `$${amount.replace(/\.00$/, "")}`;
const CLAUDE_CODE = DEVELOPER_TOOLS.find((a) => a.id === "claude-code");

/** FAQ and the three setup steps, for search engines and assistants (schema.org). */
const JSON_LD = [
  {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: AI_INVOICING_FAQ.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  },
  {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: "Invoice a client from Claude or ChatGPT with Bookalyze",
    description:
      "Connect your AI assistant to Bookalyze's MCP server once, then create and send invoices in plain words.",
    totalTime: "PT2M",
    url: `${SITE_URL}/ai-invoicing`,
    step: SETUP_STEPS.map((s, i) => ({
      "@type": "HowToStep",
      position: i + 1,
      name: s.title,
      text: s.body,
    })),
  },
];

export default function AiInvoicingPage() {
  return (
    <>
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: our own JSON, not user input
        dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD).replace(/</g, "\\u003c") }}
      />

      {/* Hero: one sentence in, a real invoice out */}
      <section className="mx-auto grid max-w-6xl gap-12 px-4 pt-14 pb-20 sm:px-6 sm:pt-20 sm:pb-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-center lg:gap-14">
        <div className="fade-in-0 slide-in-from-bottom-3 grid min-w-0 animate-in content-center gap-7 duration-700">
          <p className="font-medium text-primary text-sm">AI invoicing · MCP</p>
          <h1 className="text-balance font-semibold text-5xl tracking-[-0.035em] sm:text-6xl lg:leading-[1.02]">
            Invoice a client from Claude or ChatGPT in one sentence.
          </h1>
          <p className="max-w-lg text-pretty text-lg leading-relaxed sm:text-xl">
            Say who and what. Bookalyze makes the real invoice: your numbering, your tax, your
            brand, in your books, emailed with a link to pay.
          </p>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href={INVOICING_SIGN_UP_URL} size="lg">
              Start invoicing free
              <ArrowRight className="rtl:rotate-180" />
            </ButtonLink>
            <ButtonLink href="#setup" variant="outline" size="lg">
              Connect your assistant
            </ButtonLink>
          </div>
          <p className="text-muted-foreground text-sm">
            Works with {ASSISTANTS.map((a) => a.name).join(", ")} and any MCP client. Free, no card
            required.
          </p>
        </div>
        <div className="fade-in-0 slide-in-from-bottom-6 min-w-0 animate-in fill-mode-both delay-150 duration-700">
          <ChatDemo />
        </div>
      </section>

      {/* What happens after the sentence */}
      <Section
        tint
        className="grid gap-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16"
      >
        <div className="grid content-start gap-5 lg:sticky lg:top-24">
          <h2 className="text-balance font-semibold text-4xl tracking-tight sm:text-5xl">
            What happens when you press enter
          </h2>
          <p className="text-pretty text-lg leading-relaxed">
            Your assistant uses Bookalyze's invoicing tools over MCP. Each step follows the same
            rules as the app, and nothing reaches your customer until you say send.
          </p>
          <p className="text-muted-foreground">
            The tool names are what your assistant shows while it works.
          </p>
        </div>
        <InView>
          <ol className="grid gap-px overflow-hidden rounded-2xl bg-border">
            {FLOW.map((step, i) => (
              <li
                key={step.title}
                className="on-view-rise grid grid-cols-[2rem_minmax(0,1fr)] gap-4 bg-card p-5 sm:p-6"
                style={timing(i * 0.06)}
              >
                <span className="flex size-8 items-center justify-center rounded-full bg-primary/10 font-medium text-primary text-sm tabular-nums">
                  {i + 1}
                </span>
                <div className="grid min-w-0 gap-1.5">
                  <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <span className="font-semibold">{step.title}</span>
                    <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-muted-foreground text-xs">
                      {step.tool}
                    </code>
                  </p>
                  <p className="text-sm leading-6">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </InView>
      </Section>

      {/* More you can ask */}
      <Section className="grid gap-12">
        <SectionHeading
          title="More than the first invoice"
          lead="Quotes, payments, repeats and who owes you. Ask the way you'd ask a bookkeeper."
        />
        <InView className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PROMPTS.map((p, i) => (
            <figure
              key={p.ask}
              className="on-view-rise grid content-between gap-4 rounded-2xl border bg-card p-5 shadow-xs"
              style={timing(i * 0.04)}
            >
              <blockquote className="text-pretty text-sm leading-6">“{p.ask}”</blockquote>
              <figcaption>
                <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-muted-foreground text-xs">
                  {p.tool}
                </code>
              </figcaption>
            </figure>
          ))}
        </InView>
      </Section>

      {/* Setup */}
      <Section id="setup" tint className="grid gap-12">
        <SectionHeading
          eyebrow="Two minutes"
          title="Connect once, invoice from then on"
          lead="No key to copy for chat assistants: they sign in to Bookalyze, and you choose what they may do."
        />
        <ol className="grid gap-4 md:grid-cols-3">
          {SETUP_STEPS.map((step, i) => (
            <li
              key={step.title}
              className="grid min-w-0 content-start gap-3 rounded-2xl border bg-card p-6"
            >
              <span className="flex size-8 items-center justify-center rounded-full bg-primary/10 font-medium text-primary text-sm">
                {i + 1}
              </span>
              <h3 className="font-medium">{step.title}</h3>
              <p className="text-muted-foreground text-sm leading-6 [overflow-wrap:anywhere]">
                {step.body}
              </p>
            </li>
          ))}
        </ol>

        <div className="grid gap-5 lg:grid-cols-2">
          <article className="grid min-w-0 content-start gap-4 rounded-2xl border bg-card p-6">
            <h3 className="font-semibold text-lg">Chat assistants</h3>
            <ul className="grid gap-3 text-sm">
              {CHAT_ASSISTANTS.map((a) => (
                <li key={a.id} className="grid gap-0.5">
                  <span className="font-medium">
                    {a.name} <span className="text-muted-foreground">· {a.maker}</span>
                  </span>
                  <span className="text-muted-foreground leading-6">
                    {a.id === "chatgpt"
                      ? "Settings → add a custom MCP server with your Bookalyze link."
                      : a.id === "claude"
                        ? "Opens Claude's Add custom connector with Bookalyze filled in. Select Add, then sign in."
                        : "Settings → Connected apps → Add a custom app, paste the link."}
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
              <Link
                href="/guides/invoice-from-claude"
                className="font-medium text-primary hover:underline"
              >
                Step by step for Claude
              </Link>
              <Link
                href="/guides/invoice-from-chatgpt"
                className="font-medium text-primary hover:underline"
              >
                Step by step for ChatGPT
              </Link>
            </div>
          </article>
          <article className="grid min-w-0 content-start gap-4 rounded-2xl border bg-card p-6">
            <h3 className="font-semibold text-lg">Developers and agents</h3>
            <p className="text-muted-foreground text-sm leading-6">
              {DEVELOPER_TOOLS.map((a) => a.name).join(", ")}, or your own agent. In Claude Code:
            </p>
            {CLAUDE_CODE?.command ? (
              <pre
                dir="ltr"
                className="overflow-x-auto whitespace-pre-wrap rounded-xl bg-muted p-4 text-start font-mono text-[13px] leading-6 [overflow-wrap:anywhere]"
              >
                <code>{CLAUDE_CODE.command(MCP_LINK)}</code>
              </pre>
            ) : null}
            <p className="text-muted-foreground text-sm leading-6">
              Any other MCP client: Streamable HTTP at{" "}
              <code className="font-mono text-foreground [overflow-wrap:anywhere]">{MCP_LINK}</code>
              , signing in with OAuth or an API key as a Bearer token. The same tools are on the
              REST API.
            </p>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
              <Link
                href="/guides/set-up-mcp-server"
                className="font-medium text-primary hover:underline"
              >
                Set up the MCP server
              </Link>
              <Link href="/developers" className="font-medium text-primary hover:underline">
                API + MCP for developers
              </Link>
              <a
                href={`${APP_URL}/account/api-keys`}
                className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
              >
                <KeyRound className="size-3.5" aria-hidden="true" />
                Make an API key
              </a>
            </div>
          </article>
        </div>
      </Section>

      {/* Why not just a chatbot invoice */}
      <Section className="grid gap-12 lg:grid-cols-2 lg:items-center lg:gap-16">
        <div className="grid content-start gap-5">
          <h2 className="text-balance font-semibold text-4xl tracking-tight sm:text-5xl">
            A real invoice, not a lookalike
          </h2>
          <p className="text-pretty text-lg leading-relaxed">
            Ask a chatbot on its own for an invoice and you get text that looks like one. Connected
            to Bookalyze, the same sentence makes a document that counts.
          </p>
          <Checklist
            items={[
              "Your next number in the series, never a gap or a repeat",
              "Tax worked out once per rate, in your currency's decimals",
              "Posted to double-entry books: receivable, sales and tax",
              "Emailed with its PDF, opened and paid on its own page",
              "Every change in your audit log, marked with the assistant",
            ]}
          />
        </div>
        <InView className="grid gap-4 sm:grid-cols-3 lg:grid-cols-1">
          {[
            {
              icon: Mail,
              title: "Sent from Bookalyze",
              body: "In your name, with the PDF and a link to the invoice's own page. Replies go to your billing email.",
            },
            {
              icon: CreditCard,
              title: "Paid by card",
              body: "A Pay now link through your own Stripe account. The payment is recorded and posted on its own.",
            },
            {
              icon: Check,
              title: "You stay in charge",
              body: "Read-only or read and write, all companies or some, for as long as you choose. Disconnect any time.",
            },
          ].map((s, i) => (
            <div
              key={s.title}
              className="on-view-rise grid content-start gap-2 rounded-2xl bg-sidebar p-5"
              style={timing(i * 0.08)}
            >
              <s.icon className="size-5 text-primary" aria-hidden="true" />
              <h3 className="font-semibold">{s.title}</h3>
              <p className="text-sm leading-6">{s.body}</p>
            </div>
          ))}
        </InView>
      </Section>

      {/* Free and Pro */}
      <Section tint className="grid gap-12">
        <SectionHeading
          title="Free for agents, too"
          lead="AI invoicing is part of free invoicing. Pro is for sending a lot, in your own design."
        />
        <div className="mx-auto grid w-full max-w-4xl gap-5 md:grid-cols-2">
          <article
            aria-label="Invoicing"
            className="grid content-start gap-5 rounded-3xl bg-card p-7 ring-1 ring-border"
          >
            <div className="grid gap-1">
              <h3 className="font-semibold text-xl tracking-tight">Invoicing</h3>
              <p className="flex items-baseline gap-2">
                <span className="font-semibold text-4xl tracking-tight">$0</span>
                <span className="text-muted-foreground">for good, no card required</span>
              </p>
            </div>
            <Checklist items={FREE_FOR_AGENTS} />
            <ButtonLink href={INVOICING_SIGN_UP_URL} className="sm:w-fit">
              Start invoicing free
              <ArrowRight className="rtl:rotate-180" />
            </ButtonLink>
          </article>
          <article
            aria-label="Invoicing Pro"
            className="grid content-start gap-5 rounded-3xl bg-primary p-7 text-primary-foreground"
          >
            <div className="grid gap-1">
              <h3 className="font-semibold text-xl tracking-tight">Invoicing Pro</h3>
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-semibold text-4xl tracking-tight">
                  {dollars(PRO.monthly)}
                </span>
                <span className="text-primary-foreground/80">
                  a month, or {dollars(PRO.yearly)} a year
                </span>
              </p>
            </div>
            <ul className="grid gap-2.5 text-sm leading-6">
              {PRO_FOR_AGENTS.map((p) => (
                <li key={p} className="flex gap-2.5">
                  <Check className="mt-1 size-4 shrink-0" aria-hidden="true" />
                  {p}
                </li>
              ))}
            </ul>
            <ButtonLink href={PRO_SIGN_UP_URL} variant="inverse" className="sm:w-fit">
              Start with Invoicing Pro
              <ArrowRight className="rtl:rotate-180" />
            </ButtonLink>
            <Link
              href="/pricing"
              className="text-primary-foreground/85 text-sm underline underline-offset-4"
            >
              Compare plans
            </Link>
          </article>
        </div>
      </Section>

      {/* Questions */}
      <Section className="grid gap-12">
        <SectionHeading title="Questions about AI invoicing" />
        <Faq items={AI_INVOICING_FAQ} />
        <p className="text-center text-muted-foreground text-sm">
          More in the{" "}
          <Link href="/guides#ai" className="font-medium text-primary hover:underline">
            AI assistant guides
          </Link>
          , or read{" "}
          <Link
            href="/blog/how-to-create-invoices-with-ai-agents"
            className="font-medium text-primary hover:underline"
          >
            how to create invoices with AI agents
          </Link>
          .
        </p>
      </Section>

      <ClosingCta
        title="Send your next invoice from a sentence"
        lead="Free for good, no card required. Set up your company, connect your assistant, and ask it to invoice your next client."
        href={INVOICING_SIGN_UP_URL}
        action="Start invoicing free"
      />
    </>
  );
}

/** The conversation in the hero: made-up names and amounts, worked out exactly. */
function ChatDemo() {
  return (
    <div
      aria-label="Example: a client invoiced from an AI assistant"
      role="img"
      className="grid gap-3 rounded-3xl bg-sidebar p-4 text-sm ring-1 ring-border sm:p-6"
    >
      <p className="ms-auto max-w-[90%] rounded-2xl rounded-ee-md bg-primary px-4 py-2.5 text-primary-foreground leading-6">
        Invoice Harbour Studio for 12 hours of design at $85 an hour, plus 13% HST, due in 14 days.
        Email it to accounts@harbourstudio.example.
      </p>
      <ToolChips tools={["create_invoice"]} />
      <p className="max-w-[92%] rounded-2xl rounded-es-md bg-card px-4 py-3 leading-6 ring-1 ring-border">
        Here's the draft: 12 hours × $85.00 = $1,020.00, HST $132.60,{" "}
        <span className="font-semibold">total $1,152.60 CAD</span>, due December 14. Send it to
        accounts@harbourstudio.example?
      </p>
      <p className="ms-auto rounded-2xl rounded-ee-md bg-primary px-4 py-2.5 text-primary-foreground">
        Yes, send it.
      </p>
      <ToolChips tools={["issue_document", "send_document"]} />
      <div className="grid gap-4 rounded-2xl bg-card p-4 ring-1 ring-border sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-semibold">Invoice INV-0042</p>
          <span className="rounded-full bg-success/12 px-2.5 py-0.5 font-medium text-success text-xs">
            Sent
          </span>
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:text-sm">
          <dt className="text-muted-foreground">Customer</dt>
          <dd className="text-end">Harbour Studio</dd>
          <dt className="text-muted-foreground">Design work, 12 h</dt>
          <dd className="text-end tabular-nums">$1,020.00</dd>
          <dt className="text-muted-foreground">HST 13%</dt>
          <dd className="text-end tabular-nums">$132.60</dd>
          <dt className="font-medium">Total due Dec 14</dt>
          <dd className="text-end font-semibold tabular-nums">$1,152.60</dd>
        </dl>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-muted px-2.5 py-1.5">
            <ExternalLink className="size-3.5" aria-hidden="true" />
            View invoice
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-muted px-2.5 py-1.5">
            <CreditCard className="size-3.5" aria-hidden="true" />
            Pay now
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-muted px-2.5 py-1.5">
            <BookOpen className="size-3.5" aria-hidden="true" />
            In your books
          </span>
        </div>
      </div>
    </div>
  );
}

function ToolChips({ tools }: { tools: readonly string[] }) {
  return (
    <p className="flex flex-wrap gap-1.5">
      {tools.map((t) => (
        <span
          key={t}
          className="rounded-md bg-card px-2 py-1 font-mono text-muted-foreground text-xs ring-1 ring-border"
        >
          {t}
        </span>
      ))}
    </p>
  );
}
