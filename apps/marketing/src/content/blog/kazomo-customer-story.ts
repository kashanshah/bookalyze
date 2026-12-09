import type { Post } from "./types";

export const KAZOMO_CUSTOMER_STORY: Post = {
  slug: "kazomo-customer-story",
  title: "Kazomo: two companies, four marketplaces, one set of books each",
  summary:
    "Kazomo sells kitchenware on Amazon, eBay and Noon from a Canadian company and a UAE company. Here's how it keeps both sets of books in Bookalyze, agreeing with the banks and the marketplaces.",
  date: "2026-12-10",
  topic: "Customer story",
  sections: [
    {
      heading: "About Kazomo",
      blocks: [
        {
          p: "[Kazomo](https://www.kazomo.com) is a kitchenware brand. It sells double-walled glass coffee cups and dual-surface cutting boards, and V60 coffee kits in the UAE.",
        },
        {
          p: "Kazomo is run by the same team that builds Bookalyze, so it was our first real test: if Bookalyze couldn't keep Kazomo's books straight, it wasn't ready for anyone else's.",
        },
      ],
    },
    {
      heading: "The problem",
      blocks: [
        {
          p: "Kazomo is two companies in two countries, selling on four channels, in two currencies:",
        },
        {
          table: {
            head: ["Company", "Books in", "Sells on", "Banks"],
            rows: [
              [
                "Kazomo Canada",
                "CAD",
                "Amazon.ca, and eBay Canada (dropship, no stock of its own)",
                "Wise (multi-currency) and RBC",
              ],
              ["Kazomo UAE", "AED", "Amazon.ae, and Noon UAE (Fulfilled by Noon)", "Wio"],
            ],
          },
        },
        {
          list: [
            "**Settlements don't equal deposits.** Amazon and Noon pay out one net amount after fees and refunds, so no single bank line tells you what was sold or what it cost to sell it.",
            "**Stock is paid for long before it's sold.** Goods come from suppliers on Alibaba, with deposits paid before anything arrives, and the cost of a sale depends on which shipment it came from.",
            "**Money moves between the two companies.** Paying a UAE supplier from Canada, or topping up one company from the other, isn't income, an expense or the owner's money.",
            "**The UAE store had years of history.** Amazon.ae sales went back to 2023, before any of it was in proper books.",
          ],
        },
      ],
    },
    {
      heading: "How Kazomo uses Bookalyze",
      blocks: [
        {
          p: "**Two companies, one login.** Kazomo Canada and Kazomo UAE are separate companies in Bookalyze, each with its own currency, tax, chart of accounts and connections.",
        },
        {
          p: "**Banks.** Wise is connected and syncs on its own, in every currency the account holds. Wio statements are uploaded as files. Each account is reconciled to its statement.",
        },
        {
          p: "**Settlements posted gross.** Every Amazon and Noon settlement is posted with sales, fees and refunds as separate lines, not one net figure. Each payout is then matched to the deposit that landed in the bank, so the marketplace balance and the bank agree.",
        },
        {
          p: "**Stock and cost of goods.** Stock is bought through purchase orders. Supplier deposits sit as a prepayment until the goods arrive, then become stock. Cost of goods sold is worked out first in, first out, so each sale carries the cost of the shipment it came from.",
        },
        {
          p: "**Money between the companies.** Transfers between Kazomo Canada and Kazomo UAE are booked as an intercompany loan: a Due from account in the company that sends the money and a Due to account in the one that receives it. The two always mirror each other, and neither company's profit or owner's equity is touched.",
        },
        {
          p: "**The history.** The UAE company's books were rebuilt back to when the Amazon store started in 2023, from Amazon's settlement files, so every year has the same detail as this one.",
        },
      ],
    },
    {
      heading: "What Kazomo gets",
      blocks: [
        {
          list: [
            "**Books that agree with the banks and the channels.** Every bank account reconciles to its statement, and every payout is tied to a settlement.",
            "**Profit per channel.** What Amazon.ca, eBay, Amazon.ae and Noon each make after fees, refunds and the real cost of the goods sold.",
            "**Two companies that stay separate.** Each has its own books in its own currency, with the money between them visible as a loan rather than lost in drawings.",
          ],
        },
        {
          p: "If your business looks like Kazomo's, the guides below walk through each part.",
        },
      ],
    },
  ],
  guides: [
    "how-payouts-post",
    "match-payouts",
    "alibaba-to-fba",
    "cost-of-goods-sold",
    "channel-profit",
    "books-agree-with-marketplaces",
  ],
};
