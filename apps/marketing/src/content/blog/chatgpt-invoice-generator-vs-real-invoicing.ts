import type { Post } from "./types";

export const CHATGPT_INVOICE_GENERATOR_VS_REAL_INVOICING: Post = {
  slug: "chatgpt-invoice-generator-vs-real-invoicing",
  title: "ChatGPT as an invoice generator vs real invoicing",
  summary:
    "ChatGPT can write an invoice in seconds. Whether that's enough depends on what happens next: numbering, tax, sending, getting paid and your books. Here's where a chatbot invoice stops, and how to keep ChatGPT while fixing the gaps.",
  date: "2026-11-30",
  topic: "Comparisons",
  sections: [
    {
      heading: "What ChatGPT does well",
      blocks: [
        {
          p: "Give ChatGPT your details and it will lay out a tidy invoice: your name, the client's, a few lines, tax and a total. It can format it as a table, a document or code for a PDF. For a one-off invoice to a friend's business, that may be all you need.",
        },
        {
          p: "It's also good at the words around invoicing: a polite payment reminder, a note explaining a price change, a reply to a client who's querying a line.",
        },
      ],
    },
    {
      heading: "Where a chatbot invoice stops",
      blocks: [
        {
          table: {
            head: ["", "ChatGPT alone", "ChatGPT connected to invoicing"],
            rows: [
              [
                "Invoice number",
                "Whatever it writes; it doesn't know your last one",
                "Your next number in your series, never repeated",
              ],
              ["Customer", "Typed in each time", "Found by name or email, saved for next time"],
              [
                "Tax",
                "Worked out in the chat; check every figure",
                "Your saved rates, worked out exactly in your currency",
              ],
              ["Sending", "You copy it into an email", "Emailed with the PDF and a link to pay"],
              ["Getting paid", "You watch your bank", "Card payment link; payments recorded"],
              ["Your books", "Nothing", "Posted: receivable, sales and tax"],
              ["Who owes you", "You keep a list", "Ask, and get an aging report"],
            ],
          },
        },
        {
          note: "Tax maths in a chat can look right and be off by a cent or a rule. If you use a chatbot invoice, check the totals yourself, and check your country's invoice rules with your adviser.",
          tone: "caution",
        },
      ],
    },
    {
      heading: "Keep ChatGPT, add the record",
      blocks: [
        {
          p: "You don't have to choose. ChatGPT supports custom connectors (MCP servers), so it can use an invoicing app's tools directly. With Bookalyze connected, you still write “Invoice Northwind Prints for 250 flyers at 0.80 each and a 45.00 design fee, plus 5% GST”, and ChatGPT makes the real invoice in Bookalyze, shows you the draft and sends it when you say so.",
        },
        {
          steps: [
            {
              title: "Start free invoicing in Bookalyze",
              body: "No card required. Add your address and your logo.",
            },
            {
              title: "Add Bookalyze to ChatGPT",
              body: "Settings → AI assistants → Connect ChatGPT copies your link and opens ChatGPT. Add a custom MCP server named Bookalyze with that link, then sign in to Bookalyze.",
            },
            {
              title: "Ask for the invoice",
              body: "ChatGPT asks before changing anything. Say yes to the draft, then “send it”.",
            },
          ],
        },
        {
          p: "Custom connectors depend on your ChatGPT plan and workspace settings. If you don't see the option, ask your workspace admin.",
        },
      ],
    },
    {
      heading: "No ChatGPT? A free generator still works",
      blocks: [
        {
          p: "For a single invoice without signing up, Bookalyze's free invoice generator at bookalyze.com/tools/invoice-generator makes a PDF in your browser, with templates for UAE tax invoices, Canadian HST invoices, freelancers and US invoices. When you're sending invoices every month, free invoicing keeps the numbering, customers and payments for you.",
        },
      ],
    },
  ],
  guides: ["invoice-from-chatgpt", "set-up-mcp-server", "invoicing-first-invoice"],
  related: ["how-to-create-invoices-with-ai-agents", "free-vs-paid-invoicing-software"],
};
