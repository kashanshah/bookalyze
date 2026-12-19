import {
  ArrowRight,
  Bot,
  FileSpreadsheet,
  FileText,
  History,
  KeyRound,
  Landmark,
  type LucideIcon,
  Package,
  Receipt,
  RefreshCw,
  Scale,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/button";
import { ClosingCta } from "@/components/cta";
import { Checklist, Section, SectionHeading } from "@/components/section";
import { APP_URL, SIGN_UP_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Bookalyze API + MCP: for your apps, scripts and AI agents",
  description:
    "Connect your website, apps and scripts through the REST API, or Claude Code and any MCP client through the MCP server. Categorise transactions, reconcile bank accounts, read marketplace stock and pull reports, with keys you control.",
  alternates: { canonical: "/developers" },
};

const MCP_URL = `${APP_URL}/api/mcp`;
const API_URL = `${APP_URL}/api/v1`;
const COMMAND = `claude mcp add --transport http bookalyze ${MCP_URL}`;

const STEPS = [
  {
    title: "Add Bookalyze to Claude Code",
    body: "Run one command in a terminal. There's no key to copy.",
  },
  {
    title: "Sign in and choose",
    body: "Type /mcp in Claude Code and sign in to Bookalyze. Choose read-only or read and write, all your companies or just some, and for how long.",
  },
  {
    title: "Ask in plain words",
    body: "“Categorise last week's Wise transactions”, “Reconcile RBC to the October statement”, “What was our profit in Q3?”",
  },
] as const;

const CAN_DO: { icon: LucideIcon; title: string; body: string; href?: string }[] = [
  {
    icon: FileText,
    title: "Invoices",
    body: "Create, issue and send invoices, quotes and credit notes from names in one call; record payments, repeat invoices, statements and who owes you. Free.",
    href: "/ai-invoicing",
  },
  {
    icon: Receipt,
    title: "Transactions",
    body: "Search, add, edit, split and categorise; mark them reviewed; match transfers between accounts, in any currency.",
  },
  {
    icon: Landmark,
    title: "Bank accounts",
    body: "Balances, the bank's own balance and when each account was last reconciled. Start, tick off and finish a reconciliation.",
  },
  {
    icon: RefreshCw,
    title: "Sync and uploads",
    body: "Sync a bank connection such as Wise, upload a CSV statement (with a dry run first) and attach receipts to transactions.",
  },
  {
    icon: Scale,
    title: "Journal entries",
    body: "Post balanced entries, owner contributions and drawings, and reverse an entry when it was wrong.",
  },
  {
    icon: FileSpreadsheet,
    title: "Reports",
    body: "Profit and loss, balance sheet, trial balance, general ledger, sales tax and the accountant's transaction export.",
  },
  {
    icon: Package,
    title: "Marketplace stock",
    body: "What Amazon and your other marketplaces hold for each SKU and ASIN, fresh on request, to keep your own shop's stock in step.",
  },
  {
    icon: Bot,
    title: "Everything else in the app",
    body: "Purchase orders and their payments, vendors, and the rest of what you can do on screen, through the same actions the app uses.",
  },
];

const SAFETY = [
  "Claude signs in as you, with your role in each company, and never more",
  "Read-only access can't change anything, and agents don't even see the tools that would",
  "Limit access to some companies; the others don't exist for it",
  "Every change runs through the same checks as the app: closed periods, reconciled lines, balanced entries",
  "Each change is in the company's audit log, marked with the app or key that made it",
  "Short-lived tokens, stored only as a fingerprint; access ends when you choose, or the moment you disconnect",
] as const;

function Code({ children, label }: { children: string; label: string }) {
  return (
    <figure className="grid min-w-0 gap-2">
      <figcaption className="flex items-center gap-2 text-muted-foreground text-xs">
        <Terminal className="size-3.5" aria-hidden="true" />
        {label}
      </figcaption>
      <pre
        dir="ltr"
        className="overflow-x-auto whitespace-pre-wrap rounded-xl border bg-card p-4 text-start font-mono text-[13px] leading-6 shadow-xs [overflow-wrap:anywhere]"
      >
        <code>{children}</code>
      </pre>
    </figure>
  );
}

export default function DevelopersPage() {
  return (
    <>
      <Section className="grid items-center gap-12 lg:grid-cols-[1.05fr_1fr]">
        <div className="fade-in-0 slide-in-from-bottom-3 grid min-w-0 animate-in gap-8 duration-700">
          <SectionHeading
            as="h1"
            align="start"
            eyebrow="API + MCP"
            title="Connect your apps and AI agents"
            lead="Use the REST API from your own website, app or script, or let Claude Code and any agent that speaks MCP do the bookkeeping with you: categorise, reconcile, read stock and pull reports, under the same rules as the app."
          />
          <div className="flex flex-wrap gap-3">
            <ButtonLink href={SIGN_UP_URL} size="lg">
              Start free
              <ArrowRight className="rtl:rotate-180" />
            </ButtonLink>
            <ButtonLink href={`${APP_URL}/account/api-keys`} variant="outline" size="lg">
              <KeyRound />
              Make an API key
            </ButtonLink>
          </div>
          <p className="text-muted-foreground text-sm">
            Using ChatGPT, Claude or Gemini?{" "}
            <Link
              href="/features/ai-assistants"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Connect it in one click, no code
            </Link>
            .
          </p>
        </div>
        <div className="fade-in-0 slide-in-from-bottom-3 grid min-w-0 animate-in gap-5 delay-150 duration-700">
          <Code label="Connect Claude Code">{COMMAND}</Code>
          <Code label="Or ask Claude">
            {
              "> Categorise this week's uncategorised transactions in kazomo-ca,\n  then reconcile Wise CAD to today's balance of 12,480.55."
            }
          </Code>
          <Code label="Or invoice a client">
            {
              "> Invoice Harbour Studio (accounts@harbourstudio.example) for 12 hours\n  at 85.00 plus 13% HST, due in 14 days. Show me the draft, then send it."
            }
          </Code>
        </div>
      </Section>

      <Section tint className="grid gap-12">
        <SectionHeading
          eyebrow="Three steps"
          title="Connected in a minute"
          lead="No SDK to install. Claude Code talks to Bookalyze directly over HTTPS."
        />
        <ol className="grid gap-4 sm:grid-cols-3">
          {STEPS.map((step, i) => (
            <li
              key={step.title}
              className="grid content-start gap-3 rounded-2xl border bg-card p-6"
            >
              <span className="flex size-8 items-center justify-center rounded-full bg-primary/10 font-medium text-primary text-sm">
                {i + 1}
              </span>
              <h3 className="font-medium">{step.title}</h3>
              <p className="text-muted-foreground text-sm leading-6">{step.body}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section className="grid gap-12">
        <SectionHeading
          eyebrow="What agents can do"
          title="Everything you do in the browser"
          lead="The MCP server and the REST API offer the same operations, so a script and an agent always agree."
        />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {CAN_DO.map(({ icon: Icon, title, body, href }) => (
            <div key={title} className="grid content-start gap-3 rounded-2xl border bg-card p-6">
              <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <h3 className="font-medium">{title}</h3>
              <p className="text-muted-foreground text-sm leading-6">{body}</p>
              {href ? (
                <Link
                  href={href}
                  className="inline-flex items-center gap-1.5 font-medium text-primary text-sm hover:underline"
                >
                  AI invoicing
                  <ArrowRight className="size-3.5 rtl:rotate-180" />
                </Link>
              ) : null}
            </div>
          ))}
        </div>
      </Section>

      <Section tint className="grid items-start gap-12 lg:grid-cols-2">
        <div className="grid gap-6">
          <SectionHeading
            align="start"
            eyebrow="Safe by design"
            title="Your books, on your terms"
            lead="An agent gets exactly the access you give it, and you can see and undo what it did."
          />
          <Checklist items={SAFETY} />
        </div>
        <div className="grid gap-6 rounded-2xl border bg-card p-6">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-success/10 text-success">
              <ShieldCheck className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="font-medium">Read-only to start</h3>
              <p className="text-muted-foreground text-sm">
                Most people begin with read-only access for reports and questions.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <History className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="font-medium">Every change in the audit log</h3>
              <p className="text-muted-foreground text-sm">
                Each one says which app or key made it, so nothing happens behind your back.
              </p>
            </div>
          </div>
        </div>
      </Section>

      <Section className="grid gap-10">
        <SectionHeading
          eyebrow="For developers"
          title="A plain REST API, too"
          lead="JSON over HTTPS, with an API key from your account as a Bearer token. Amounts are exact decimal strings, dates are YYYY-MM-DD."
        />
        <div className="mx-auto grid w-full max-w-3xl gap-5">
          <Code label="List companies">
            {`curl ${API_URL}/companies \\\n  -H "Authorization: Bearer $BOOKALYZE_KEY"`}
          </Code>
          <Code label="Create and send an invoice">
            {`curl ${API_URL}/companies/kazomo-ca/invoicing/documents \\\n  -H "Authorization: Bearer $BOOKALYZE_KEY" -H "Content-Type: application/json" \\\n  -d '{"customer":{"name":"Harbour Studio","email":"accounts@harbourstudio.example"},\n       "lines":[{"description":"Design","quantity":"12","unitPrice":"85.00","taxes":["HST"]}],\n       "send":true}'`}
          </Code>
          <Code label="Profit and loss for a period">
            {`curl "${API_URL}/companies/kazomo-ca/reports/profit-and-loss?from=2026-01-01&to=2026-09-30" \\\n  -H "Authorization: Bearer $BOOKALYZE_KEY"`}
          </Code>
          <p className="text-center text-muted-foreground text-sm">
            Every route is described in the{" "}
            <a
              href={`${API_URL}/openapi.json`}
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              OpenAPI document
            </a>
            .
          </p>
        </div>
      </Section>

      <Section tint className="grid items-center gap-10 lg:grid-cols-[1.1fr_1fr]">
        <div className="grid gap-6">
          <SectionHeading
            align="start"
            eyebrow="Orders API"
            title="Send your website's orders"
            lead="A site built for you sends each order to Bookalyze when it's placed, paid, shipped, refunded or cancelled, with a site key made on the channel's page. One PUT per order, safe to repeat."
          />
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/developers/orders-api">
              Read the Orders API guide
              <ArrowRight className="rtl:rotate-180" />
            </ButtonLink>
            <ButtonLink href="/developers/orders-api.md" variant="outline">
              <FileText />
              As Markdown
            </ButtonLink>
          </div>
        </div>
        <Code label="Send an order">
          {`curl -X PUT "$BOOKALYZE_CHANNEL_URL/orders/1042" \\\n  -H "Authorization: Bearer $BOOKALYZE_SITE_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d @order-1042.json`}
        </Code>
      </Section>

      <div className="pt-4 sm:pt-8">
        <ClosingCta
          title="Put an agent on your bookkeeping"
          lead="Try everything free for 30 days. Set up a company, connect Claude Code, and ask Claude what your profit was last month."
        />
      </div>
    </>
  );
}
