import type { Post } from "./types";

export const INVOICING_WITH_CLAUDE: Post = {
  slug: "invoicing-with-claude",
  title: "Invoicing with Claude: send real invoices from a chat",
  summary:
    "Claude can create, send and follow up on invoices when it's connected to your invoicing app. A walk-through with Claude on the web, Claude Desktop and Claude Code, using Bookalyze's free invoicing.",
  date: "2026-11-30",
  topic: "AI",
  sections: [
    {
      heading: "Why invoice from Claude at all",
      blocks: [
        {
          p: "If you already spend your day in Claude, writing proposals, answering clients, planning work, then opening a separate app to invoice is a context switch. The details are usually already in the conversation: who the client is, what you did, what you agreed. Connected to Bookalyze, Claude can turn that into the real invoice without you retyping it.",
        },
      ],
    },
    {
      heading: "Connect Claude to Bookalyze",
      blocks: [
        {
          steps: [
            {
              title: "On the web, desktop or phone",
              body: "In Bookalyze, Settings → AI assistants → Connect Claude opens Claude's Add custom connector with Bookalyze's name and link filled in. Select Add, then sign in to Bookalyze when Claude asks and choose what it may do. On Team and Enterprise plans, an owner adds the connector once first.",
            },
            {
              title: "In Claude Code",
              body: "Run claude mcp add --transport http bookalyze https://app.bookalyze.com/api/mcp, then type /mcp, choose bookalyze and sign in.",
            },
          ],
        },
        {
          note: "In a chat, select + → Connectors and check Bookalyze is switched on. Mentioning Bookalyze in your message helps Claude pick it.",
          tone: "tip",
        },
      ],
    },
    {
      heading: "A first invoice, start to finish",
      blocks: [
        { p: "The names and amounts here are made up. You write:" },
        {
          code: "Invoice Harbour Studio (accounts@harbourstudio.example) for 12 hours of design at 85.00 an hour, plus 13% HST, due in 14 days. Show me the draft, then email it.",
        },
        {
          p: "Claude calls Bookalyze's **create_invoice**: Harbour Studio is found by email or added as a new customer, the line is written from your words, and “13% HST” finds your HST rate. Claude replies with the draft: 12 × 85.00 = 1,020.00, HST 132.60, total 1,152.60, due in 14 days, with a link to open it in Bookalyze.",
        },
        {
          p: "You say “send it”. Claude issues the invoice, which takes your next number and posts to your books, and emails it with the PDF and a link to the invoice's own page. The reply includes that link, so you can see exactly what your client sees.",
        },
      ],
    },
    {
      heading: "Things Claude is good at here",
      blocks: [
        {
          list: [
            "**Invoicing from the conversation.** “Invoice them for what we agreed above” works when the scope is in the chat.",
            "**Batches.** “Invoice each of these five clients for October's retainer” becomes five drafts to check together.",
            "**Follow-ups.** “Which invoices are overdue? Draft a polite note for each.” Claude reads the list from Bookalyze and writes the words.",
            "**Quotes to invoices.** “Harbour Studio accepted the quote. Invoice it.”",
            "**Questions.** “What did Northwind pay us this year?” or “Who owes me the most?”",
          ],
        },
      ],
    },
    {
      heading: "What stays in your hands",
      blocks: [
        {
          p: "Claude acts as you and only within what you chose when you connected: read only or read and write, some companies or all. It asks before changing anything, Bookalyze's tools tell it to show you the draft before sending, and every change it makes is in the company's audit log with its name on it. Disconnect it in Settings → AI assistants and it stops on its next request.",
        },
        {
          p: "Your numbering, tax maths and books are Bookalyze's job, not Claude's. Claude can't skip a number, round tax differently or post an invoice that doesn't balance, because the same checks run as when you click the button yourself.",
        },
      ],
    },
    {
      heading: "What it costs",
      blocks: [
        {
          p: "Nothing to start. AI invoicing is part of Bookalyze's free invoicing, no card required. Claude's own plan applies on Claude's side; custom connectors work on every Claude plan, and Claude's Free plan includes one. Invoicing Pro adds bulk invoicing, your own templates and custom fields, and no platform fee on card payments.",
        },
      ],
    },
  ],
  guides: ["invoice-from-claude", "set-up-mcp-server", "ai-assistant-safety"],
  related: ["how-to-create-invoices-with-ai-agents", "chatgpt-invoice-generator-vs-real-invoicing"],
};
