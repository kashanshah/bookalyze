import {
  FREE_INVOICING_INFO,
  PLAN_PART_INFO,
  PLAN_PARTS,
  partPrice,
  planSummary,
} from "@bookalyze/core";
import {
  AI_INVOICING_FAQ,
  FLOW,
  FREE_FOR_AGENTS,
  MCP_LINK,
  PRO_FOR_AGENTS,
  PROMPTS,
  SETUP_STEPS,
} from "../content/ai-invoicing";
import { POSTS, type Post } from "../content/blog";
import { type Cell, COMPARISONS, type Comparison } from "../content/comparisons";
import { COUNTRIES } from "../content/countries";
import type { Feature } from "../content/features";
import { FEATURES } from "../content/features";
import { type Block, CATEGORIES, GUIDES, type Guide, guide } from "../content/guides";
import { MARKETPLACES } from "../content/marketplaces";
import { CONNECTED_WEBSITES } from "../content/websites";
import { ORDERS_API_PATH, ordersApiMarkdownCopy } from "./orders-api-doc";
import { CONTACT_EMAIL, SIGN_UP_URL, SITE_URL } from "./site";

/**
 * The guides and feature pages as Markdown, for AI assistants and anyone who'd rather read plain
 * text: /llms.txt (the index, llmstxt.org's format), /llms-full.txt (everything in one file), and
 * each guide or feature at its address with ".md". Made from the same content as the pages, so
 * they never drift apart.
 */

const cell = (text: string) => text.replaceAll("|", "\\|").replaceAll("\n", " ");

function block(b: Block): string {
  if ("p" in b) return b.p;
  if ("where" in b) return `**Where in Bookalyze:** ${b.where}`;
  if ("steps" in b) {
    return b.steps
      .map((s, i) => `${i + 1}. **${s.title.replace(/[.:]$/, "")}.**${s.body ? ` ${s.body}` : ""}`)
      .join("\n");
  }
  if ("list" in b) return b.list.map((item) => `- ${item}`).join("\n");
  if ("check" in b) {
    return ["What you should see:", ...b.check.map((item) => `- [ ] ${item}`)].join("\n");
  }
  if ("code" in b) return ["```", b.code, "```"].join("\n");
  if ("note" in b) {
    const label = b.tone === "tip" ? "Tip" : b.tone === "caution" ? "Caution" : "Note";
    return `> **${label}:** ${b.note}`;
  }
  const { head, rows } = b.table;
  return [
    `| ${head.map(cell).join(" | ")} |`,
    `| ${head.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${r.map(cell).join(" | ")} |`),
  ].join("\n");
}

export const guideUrl = (slug: string, base = SITE_URL) => `${base}/guides/${slug}`;
export const postUrl = (slug: string, base = SITE_URL) => `${base}/blog/${slug}`;
export const featureUrl = (slug: string, base = SITE_URL) => `${base}/features/${slug}`;

export function guideMarkdown(g: Guide, base = SITE_URL): string {
  const category = CATEGORIES.find((c) => c.id === g.category);
  const related = (g.related ?? []).flatMap((slug) => {
    const r = guide(slug);
    return r ? [`- [${r.title}](${guideUrl(slug, base)}.md): ${r.summary}`] : [];
  });
  return [
    `# ${g.title}`,
    "",
    `> ${g.summary}`,
    "",
    `Category: ${category?.title ?? g.category} · Web page: ${guideUrl(g.slug, base)}`,
    "",
    ...g.sections.flatMap((s) => [
      `## ${s.heading}`,
      "",
      ...s.blocks.flatMap((b) => [block(b), ""]),
    ]),
    ...(related.length ? ["## Related guides", "", ...related, ""] : []),
  ].join("\n");
}

export function featureMarkdown(f: Feature, base = SITE_URL): string {
  return [
    `# ${f.name}`,
    "",
    `> ${f.tagline}`,
    "",
    `Web page: ${featureUrl(f.slug, base)}`,
    "",
    f.intro,
    "",
    ...f.sections.flatMap((s) => [
      `## ${s.title}`,
      "",
      s.body,
      "",
      ...s.points.map((p) => `- ${p}`),
      "",
    ]),
    "## How it works",
    "",
    ...f.steps.map((s, i) => `${i + 1}. **${s.title}.** ${s.body}`),
    "",
    "## Questions",
    "",
    ...f.faq.flatMap((q) => [`### ${q.q}`, "", q.a, ""]),
    "## Guides",
    "",
    ...f.guides.flatMap((slug) => {
      const g = guide(slug);
      return g ? [`- [${g.title}](${guideUrl(slug, base)}.md)`] : [];
    }),
    "",
  ].join("\n");
}

const yesNo = (c: Cell) => cell(c === true ? "Yes" : c === false ? "No" : c);
const compareUrl = (slug: string, base: string) => `${base}/compare/${slug}`;

/** A comparison page as Markdown: the table, who should pick which, and the questions. */
export function comparisonMarkdown(c: Comparison, base = SITE_URL): string {
  return [
    `# ${c.heading}`,
    "",
    `> ${c.lead}`,
    "",
    `Web page: ${compareUrl(c.slug, base)}`,
    "",
    c.intro,
    "",
    ...c.pick.flatMap((p) => [`## ${p.who}`, "", ...p.when.map((w) => `- ${w}`), ""]),
    "## Side by side",
    "",
    c.checked,
    "",
    ...c.table.flatMap((g) => [
      `### ${g.title}`,
      "",
      `| | Bookalyze | ${c.name} |`,
      "| --- | --- | --- |",
      ...g.rows.map((r) => `| ${cell(r.feature)} | ${yesNo(r.us)} | ${yesNo(r.them)} |`),
      "",
    ]),
    ...c.sections.flatMap((s) => [
      `## ${s.title}`,
      "",
      s.body,
      "",
      ...s.points.map((p) => `- ${p}`),
      "",
    ]),
    "## Questions",
    "",
    ...c.faq.flatMap((q) => [`### ${q.q}`, "", q.a, ""]),
  ].join("\n");
}

export function postMarkdown(p: Post, base = SITE_URL): string {
  return [
    `# ${p.title}`,
    "",
    `> ${p.summary}`,
    "",
    `Blog · ${p.topic} · ${p.date} · Web page: ${postUrl(p.slug, base)}`,
    "",
    ...p.sections.flatMap((s) => [
      `## ${s.heading}`,
      "",
      ...s.blocks.flatMap((b) => [block(b), ""]),
    ]),
  ].join("\n");
}

const ABOUT = [
  "# Bookalyze",
  "",
  "> Free invoicing and bookkeeping for any business, also from AI assistants (Claude, ChatGPT, Gemini, Cursor and any MCP client), and accounting and back office for marketplace sellers: Amazon, Walmart, Noon and eBay settlements in the books, payouts matched to bank deposits, stock and landed cost, cost of goods sold, channel profit and each product's profit after ads, review requests and buyer invoices, for several companies in several countries.",
  "",
  'These are Bookalyze\'s own guides and feature pages, in Markdown. They describe the app as it is: screens are named the way the app names them ("Commerce → Channel profit → By product"). Anything not built yet is said so. Numbers in examples are made up.',
  "",
];

/** The AI invoicing page (/ai-invoicing) as Markdown, for /ai-invoicing.md and /llms-full.txt. */
export function aiInvoicingMarkdown(base = SITE_URL): string {
  return [
    "# AI invoicing: create and send invoices from Claude, ChatGPT or Cursor (MCP)",
    "",
    "> Invoice a client in one sentence from an AI assistant. Bookalyze finds or adds the customer, adds your tax, shows you the draft, then issues a real invoice (your numbering, posted to your books) and emails it with a link to pay. Free, no card required.",
    "",
    `Web page: ${base}/ai-invoicing · MCP server: ${MCP_LINK}`,
    "",
    "## What happens after the sentence",
    "",
    ...FLOW.map((f, i) => `${i + 1}. **${f.title}** (\`${f.tool}\`). ${f.body}`),
    "",
    "## Things to ask",
    "",
    ...PROMPTS.map((p) => `- “${p.ask}” (\`${p.tool}\`)`),
    "",
    "## Set up",
    "",
    ...SETUP_STEPS.map((s, i) => `${i + 1}. **${s.title}.** ${s.body}`),
    "",
    `Guides: [Invoice a client from Claude](${guideUrl("invoice-from-claude", base)}.md), [Invoice a client from ChatGPT](${guideUrl("invoice-from-chatgpt", base)}.md), [Set up the Bookalyze MCP server](${guideUrl("set-up-mcp-server", base)}.md).`,
    "",
    "## Free and Pro",
    "",
    "Free invoicing ($0, no card required):",
    ...FREE_FOR_AGENTS.map((p) => `- ${p}`),
    "",
    "Invoicing Pro adds:",
    ...PRO_FOR_AGENTS.map((p) => `- ${p}`),
    "",
    "## Questions",
    "",
    ...AI_INVOICING_FAQ.flatMap((q) => [`### ${q.q}`, "", q.a, ""]),
  ].join("\n");
}

const usd = (n: number) => (n === 0 ? "free" : `US$${n}`);

/**
 * The facts an assistant is most often asked for, in one place: prices (from pricing.ts, the same
 * table as /pricing), who makes it, where it works and how to start.
 */
export function keyFacts(base = SITE_URL): string[] {
  return [
    "## Key facts",
    "",
    `- Made by Teknoffice Technologies Inc., Mississauga, Ontario, Canada. Contact: ${CONTACT_EMAIL}`,
    `- Marketplaces: ${MARKETPLACES.map((m) => m.name).join(", ")}`,
    `- Online stores: ${CONNECTED_WEBSITES.filter((w) => !w.api)
      .map((w) => w.name)
      .join(
        " and ",
      )} orders and refunds, read-only, for the Orders list, stock and cost of goods sold. Custom-built sites send their orders through the Orders API (${base}${ORDERS_API_PATH}.md). Their sales and payouts don't post to the books yet`,
    `- Seller countries with their own pages: ${COUNTRIES.map((c) => c.name).join(", ")}`,
    "- Runs in the browser; several companies per account, each with its own books, currency and team",
    "- Works from ChatGPT, Claude and Gemini through its MCP server",
    `- Sign up: ${SIGN_UP_URL}. On paid plans the first company is free for 30 days`,
    "",
    `### Prices (${base}/pricing)`,
    "",
    "Each company ticks what it uses; invoicing and the books are always included and free. Prices are per company per month in US dollars (yearly is ten months).",
    "",
    `- ${FREE_INVOICING_INFO.name}: free. ${FREE_INVOICING_INFO.forWhom}`,
    ...PLAN_PARTS.map((part) => {
      const info = PLAN_PART_INFO[part];
      const own = partPrice(part, [], "month");
      const needs = info.needs.length
        ? ` Needs ${info.needs.map((n) => PLAN_PART_INFO[n].name).join(" and ")}.`
        : "";
      const extra =
        part === "reviews"
          ? ` ${usd(Number(partPrice("reviews", ["marketplaces"], "month")))} with Marketplaces.`
          : part === "invoicing_pro"
            ? ` ${usd(Number(partPrice("invoicing_pro", ["books"], "month")))} with Books Pro.`
            : "";
      return `- ${info.name}: ${part === "reviews" || part === "invoicing_pro" ? `${usd(Number(own))} on its own` : `+${usd(Number(own))}`}.${extra}${needs} ${info.forWhom}`;
    }),
    `- Everything (Books Pro, Marketplaces, Stock, Review requests and Invoicing Pro): ${usd(Number(planSummary(["stock", "reviews"], "month").total))} per company per month`,
    `- Start with items ticked: ${SIGN_UP_URL}?plan=marketplaces,stock (names: books, marketplaces, stock, reviews, invoicing-pro; plan=invoicing for the free plan)`,
    "",
  ];
}

/** /llms.txt: what Bookalyze is, and a link to every guide and feature in Markdown. */
export function llmsTxt(base = SITE_URL): string {
  return [
    ...ABOUT,
    `Everything in one file: ${base}/llms-full.txt`,
    "",
    ...keyFacts(base),
    "## Invoicing from AI assistants",
    "",
    `- [AI invoicing](${base}/ai-invoicing.md): create and send invoices from Claude, ChatGPT, Gemini, Cursor or any MCP client, in one sentence. Free.`,
    `- MCP server: ${MCP_LINK} (Streamable HTTP; OAuth 2.1 sign-in or an API key as a Bearer token). Invoicing tools: create_invoice, issue_document, send_document, record_invoice_payment, convert_document, void_document, create_recurring_invoice, list_invoice_documents, get_invoice_document, customer_statement, ar_aging, list_tax_rates, add_tax_rate.`,
    "",
    "## Connecting a custom-built website",
    "",
    `- [Orders API](${base}${ORDERS_API_PATH}.md): the developer guide for sending a website's orders to Bookalyze with a site key: authentication, the order object, every endpoint with cURL requests and responses, errors, and TypeScript, PHP and Python clients.`,
    "",
    ...CATEGORIES.flatMap((c) => {
      const guides = GUIDES.filter((g) => g.category === c.id);
      if (!guides.length) return [];
      return [
        `## ${c.title}`,
        "",
        ...guides.map((g) => `- [${g.title}](${guideUrl(g.slug, base)}.md): ${g.summary}`),
        "",
      ];
    }),
    "## Features",
    "",
    ...FEATURES.map((f) => `- [${f.name}](${featureUrl(f.slug, base)}.md): ${f.tagline}`),
    "",
    "## Comparisons",
    "",
    ...COMPARISONS.map(
      (c) => `- [Bookalyze vs ${c.name}](${compareUrl(c.slug, base)}.md): ${c.description}`,
    ),
    "",
    "## Blog",
    "",
    ...POSTS.map((p) => `- [${p.title}](${postUrl(p.slug, base)}): ${p.summary}`),
    "",
    "## Optional",
    "",
    `- [Invoicing](${base}/invoicing): free invoicing, every document kind, templates, Pay now, and Invoicing Pro`,
    `- [Free bookkeeping](${base}/free-bookkeeping): the free books (transactions, statement uploads, reconciliation, reports) and what Books Pro adds`,
    `- [Online stores](${base}/online-stores): Shopify, WooCommerce and custom-built sites as channels`,
    `- [Shopify](${base}/online-stores/shopify): what comes in from a Shopify store, how to connect, what isn't built yet`,
    `- [WooCommerce](${base}/online-stores/woocommerce): what comes in from a WooCommerce (WordPress) store, how to connect, what isn't built yet`,
    `- [Developers](${base}/developers): the REST API and MCP server, and the Orders API for custom-built websites`,
    `- [Free invoice generator](${base}/tools/invoice-generator): make a PDF invoice online, no sign-up`,
    `- [Pricing](${base}/pricing): plans and what each includes`,
    `- [Help](${base}/help): contact and support`,
    "",
  ].join("\n");
}

/** /llms-full.txt: every guide and feature page, one after the other. */
export function llmsFullTxt(base = SITE_URL): string {
  return [
    ...ABOUT,
    ...keyFacts(base),
    aiInvoicingMarkdown(base),
    "---",
    "",
    ordersApiMarkdownCopy(base),
    "---",
    "",
    ...GUIDES.flatMap((g) => [guideMarkdown(g, base), "---", ""]),
    ...FEATURES.flatMap((f) => [featureMarkdown(f, base), "---", ""]),
    ...COMPARISONS.flatMap((c) => [comparisonMarkdown(c, base), "---", ""]),
    ...POSTS.flatMap((p) => [postMarkdown(p, base), "---", ""]),
  ].join("\n");
}
