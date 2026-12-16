import type { Post } from "./types";

export const HOW_TO_CREATE_INVOICES_WITH_AI_AGENTS: Post = {
  slug: "how-to-create-invoices-with-ai-agents",
  title: "How to create invoices with AI agents (MCP)",
  summary:
    "AI assistants like Claude and ChatGPT can now make and send real invoices, not just text that looks like one. Here's how it works with MCP, what to connect, and what to check before you let an agent near your customers.",
  date: "2026-11-30",
  topic: "AI",
  sections: [
    {
      heading: "From “write me an invoice” to an invoice that counts",
      blocks: [
        {
          p: "Ask a chatbot for an invoice and it will happily write one: a header, some lines, a total. It looks right. But it isn't numbered in your series, it isn't in your books, nobody has emailed it, and when the customer pays, nothing knows. You still have to copy it into whatever you use for invoicing.",
        },
        {
          p: "AI agents change that because they can use tools. Connect an assistant to your invoicing app and the same sentence, “Invoice Harbour Studio for 12 hours at 85 an hour plus HST”, makes the real document, in the app, under its rules. The assistant does the talking; the invoicing app keeps the record.",
        },
      ],
    },
    {
      heading: "What MCP is, in one paragraph",
      blocks: [
        {
          p: "The **Model Context Protocol (MCP)** is an open standard for connecting AI assistants to other software. An app publishes an MCP server with a list of tools, each with a name, a description and the details it needs. An assistant that supports MCP, such as Claude, ChatGPT, Gemini, Cursor or Claude Code, reads that list and calls the tools when your request needs them. You connect once, usually by pasting a link and signing in.",
        },
      ],
    },
    {
      heading: "What an invoicing agent needs to do well",
      blocks: [
        {
          p: "A good test of any AI invoicing setup is whether one plain sentence is enough. That depends less on the model and more on the tools the app gives it:",
        },
        {
          list: [
            "**Names, not IDs.** You say “Harbour Studio”, not a customer number. The tool should find the customer by name or email, and add them if they're new.",
            "**Your words or your catalog.** “12 hours of design at 85” should work, and so should “the logo package” when that's a saved item.",
            "**Tax the way you say it.** “Plus HST” or “VAT 5%” should find your rate, and ask when two could fit.",
            "**A draft first.** Nothing should reach a customer until you've seen it and said send.",
            "**Links back.** The reply should include a link to the invoice in the app and the customer's own page, so you can check it in a click.",
            "**Clear refusals.** When something's wrong, the error should say which detail and why, so the agent can fix it rather than guess.",
          ],
        },
      ],
    },
    {
      heading: "Setting it up with Bookalyze",
      blocks: [
        {
          p: "Bookalyze's free invoicing has an MCP server built in. Setting it up takes about two minutes:",
        },
        {
          steps: [
            {
              title: "Sign up for free invoicing",
              body: "No card required. Add your company's address and, if you like, your logo and colour.",
            },
            {
              title: "Connect your assistant",
              body: "Settings → AI assistants → Connect ChatGPT, Claude or Gemini copies your link and opens the assistant's connector page. In Claude Code it's one command; Cursor and VS Code install in one click.",
            },
            {
              title: "Sign in and choose",
              body: "The assistant sends you to Bookalyze to sign in. Choose read only, or read and write for invoicing, which companies, and for how long.",
            },
            {
              title: "Ask",
              body: "“Invoice Harbour Studio (accounts@harbourstudio.example) for 12 hours of design at 85.00 an hour, plus 13% HST, due in 14 days. Show me the draft first.”",
            },
          ],
        },
        {
          p: "Behind that sentence the assistant calls **create_invoice** with the customer, the line and the tax, shows you the draft, and on your yes calls **issue_document** and **send_document**. Your customer gets the PDF by email with a link to view the invoice and, if you take card payments, pay it.",
        },
      ],
    },
    {
      heading: "Beyond the first invoice",
      blocks: [
        {
          table: {
            head: ["Ask", "What happens"],
            rows: [
              [
                "“Send them a quote for 1,500, valid for 30 days.”",
                "A numbered quote, emailed. “They accepted” turns it into an invoice.",
              ],
              [
                "“Northwind paid 900 into the bank today.”",
                "The payment is recorded and the invoice marked partly paid or paid.",
              ],
              [
                "“Invoice Cedar Bookkeeping 450 every month for a year.”",
                "A recurring schedule that issues and emails each invoice.",
              ],
              [
                "“Who owes me money?”",
                "An aging list: current, 1–30, 31–60, 61–90 and over 90 days.",
              ],
              [
                "“Email Harbour Studio a statement for this year.”",
                "A statement of account as a PDF, sent to the customer.",
              ],
            ],
          },
        },
      ],
    },
    {
      heading: "What to check before you trust an agent with invoices",
      blocks: [
        {
          list: [
            "**Who it acts as.** It should act as you, with your role, never more. Bookalyze checks your role in each company on every request.",
            "**What it can change.** Start with read only if you just want answers. Give read and write when you want it to send.",
            "**Where it's recorded.** Every change should be in an audit log with the assistant's name on it.",
            "**How to stop it.** You should be able to disconnect it in one click, effective on its next request.",
          ],
        },
        {
          note: "Agents can misread. A draft-first habit (“show me before you send”) costs one message and catches a wrong amount before your customer sees it.",
          tone: "tip",
        },
      ],
    },
  ],
  guides: ["invoice-from-claude", "invoice-from-chatgpt", "set-up-mcp-server"],
  related: ["chatgpt-invoice-generator-vs-real-invoicing", "invoicing-with-claude"],
};
