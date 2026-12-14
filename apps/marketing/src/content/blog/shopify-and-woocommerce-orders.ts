import type { Post } from "./types";

export const SHOPIFY_AND_WOOCOMMERCE_ORDERS: Post = {
  slug: "shopify-and-woocommerce-orders",
  title: "Your Shopify or WooCommerce store, now beside your marketplaces",
  summary:
    "Bookalyze now reads orders and refunds from Shopify and WooCommerce stores, so your own website shares one Orders list, one stock and one cost of goods sold with Amazon, Walmart, Noon and eBay. Here is what it does today, and what it doesn't yet.",
  date: "2026-12-15",
  topic: "Product",
  sections: [
    {
      heading: "Why a website is a channel",
      blocks: [
        {
          p: "Bookalyze began with marketplaces: Amazon, Walmart, Noon and eBay, each payout posted to the books and matched to the bank. But most sellers we talk to also have a store of their own, and that store was the one place Bookalyze couldn't see. Its orders lived in Shopify or WordPress, its stock in a spreadsheet, and the cost of what it sold was a guess at year end.",
        },
        {
          p: "So your own website is now a channel, like any marketplace. You add it by its address, say what runs it, and connect it. **Shopify** and **WooCommerce** stores bring their orders and refunds in on their own, a few times a day.",
        },
      ],
    },
    {
      heading: "What comes in",
      blocks: [
        {
          list: [
            "**Every order**, with its items, SKUs, quantities, discounts, shipping and tax.",
            "**Statuses** that mean the same thing on every channel: To ship, Partly shipped, Shipped, Cancelled.",
            "**Refunds**, kept against their order: one row for each refunded item, one for shipping or goodwill.",
            "**Prices before tax**, even from a store that shows prices with tax, so your store and your marketplaces can be read side by side.",
          ],
        },
        {
          p: "Link each store SKU to a product once, and a unit sold on your store comes out of the same stock as a unit sold on Amazon. Cost of goods sold is then worked out first-in first-out for everything you sell, with freight and duties in each unit's cost.",
        },
      ],
    },
    {
      heading: "How connecting works",
      blocks: [
        {
          p: "We chose the way that keeps your data between your store and you. There is no public app to approve and no plugin to install: you make a read-only key in your own store and paste it into Bookalyze.",
        },
        {
          table: {
            head: ["Store", "What you make", "Where"],
            rows: [
              [
                "Shopify",
                "An app for your own store, with the scopes read_orders and read_all_orders",
                "Shopify admin: Settings, Apps, Develop apps",
              ],
              [
                "WooCommerce",
                "A REST API key with Read permission",
                "WordPress admin: WooCommerce, Settings, Advanced, REST API",
              ],
            ],
          },
        },
        {
          p: "Bookalyze checks the key with your store before saving it, encrypted, and tells you in plain words if something is missing: a scope, a permission, a security plugin in the way. It can read orders and nothing else. No buyer names, emails or addresses are kept.",
        },
      ],
    },
    {
      heading: "What it doesn't do yet",
      blocks: [
        {
          p: "A marketplace is also the bank: it collects the money, takes its fees and pays you. A website isn't. Its money arrives through Shopify Payments, Stripe, PayPal or a courier collecting cash, each with its own fees and payouts. That is a second feed, and it is what we are building next.",
        },
        {
          list: [
            "**Not yet:** your store's sales posted to the books month by month, with sales tax by rate.",
            "**Not yet:** Shopify Payments, Stripe and PayPal payouts matched to your bank deposits.",
            "**Not yet:** your store as a column in Channel profit.",
            "**Not yet:** orders from custom-built sites, by API or by file. You can add such a site as a channel today so its SKUs are linked when its orders arrive.",
          ],
        },
        {
          note: "Until store sales post on their own, record them from your bank deposits as you do now. Nothing about connecting your store changes your books.",
          tone: "tip",
        },
      ],
    },
    {
      heading: "Try it",
      blocks: [
        {
          p: "In Bookalyze, open **Commerce → Channels → Add a channel → Website**. Orders come in on every plan that includes Commerce, with no charge per order; stock and cost of goods sold are in the plans with Stock. The guides below walk through each step.",
        },
      ],
    },
  ],
  guides: ["add-your-website", "connect-shopify", "connect-woocommerce", "website-orders"],
  related: ["kazomo-customer-story"],
};
