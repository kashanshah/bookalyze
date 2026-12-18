import { BILLING_PACKAGES, FREE_PLATFORM_FEE_PERCENT, mcpUrl } from "@bookalyze/core";
import { APP_URL } from "../lib/site";

/**
 * The AI invoicing page (bookalyze.com/ai-invoicing): invoicing from Claude, ChatGPT, Cursor and
 * any MCP client. Kept as data so the page, its structured data and /llms.txt say the same thing.
 * Every tool named here exists on the MCP server (apps/web/src/server/api/ops/invoicing*.ts).
 * Names, emails and amounts are made up.
 */

export const MCP_LINK = mcpUrl(APP_URL);

const dollars = (amount: string) => `$${amount.replace(/\.00$/, "")}`;
const PRO = BILLING_PACKAGES.invoicing_pro;

/** What happens after the one sentence, in order, with the tool that does it. */
export const FLOW: readonly { title: string; body: string; tool: string }[] = [
  {
    title: "Finds the customer, or adds them",
    body: "By email first, then by name. Harbour Studio and Harbour Studio Inc. with one address stay one customer.",
    tool: "create_invoice",
  },
  {
    title: "Writes the lines",
    body: "From your saved items by name, with their price and tax, or straight from your words: 12 hours at 85.00.",
    tool: "list_invoice_items",
  },
  {
    title: "Adds the right tax",
    body: "Say “HST”, “VAT 5%” or “13%” and it finds your rate. Not set up yet? Your assistant can add it.",
    tool: "add_tax_rate",
  },
  {
    title: "Shows you the draft",
    body: "Customer, lines, tax, total and due date, before anything leaves. Change it in plain words.",
    tool: "get_invoice_document",
  },
  {
    title: "Issues and sends it, when you say so",
    body: "Your next number, posted to the books, emailed with the PDF and a link to view and pay online.",
    tool: "send_document",
  },
];

/** Things to ask once connected, each with the tool it uses. */
export const PROMPTS: readonly { ask: string; tool: string }[] = [
  {
    ask: "Send Harbour Studio a quote for the brand guidelines, 1,500 plus HST, valid for 30 days.",
    tool: "create_invoice",
  },
  { ask: "They accepted. Turn the quote into an invoice and send it.", tool: "convert_document" },
  {
    ask: "Northwind Prints paid 900 into the bank today. Record it against their invoice.",
    tool: "record_invoice_payment",
  },
  {
    ask: "Invoice Cedar Bookkeeping 450 on the 1st of every month for a year.",
    tool: "create_recurring_invoice",
  },
  {
    ask: "Make Harbour Studio's care plan a monthly subscription they can cancel any time.",
    tool: "create_recurring_invoice",
  },
  { ask: "Who owes me money, and how late is it?", tool: "ar_aging" },
  { ask: "Email Harbour Studio a statement for this year.", tool: "send_customer_statement" },
  { ask: "Void INV-0041, it went out twice.", tool: "void_document" },
  {
    ask: "Which invoices are overdue? Email each one to the customer again.",
    tool: "send_document",
  },
];

/** Setting up: the same three steps whichever assistant. */
export const SETUP_STEPS: readonly { title: string; body: string }[] = [
  {
    title: "Start invoicing free",
    body: "Sign up, add your company and your logo. No card required.",
  },
  {
    title: "Connect your assistant",
    body: `In Bookalyze, Settings → AI assistants → Connect. It copies your link (${MCP_LINK}) and opens your assistant's connector page. Developers: one command or one click.`,
  },
  {
    title: "Sign in and ask",
    body: "Your assistant sends you to Bookalyze to sign in and choose what it may do. Then ask it to invoice someone.",
  },
];

/** Free and Pro, as far as agents are concerned. */
export const FREE_FOR_AGENTS: readonly string[] = [
  "The MCP server and the REST API, on the free plan",
  "Invoices, quotes, credit notes, receipts and every other document",
  "Sending by email with a PDF and a link to view and pay",
  "Payments, recurring invoices, statements and who owes you what",
  "Six built-in templates with your logo and colour",
];

export const PRO_FOR_AGENTS: readonly string[] = [
  "Up to 50 invoices in one call, from a list or a CSV (bulk_create_invoices)",
  "Your own templates and custom fields, by name in create_invoice",
  `No platform fee on card payments (free adds ${FREE_PLATFORM_FEE_PERCENT}%)`,
  "Late fees, early-payment discounts and your own reminder emails",
];

export const AI_INVOICING_FAQ: readonly { q: string; a: string }[] = [
  {
    q: "Can Claude create invoices?",
    a: "Yes. Connect Claude to Bookalyze once (a custom connector in Claude's settings, or one command in Claude Code), then ask in plain words: “Invoice Harbour Studio for 12 hours at 85 an hour plus HST.” Claude makes the invoice in Bookalyze, shows you the draft and sends it when you say so.",
  },
  {
    q: "Can ChatGPT send invoices?",
    a: "Yes, with Bookalyze connected as a custom connector (an MCP server) in ChatGPT's settings. ChatGPT then creates real invoices with your numbering, tax and branding, and emails them from Bookalyze. Custom connectors depend on your ChatGPT plan and workspace settings.",
  },
  {
    q: "What is MCP?",
    a: "The Model Context Protocol: an open standard that lets an AI assistant use another app's tools. Bookalyze's MCP server gives Claude, ChatGPT, Gemini, Cursor and other clients tools such as create_invoice, send_document and record_invoice_payment.",
  },
  {
    q: "Isn't a ChatGPT invoice the same thing?",
    a: "A chatbot on its own can write something that looks like an invoice. It doesn't keep your numbering, save the customer, work out tax the way your tax office wants, email the PDF, take a card payment or know the invoice was paid. With Bookalyze connected, the assistant does the talking and Bookalyze keeps the record.",
  },
  {
    q: "Will it send anything without asking me?",
    a: "Assistants ask before acting for you, and Bookalyze's tools tell them to show you the draft before sending. You also choose when you connect: read only, or read and write. Every change is in your audit log, marked with the assistant that made it.",
  },
  {
    q: "Is it free?",
    a: `Yes. AI invoicing is part of free invoicing, no card required: create, send, record payments, recurring invoices and statements. Invoicing Pro (${dollars(PRO.monthly)} a month) adds bulk invoicing, your own templates and custom fields, and no platform fee on card payments.`,
  },
  {
    q: "Which assistants does it work with?",
    a: "Claude (web, desktop and mobile), ChatGPT, Gemini, Claude Code, Cursor, VS Code with GitHub Copilot, Gemini CLI, and any other client that speaks MCP. Scripts can use the same tools through the REST API with an API key.",
  },
  {
    q: "Can I use my own invoice design?",
    a: "Your logo and colour work on every plan. With Invoicing Pro, design your own template or upload HTML and CSS, then ask for it by name: “Use the Studio template.”",
  },
];
