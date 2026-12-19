import { ASSISTANTS, type AssistantId, mcpUrl } from "@bookalyze/core";
import { APP_URL } from "../../lib/site";
import type { Block, Guide } from "./types";

/**
 * AI assistants: ChatGPT, Claude, Gemini and coding assistants working in the books through
 * Bookalyze's MCP server. The steps come from the app's own list (packages/core site/assistants),
 * so the guides and Settings → AI assistants always say the same thing.
 */

const LINK = mcpUrl(APP_URL);
const ICON = `${APP_URL.replace(/\/$/, "")}/connector-icon.png`;

function assistant(id: AssistantId) {
  const a = ASSISTANTS.find((x) => x.id === id);
  if (!a) throw new Error(`No assistant ${id}`);
  return a;
}

/** The assistant's own steps, numbered, with the Bookalyze link filled in. */
function connectSteps(id: AssistantId): Block[] {
  const a = assistant(id);
  return [
    { where: "Settings → AI assistants → Connect " + a.name },
    {
      steps: [
        {
          title: `Copy the link and open ${a.name}`,
          body: `In Bookalyze, **Connect ${a.name}** copies your connection link (${LINK}) and opens ${a.name}'s connector settings in a new tab.`,
        },
        ...a.steps.map((s) => ({
          title: s.replace("{link}", LINK).replace("{icon}", `(${ICON})`),
          body: "",
        })),
      ],
    },
    ...(a.note ? [{ note: a.note }] : []),
  ];
}

const CONSENT: Block = {
  list: [
    "**What it may do:** read only (see transactions, balances and reports) or read and write (also categorise, reconcile, upload statements and post entries).",
    "**Which companies:** all of yours, including ones you join later, or just the ones you tick.",
    "**How long:** 30 days, 90 days, a year, or until you disconnect it.",
  ],
};

const FIRST_QUESTIONS: Block = {
  list: [
    "“List my Bookalyze companies.”",
    "“What was my profit last month, and what changed from the month before?”",
    "“Which transactions are still uncategorised? Suggest a category for each.”",
    "“Reconcile Wise CAD to today's balance of 12,480.55.”",
  ],
};

const CHECK: Block = {
  check: [
    "Settings → AI assistants shows the assistant as **Connected**",
    "Asked “List my Bookalyze companies”, it answers with your companies",
    "Anything it changes is in the company's audit log, marked with its name",
  ],
};

/** Invoicing guides: what to have before the first prompt. */
const INVOICE_BEFORE: Block = {
  list: [
    "A Bookalyze company with Invoicing. Free invoicing is enough: no card required.",
    "Your company's registered address (Entity & compliance → Profile) and, if you like, your logo and colour (Entity & compliance → Brand), so the invoice looks like yours.",
    "Your assistant connected with **read and write** for that company (below).",
  ],
};

/** What the assistant does with one sentence, tool by tool. */
const INVOICE_FLOW: Block = {
  steps: [
    {
      title: "Finds the customer, or adds them",
      body: "By email first, then by name, so “Harbour Studio Inc.” with a known email is still the same customer. A new one is added with the name, email and address you gave (**create_invoice**).",
    },
    {
      title: "Writes the lines",
      body: "From your saved items by name, with their price and tax (**list_invoice_items**), or from your words: 12 hours at 85.00.",
    },
    {
      title: "Adds the tax",
      body: "“HST”, “VAT 5%” or “13%” finds the matching rate (**list_tax_rates**). If two could fit, it asks which.",
    },
    {
      title: "Shows you the draft",
      body: "The customer, each line, tax, total and due date, with a link to open it in Bookalyze. Change anything in plain words.",
    },
    {
      title: "Issues and sends it, when you say so",
      body: "It takes your next number and posts to the books (**issue_document**), then emails the PDF with a link to the invoice's own page, where your customer can pay by card if you take card payments (**send_document**).",
    },
  ],
};

const INVOICE_NO_TAX: Block = {
  p: "A company that only uses Invoicing starts without tax rates. Ask your assistant to add the one you charge, for example “Add HST at 13%” or “Add VAT at 20%” (**add_tax_rate**). Where your country has a standard rate (Canada's GST and HST, the UAE's VAT), Bookalyze uses it with its usual name. Bookalyze doesn't decide which tax applies to you: check with your accountant if you're not sure.",
};

const INVOICE_MORE: Block = {
  list: [
    "“Send Harbour Studio a quote for the brand guidelines, 1,500 plus HST, valid for 30 days.” Then: “They accepted. Turn it into an invoice and send it.” (**convert_document**)",
    "“Northwind Prints paid 900 into the bank today. Record it against their invoice.” (**record_invoice_payment**)",
    "“Invoice Cedar Bookkeeping 450 on the 1st of every month for a year.” (**create_recurring_invoice**)",
    "“Who owes me money, and how late is it?” (**ar_aging**)",
    "“Email Harbour Studio a statement for this year.” (**send_customer_statement**)",
    "“Void INV-0041, it went out twice.” (**void_document**)",
  ],
};

const INVOICE_CHECK: Block = {
  check: [
    "The draft in Invoicing → Invoices before you say send",
    "After sending, the invoice marked **Sent**, with its number, and a link to its page in the reply",
    "The company's audit log records the invoice and the send, marked with the assistant",
  ],
};

const INVOICE_PLANS: Block = {
  note: "Everything here is on free invoicing. Invoicing Pro adds up to 50 invoices in one request (bulk_create_invoices), your own templates and custom fields by name, and no platform fee on card payments. When a request needs Pro, the assistant gets a link to add it and tells you.",
};

export const AI_GUIDES: readonly Guide[] = [
  {
    slug: "connect-ai-assistant",
    category: "ai",
    title: "Use Bookalyze from ChatGPT, Claude or Gemini",
    summary:
      "Connect your AI assistant in a minute, then ask about your books in plain words or have it do the bookkeeping, under the same rules as the app.",
    sections: [
      {
        heading: "What it is",
        blocks: [
          {
            p: "Bookalyze has a connector that AI assistants understand (an **MCP server**). Once your assistant is connected, it can read your real numbers and, if you allow it, do the work: categorise transactions, reconcile a bank account, upload a statement, post a journal entry or pull any report. You just ask.",
          },
          {
            p: "It doesn't copy your books anywhere. Each question is answered live from Bookalyze, as you, and only within what you approved.",
          },
        ],
      },
      {
        heading: "Connect in a minute",
        blocks: [
          { where: "Settings → AI assistants (or your account menu → Connect AI assistants)" },
          {
            steps: [
              {
                title: "Choose your assistant",
                body: "**Connect ChatGPT**, **Connect Claude** or **Connect Gemini**. One click copies your link and opens the assistant's connector settings.",
              },
              {
                title: "Paste the link there",
                body: `Add a custom connector named Bookalyze with the link ${LINK}. The assistant's own guide below says exactly where to click.`,
              },
              {
                title: "Sign in to Bookalyze and choose",
                body: "The assistant sends you to Bookalyze. Choose what it may do and select **Allow access**. You're back in the assistant, connected.",
              },
            ],
          },
          {
            note: "There's no key or password to copy. The assistant signs in to Bookalyze like an app on your phone would, and you can disconnect it at any time.",
            tone: "tip",
          },
        ],
      },
      { heading: "What you choose when you connect", blocks: [CONSENT] },
      {
        heading: "Which assistants",
        blocks: [
          {
            table: {
              head: ["Assistant", "How it connects"],
              rows: [
                ["ChatGPT", "A custom connector in ChatGPT's settings"],
                ["Claude (web, desktop, mobile)", "A custom connector in Claude's settings"],
                ["Gemini", "A custom app in the Gemini web app, then on your phone too"],
                ["Claude Code", "One command in your terminal, then /mcp to sign in"],
                ["Cursor and VS Code", "One click on Add to Cursor or Add to VS Code"],
                ["Gemini CLI", "One command, then /mcp auth bookalyze"],
              ],
            },
          },
        ],
      },
      { heading: "Try asking", blocks: [FIRST_QUESTIONS] },
      { heading: "What you should see", blocks: [CHECK] },
    ],
    related: ["connect-chatgpt", "connect-claude", "connect-gemini", "ai-assistant-safety"],
  },
  {
    slug: "connect-chatgpt",
    category: "ai",
    title: "Connect ChatGPT to your books",
    summary:
      "Add Bookalyze to ChatGPT as a custom connector, sign in, and ask ChatGPT about your profit, transactions and bank accounts.",
    sections: [
      { heading: "Connect", blocks: connectSteps("chatgpt") },
      { heading: "What you choose when you connect", blocks: [CONSENT] },
      {
        heading: "Using it",
        blocks: [
          {
            p: "Ask in any chat, or mention Bookalyze to make sure ChatGPT uses it. ChatGPT asks before it changes anything, and only if you allowed read and write.",
          },
          FIRST_QUESTIONS,
        ],
      },
      { heading: "What you should see", blocks: [CHECK] },
    ],
    related: ["connect-ai-assistant", "ai-assistant-month-end", "ai-assistant-safety"],
  },
  {
    slug: "connect-claude",
    category: "ai",
    title: "Connect Claude to your books",
    summary:
      "Add Bookalyze to Claude on the web, desktop or phone, or to Claude Code in one command, and work on your books in conversation.",
    sections: [
      { heading: "Claude on the web, desktop and mobile", blocks: connectSteps("claude") },
      {
        heading: "Claude Code",
        blocks: [
          { p: "In a terminal, run:" },
          { code: assistant("claude-code").command?.(LINK) ?? "" },
          { p: assistant("claude-code").after ?? "" },
        ],
      },
      { heading: "What you choose when you connect", blocks: [CONSENT] },
      { heading: "Try asking", blocks: [FIRST_QUESTIONS] },
      { heading: "What you should see", blocks: [CHECK] },
    ],
    related: ["connect-ai-assistant", "ai-assistant-month-end", "ai-assistant-safety"],
  },
  {
    slug: "connect-gemini",
    category: "ai",
    title: "Connect Gemini to your books",
    summary:
      "Add Bookalyze to the Gemini app as a custom app, or to Gemini CLI, and ask Gemini about your books from the web or your phone.",
    sections: [
      { heading: "The Gemini app", blocks: connectSteps("gemini") },
      {
        heading: "Gemini CLI",
        blocks: [
          { p: "In a terminal, run:" },
          { code: assistant("gemini-cli").command?.(LINK) ?? "" },
          { p: assistant("gemini-cli").after ?? "" },
        ],
      },
      { heading: "What you choose when you connect", blocks: [CONSENT] },
      { heading: "Try asking", blocks: [FIRST_QUESTIONS] },
      { heading: "What you should see", blocks: [CHECK] },
    ],
    related: ["connect-ai-assistant", "ai-assistant-month-end", "ai-assistant-safety"],
  },
  {
    slug: "ai-assistant-month-end",
    category: "ai",
    title: "Month-end with an AI assistant: what to ask",
    summary:
      "A month's close done in conversation: catch up the bank, categorise, reconcile, post the marketplaces and read the results, with you approving each step.",
    sections: [
      {
        heading: "Before you start",
        blocks: [
          {
            p: "Connect your assistant with **read and write** for the company you're closing (see Use Bookalyze from ChatGPT, Claude or Gemini). Everything below is something you could do in the app; the assistant just does the clicking.",
          },
        ],
      },
      {
        heading: "The close, one question at a time",
        blocks: [
          {
            steps: [
              {
                title: "Catch up the bank",
                body: "“Sync Wise for Maple Goods, then upload this RBC statement. Show me a dry run first.”",
              },
              {
                title: "Categorise",
                body: "“List October's uncategorised transactions and suggest a category for each, based on how I categorised similar ones.” Then: “Go ahead with all but the third.”",
              },
              {
                title: "Reconcile",
                body: "“Reconcile RBC Chequing to the October 31 statement balance of 24,118.07 and tell me what doesn't match.”",
              },
              {
                title: "Read the month",
                body: "“Show October's profit and loss next to September's, and explain the three biggest changes.”",
              },
            ],
          },
          {
            note: "Closed periods, reconciled lines and balanced entries are checked for every change, exactly as when you click. If something isn't allowed, the assistant is told why, in plain words.",
            tone: "tip",
          },
        ],
      },
      {
        heading: "What you should see",
        blocks: [
          {
            check: [
              "No uncategorised transactions left for the month",
              "Each bank account reconciled to its statement",
              "Every change in the audit log, marked with the assistant",
            ],
          },
        ],
      },
    ],
    related: ["connect-ai-assistant", "ai-assistant-safety", "month-end-for-sellers"],
  },
  {
    slug: "ai-invoice-in-one-prompt",
    category: "ai",
    title: "Send a buyer's invoice with one prompt",
    summary:
      "Give your AI assistant an Amazon order number and the buyer's name, and it drafts the invoice, shows it to you, saves it and sends it to the buyer through Amazon. No screens, no copying.",
    sections: [
      {
        heading: "What it is",
        blocks: [
          {
            p: "A buyer asks for an invoice. Instead of finding the order, opening it and filling in the form, you tell your assistant the **Amazon order number**. It finds the order in the right company, draws the invoice from it, shows you the draft and, when you say so, sends it to the buyer through Amazon's messaging.",
          },
          {
            p: "It's the same invoice you'd make on the order page: your company's details, brand and numbering, a tax invoice when you're registered and a plain invoice when you're not, in English and Arabic.",
          },
        ],
      },
      {
        heading: "Before you start",
        blocks: [
          {
            list: [
              "Your assistant connected with **read and write** for the company that sold the order (see Use Bookalyze from ChatGPT, Claude or Gemini). You need to be an owner or admin there.",
              "Amazon connected, with the **Buyer Communication** role for sending. With **Tax Invoicing** too, Bookalyze fills in the buyer's name and tax number from Amazon.",
              "Your company's registered address in Entity & compliance → Profile.",
            ],
          },
        ],
      },
      {
        heading: "The prompt",
        blocks: [
          { p: "One message is enough:" },
          {
            code: "Generate and send the invoice for Amazon order 402-1234567-7654321 in Bookalyze for Maple Goods UAE.\nBuyer: Sara Ahmed, Business Bay, Dubai, United Arab Emirates.",
          },
          {
            p: "Leave the buyer out if Amazon has their details, or if the buyer didn't give any. The assistant tells you when Amazon had nothing.",
          },
        ],
      },
      {
        heading: "What the assistant does",
        blocks: [
          {
            steps: [
              {
                title: "Finds the order",
                body: "By its Amazon order number, in the company you named. If the order isn't there yet, it syncs your orders and tries again. If two orders share the number, it asks which one you mean.",
              },
              {
                title: "Shows you the draft",
                body: "Your company's details, the buyer, each line with its SKU and price, any shipping or discount, tax and the total, and whether it will be a tax invoice. Change anything in plain words: “Add her company, Al Noor Trading.”",
              },
              {
                title: "Saves it",
                body: "The invoice takes your next number (INV-0001, or your own format) and the PDF is kept on the order. Saving again later corrects it and keeps the number.",
              },
              {
                title: "Sends it, when you say so",
                body: "The PDF goes to the buyer through Amazon's invoice message. The order shows when it was sent and by whom, and the buyer's open invoice request closes.",
              },
            ],
          },
          {
            note: "Assistants ask before sending anything on your behalf. Say “send” when the draft looks right, or ask to see the draft first and decide then.",
            tone: "tip",
          },
          {
            note: "To see the PDF itself, open the order in Bookalyze (Commerce → Orders) and select Download. The assistant shows you what's on it, line by line.",
          },
        ],
      },
      {
        heading: "More you can ask",
        blocks: [
          {
            list: [
              "“Invoice these orders and show me each one before sending: 402-…, 403-…, 405-….”",
              "“Correct the invoice for order 402-1234567-7654321: her address is Al Barsha 1, Dubai.” It keeps its number.",
              "“Show me the invoice for order 402-1234567-7654321.”",
            ],
          },
        ],
      },
      {
        heading: "What you should see",
        blocks: [
          {
            check: [
              "The assistant replies with the invoice number and when it was sent",
              "The order in Commerce → Orders shows the invoice, a Download button and **Sent**",
              "The company's audit log records the invoice and the send, marked with the assistant",
            ],
          },
        ],
      },
      {
        heading: "Not yet",
        blocks: [
          {
            list: [
              "Sending through Walmart, Noon or eBay: the assistant can save the invoice, then download it from the order and send it there.",
              "Showing the PDF itself inside the chat.",
            ],
          },
        ],
      },
    ],
    related: ["buyer-invoices", "connect-ai-assistant", "invoice-requests", "ai-assistant-safety"],
  },
  {
    slug: "invoice-from-claude",
    category: "invoicing",
    title: "Invoice a client from Claude",
    summary:
      "Connect Claude to Bookalyze once, then make and send real invoices in one sentence: the customer found or added, your tax, your numbering, and a link to pay.",
    sections: [
      { heading: "Before you start", blocks: [INVOICE_BEFORE] },
      { heading: "Connect Claude", blocks: connectSteps("claude") },
      {
        heading: "Claude Code or Claude Desktop",
        blocks: [
          { p: "In Claude Code, run this once in a terminal:" },
          { code: assistant("claude-code").command?.(LINK) ?? "" },
          { p: assistant("claude-code").after ?? "" },
          {
            p: "In the Claude desktop app, add it under Plugins → Add → Add custom connector with the same link.",
          },
        ],
      },
      {
        heading: "The prompt",
        blocks: [
          { p: "One message is enough. The names and amounts here are made up:" },
          {
            code: "Invoice Harbour Studio (accounts@harbourstudio.example) for 12 hours of design at 85.00 an hour, plus 13% HST, due in 14 days. Show me the draft, then email it.",
          },
          {
            note: "In a chat, select + → Connectors and make sure Bookalyze is on. Mentioning Bookalyze in the message helps Claude pick it.",
            tone: "tip",
          },
        ],
      },
      { heading: "What Claude does", blocks: [INVOICE_FLOW] },
      { heading: "If you haven't set up tax yet", blocks: [INVOICE_NO_TAX] },
      { heading: "More you can ask", blocks: [INVOICE_MORE, INVOICE_PLANS] },
      { heading: "What you should see", blocks: [INVOICE_CHECK] },
    ],
    related: [
      "invoice-from-chatgpt",
      "set-up-mcp-server",
      "invoicing-first-invoice",
      "ai-assistant-safety",
    ],
  },
  {
    slug: "invoice-from-chatgpt",
    category: "invoicing",
    title: "Invoice a client from ChatGPT",
    summary:
      "Add Bookalyze to ChatGPT as a custom connector, then ask ChatGPT to invoice a client. It makes a real invoice in Bookalyze, shows you the draft and emails it when you say so.",
    sections: [
      { heading: "Before you start", blocks: [INVOICE_BEFORE] },
      { heading: "Connect ChatGPT", blocks: connectSteps("chatgpt") },
      {
        heading: "The prompt",
        blocks: [
          { p: "One message is enough. The names and amounts here are made up:" },
          {
            code: "Use Bookalyze to invoice Northwind Prints (billing@northwind.example) for 250 flyers at 0.80 each and a 45.00 design fee, plus 5% GST, due on receipt. Show me the draft first.",
          },
          {
            p: "ChatGPT asks before it changes anything in Bookalyze. Say yes to the draft, then say “send it” when it looks right.",
          },
        ],
      },
      { heading: "What ChatGPT does", blocks: [INVOICE_FLOW] },
      {
        heading: "A ChatGPT invoice versus a Bookalyze invoice",
        blocks: [
          {
            p: "Without a connector, ChatGPT can write text that looks like an invoice, which you then copy somewhere. With Bookalyze connected, the same request makes the real document: it takes your next number, saves the customer, posts to your books, emails the PDF and knows when it's paid.",
          },
        ],
      },
      { heading: "If you haven't set up tax yet", blocks: [INVOICE_NO_TAX] },
      { heading: "More you can ask", blocks: [INVOICE_MORE, INVOICE_PLANS] },
      { heading: "What you should see", blocks: [INVOICE_CHECK] },
    ],
    related: [
      "invoice-from-claude",
      "set-up-mcp-server",
      "invoicing-first-invoice",
      "ai-assistant-safety",
    ],
  },
  {
    slug: "set-up-mcp-server",
    category: "ai",
    title: "Set up the Bookalyze MCP server",
    summary:
      "Connect any MCP client to Bookalyze: the server address, signing in with OAuth or an API key, Claude Code, Cursor and config files, and the invoicing and marketplace stock tools an agent gets.",
    sections: [
      {
        heading: "The server",
        blocks: [
          {
            table: {
              head: ["", "Bookalyze"],
              rows: [
                ["Address", LINK],
                ["Transport", "Streamable HTTP (stateless, JSON responses)"],
                [
                  "Sign-in",
                  "OAuth 2.1 with dynamic registration (MCP authorization 2025-06-18), or an API key as a Bearer token",
                ],
                [
                  "Same tools over REST",
                  `${APP_URL.replace(/\/$/, "")}/api/v1 (OpenAPI at /api/v1/openapi.json)`,
                ],
              ],
            },
          },
          {
            p: "Every tool acts as you, with your role in each company, under the same checks as the app. A read-only connection doesn't even see the tools that change things.",
          },
        ],
      },
      {
        heading: "Chat assistants: no setup beyond the link",
        blocks: [
          { where: "Settings → AI assistants" },
          {
            p: "ChatGPT, Claude and Gemini add Bookalyze as a custom connector. **Connect** copies the link and opens the right page; the assistant then sends you to Bookalyze to sign in and choose what it may do. See Invoice a client from Claude and Invoice a client from ChatGPT.",
          },
        ],
      },
      {
        heading: "Claude Code and Gemini CLI",
        blocks: [
          { code: assistant("claude-code").command?.(LINK) ?? "" },
          { p: assistant("claude-code").after ?? "" },
          { code: assistant("gemini-cli").command?.(LINK) ?? "" },
          { p: assistant("gemini-cli").after ?? "" },
        ],
      },
      {
        heading: "Cursor and VS Code",
        blocks: [
          {
            p: "In Settings → AI assistants, **Add to Cursor** and **Add to VS Code** install Bookalyze in one click. The editor then opens Bookalyze to sign in.",
          },
        ],
      },
      {
        heading: "Any other client, or a script",
        blocks: [
          {
            p: "Clients that support MCP sign-in only need the address. For ones that don't, or for your own website, apps, scripts and CI, make an API key and send it as a header. Keep the key out of files you share:",
          },
          {
            code: `{\n  "mcpServers": {\n    "bookalyze": {\n      "type": "http",\n      "url": "${LINK}",\n      "headers": { "Authorization": "Bearer \${BOOKALYZE_API_KEY}" }\n    }\n  }\n}`,
          },
          { where: "Account → API keys → New key" },
          {
            list: [
              "**Access:** read only, or read and write. Invoicing and asking a marketplace for fresh stock need read and write.",
              "**Companies:** all of yours, or the ones you tick.",
              "**Expires:** after 30 days, 90 days, a year, or never. Revoke it any time.",
            ],
          },
          {
            note: "The key is shown once. It works as you, so treat it like a password, and give an agent its own key so you can revoke it alone.",
            tone: "caution",
          },
        ],
      },
      {
        heading: "The invoicing tools",
        blocks: [
          {
            table: {
              head: ["Tool", "What it does"],
              rows: [
                [
                  "create_invoice",
                  "Makes an invoice, quote or any other document from names: the customer by email or name (added if new), lines as free text or saved items, tax by name. Can issue and send it in the same call.",
                ],
                ["get_invoice_document", "One document with its lines, payments and links"],
                [
                  "list_invoice_documents",
                  "Documents by kind, status, customer or date; overdue ones",
                ],
                ["issue_document", "Numbers a draft and posts it to the books"],
                ["send_document", "Emails it with the PDF and a link to view and pay"],
                ["record_invoice_payment", "Money received, into a bank or cash account"],
                ["convert_document", "A quote into an invoice, an invoice into a credit note"],
                ["void_document", "Cancels an issued document and reverses what it posted"],
                [
                  "create_recurring_invoice",
                  "Repeats an invoice weekly, monthly, quarterly or yearly",
                ],
                [
                  "customer_statement, send_customer_statement",
                  "A customer's statement of account",
                ],
                ["ar_aging", "Who owes you what, and how late"],
                [
                  "list_invoice_items, list_tax_rates, add_tax_rate, list_payment_accounts",
                  "What create_invoice and record_invoice_payment can use",
                ],
                ["bulk_create_invoices", "Up to 50 invoices in one call (Invoicing Pro)"],
              ],
            },
          },
          {
            p: "Results include **appUrl** (the document in Bookalyze) and, once issued, **hostedUrl** (your customer's page) and **payNowUrl**. A refused request names the field to fix; one that needs Invoicing Pro includes an **upgradeUrl**.",
          },
        ],
      },
      {
        heading: "The marketplace stock tools",
        blocks: [
          {
            table: {
              head: ["Tool", "What it does"],
              rows: [
                [
                  "list_channel_stock",
                  'What Amazon and the other marketplaces last reported for each SKU: ASIN, title, units it can sell now, reserved, inbound, unsellable, and when it was seen. Give a channel ("Amazon.ca") for just that one.',
                ],
                [
                  "sync_channel_stock",
                  "Asks Amazon again for every SKU it holds stock for, as **Check Amazon for all SKUs** on Products does. Takes up to a minute; needs read and write.",
                ],
              ],
            },
          },
          {
            p: "Use them to keep your own shop in step with what Amazon can ship: sync, then set each product's stock from the units Amazon can sell now. Over REST they're GET and POST `/companies/{company}/channel-stock`.",
          },
        ],
      },
      {
        heading: "Check it works",
        blocks: [
          {
            check: [
              "Asked “List my Bookalyze companies”, the agent answers with your companies",
              "Asked to draft an invoice, it replies with the total and a link that opens the draft in Bookalyze",
              "The company's audit log shows what it did, marked with its name or key",
            ],
          },
        ],
      },
    ],
    related: ["connect-ai-assistant", "invoice-from-claude", "ai-assistant-safety"],
  },
  {
    slug: "api-keys",
    category: "ai",
    title: "Use an API key in your website, app or script",
    summary:
      "API keys aren't only for AI assistants. Your own shop, back office or script can read and update your books through the REST API with a key you control.",
    sections: [
      {
        heading: "What a key can do",
        blocks: [
          {
            list: [
              "Keep your shop's stock in step with what Amazon can sell (list_channel_stock and sync_channel_stock).",
              "Add transactions, upload statements and pull reports from a script.",
              "Make, issue and send invoices from your own back office.",
              "Anything else the app does, through the same actions the screens use.",
            ],
          },
        ],
      },
      {
        heading: "Make a key",
        blocks: [
          { where: "Account → API keys → New key" },
          {
            steps: [
              {
                title: "Name it after the app",
                body: 'For example "Shop stock sync", so you know which key to revoke later.',
              },
              {
                title: "Choose its access",
                body: "**Read only** to look things up. **Read and write** when the app changes something, including asking a marketplace for fresh stock or sending an invoice.",
              },
              {
                title: "Choose its companies",
                body: "Tick only the companies the app needs. The others don't exist for it.",
              },
              {
                title: "Choose when it expires",
                body: "After 30 days, 90 days, a year, or never. The app stops working when the key expires, so set a reminder or choose never and revoke it yourself.",
              },
              {
                title: "Copy the key",
                body: "It starts with bka_ and is shown once. Save it in the app's server settings, such as an environment variable.",
              },
            ],
          },
          {
            note: "Keep the key on your server. Never put it in a web page, a mobile app or a file you share: anyone who has it can act as you.",
            tone: "caution",
          },
        ],
      },
      {
        heading: "Call the API",
        blocks: [
          {
            p: "Send the key as a Bearer token. Amounts are decimal strings and dates are YYYY-MM-DD.",
          },
          {
            code: `curl ${APP_URL.replace(/\/$/, "")}/api/v1/companies \\\n  -H "Authorization: Bearer $BOOKALYZE_API_KEY"`,
          },
          {
            p: "Every route and its input is in the OpenAPI document at /api/v1/openapi.json. The developers page has more examples.",
          },
        ],
      },
      {
        heading: "Check it works",
        blocks: [
          {
            check: [
              "The call above lists your companies, or only the ones you ticked",
              "Account → API keys shows when the key was last used",
              "Each change the app makes is in the company's audit log, marked with the key",
            ],
          },
        ],
      },
    ],
    related: ["set-up-mcp-server", "ai-assistant-safety", "stock-overview"],
  },
  {
    slug: "ai-assistant-safety",
    category: "ai",
    title: "What an AI assistant can and can't do in your books",
    summary:
      "An assistant acts as you and never more, only within what you approved, under the app's own rules, with every change recorded. And you can disconnect it at any time.",
    sections: [
      {
        heading: "The rules it works under",
        blocks: [
          {
            list: [
              "**It acts as you.** Your role in each company applies. A member can't do an owner's job through an assistant.",
              "**Only what you approved.** Read-only assistants can't change anything, and they don't even see the tools that would.",
              "**Only the companies you chose.** Others don't exist for it.",
              "**The app's own checks.** Closed periods, reconciled lines, balanced entries and your plan's limits apply to every change.",
              "**On the record.** Each change is in the company's audit log, marked with the assistant that made it.",
            ],
          },
        ],
      },
      {
        heading: "How it signs in",
        blocks: [
          {
            p: "Assistants sign in with Bookalyze using OAuth, the standard behind “Sign in with Google”. Bookalyze never sees your assistant's password, and the assistant never sees yours. It gets a pass that works for an hour at a time, renewed while the connection lasts.",
          },
          {
            p: "Only you can connect an assistant, on Bookalyze's own page, signed in. An assistant can't connect other assistants or make API keys.",
          },
        ],
      },
      {
        heading: "Disconnecting",
        blocks: [
          { where: "Settings → AI assistants → Connected now → Disconnect" },
          { p: "It stops working at once, on its very next request." },
        ],
      },
    ],
    related: ["connect-ai-assistant", "ai-assistant-month-end"],
  },
];
