/**
 * Your own online store as a channel: what each kind of site (Shopify, WooCommerce, custom-built)
 * brings in today, how it connects and what isn't built yet. Shown on Home, Features, the Online
 * stores page and each store's own page. Keep it true to the app (docs/STATUS.md, "Phase 4f"):
 * move a line out of `notYet` only when the app does it.
 */

export type WebsiteSlug = "shopify" | "woocommerce" | "custom";

export type Website = {
  slug: WebsiteSlug;
  name: string;
  /** The page's headline. */
  headline: string;
  /** The browser and search title. */
  seoTitle: string;
  /** One line for cards and search results. */
  tagline: string;
  /** Which stores it's for. */
  where: string;
  connect: string;
  /** Orders come in on their own today. False: the channel can be added, orders come next. */
  connected: boolean;
  brings: readonly string[];
  /** The page's opening paragraph. */
  intro: string;
  /** How connecting it works, step by step. */
  steps: readonly { title: string; body: string }[];
  /** What it does, in a few groups. */
  sections: readonly { title: string; body: string; points: readonly string[] }[];
  /** What it doesn't do yet, said plainly. */
  notYet: readonly string[];
  faq: readonly { q: string; a: string }[];
  /** Guides to read next (slugs in content/guides); the first is the "How to connect" button. */
  guides: readonly string[];
};

export const WEBSITES: readonly Website[] = [
  {
    slug: "shopify",
    name: "Shopify",
    headline: "Your Shopify store, beside your marketplaces",
    seoTitle: "Bookalyze for Shopify stores: orders, refunds, stock and cost of goods",
    tagline: "Shopify orders and refunds in the same place as Amazon, Walmart, Noon and eBay.",
    where: "Any Shopify store, with or without your own domain",
    connect:
      "Connect with an app you make for your own store, allowed to read orders only. Bookalyze shows each step.",
    connected: true,
    brings: [
      "Every order, with its items, discounts, shipping and tax",
      "Refunds, line by line",
      "Prices before tax, even when your store shows them with tax",
      "SKUs linked to your products, for stock and cost of goods sold",
      "One Orders list for your store and every marketplace",
    ],
    intro:
      "Most sellers with a Shopify store also sell on a marketplace or two, and end up with orders in three places and stock in a spreadsheet. Bookalyze reads your Shopify orders and refunds a few times a day and puts them in the same Orders list as Amazon, Walmart, Noon and eBay, linked to the same products, so one set of stock and one cost of goods sold covers everything you sell.",
    steps: [
      {
        title: "Add your store as a channel",
        body: "In Commerce → Channels → Add a channel → Website, type your store's address and choose the currency its prices are in. A myshopify.com address chooses Shopify on its own.",
      },
      {
        title: "Make an app for your own store",
        body: "In your Shopify admin, open Settings → Apps → Develop apps and build an app in the Dev Dashboard. Give it the scopes read_orders and read_all_orders, release it and install it on your store.",
      },
      {
        title: "Paste its Client ID and secret",
        body: "On the channel's page, choose Connect Shopify. Bookalyze checks the keys with Shopify, tells you if anything is missing, and saves them encrypted. Then pick the day to bring orders in from.",
      },
    ],
    sections: [
      {
        title: "Orders, read the way your books need them",
        body: "Orders arrive a few times a day, and an order that changes later (shipped, refunded, cancelled) is read again.",
        points: [
          "Items with SKU, quantity, price and discount, plus shipping and tax",
          "To ship, Partly shipped, Shipped and Cancelled, from Shopify's own status",
          "Tax taken out of prices for stores that show prices with tax, so every channel reads the same",
          "Order numbers you recognise: #1001 in Shopify is 1001 in Bookalyze",
          "Test orders left out",
        ],
      },
      {
        title: "Refunds",
        body: "Each refund is kept against its order, so a refunded sale never looks like a clean one.",
        points: [
          "One row for each refunded item, with its tax",
          "Refunded shipping and goodwill amounts kept as their own row",
          "Refunded and Partly refunded badges on the order",
        ],
      },
      {
        title: "One stock, one cost of goods sold",
        body: "Link each Shopify SKU to a product once. Shipped orders then use the same stock lots as your marketplace sales.",
        points: [
          "Shopify SKUs linked to the same products as your Amazon and Walmart listings",
          "Cost of goods sold worked out first-in first-out, freight and duties included",
          "A store your supplier ships for you (dropshipping) kept out of stock",
          "Your own costs, like ads and apps, counted against the store",
        ],
      },
      {
        title: "Read-only, and yours",
        body: "The app is one you make for your own store, so your data goes straight from Shopify to your Bookalyze company.",
        points: [
          "It can read orders. It can't change your store, products or customers",
          "Keys encrypted before they're saved, and never shown again",
          "No buyer names, emails or addresses kept: only the ship-to country and region",
          "Test the connection, replace the keys or disconnect at any time",
        ],
      },
    ],
    notYet: [
      "Shopify Payments payouts and fees, posted and matched to your bank",
      "Shopify sales posted to your books month by month",
      "Shopify as a column in Channel profit",
      "Orders the moment they happen (today: a few times a day)",
    ],
    faq: [
      {
        q: "Why do I make my own Shopify app?",
        a: "Shopify lets a store owner build an app for their own store. It takes a few minutes, needs no approval, and means no one else's app sits between your store and your books. Bookalyze shows the steps on the channel's page.",
      },
      {
        q: "Which Shopify address do I use?",
        a: "The store's own myshopify.com address, found under Settings → Domains in your Shopify admin. Your custom domain is the channel's name and address; the connection itself always goes to myshopify.com.",
      },
      {
        q: "Can I bring in older orders?",
        a: "Yes, with the read_all_orders scope on your app. Without it Shopify only shows the last 60 days, and the channel's page tells you so.",
      },
      {
        q: "Does it post my Shopify sales to the books?",
        a: "Not yet. Today orders and refunds come in for the Orders list, stock and cost of goods sold. Posting sales and matching Shopify Payments, Stripe and PayPal payouts to your bank is being built next.",
      },
      {
        q: "I have an older custom app with an access token.",
        a: "That works too. Choose “I have an older custom app with an access token” and paste the token that starts with shpat_. Shopify stopped making these in its admin in 2026, so new connections use a Client ID and secret.",
      },
      {
        q: "My store sells in a different currency from the channel.",
        a: "Bookalyze warns you when you connect. Each order keeps the currency it was placed in; choose the store's main currency when you add the channel.",
      },
    ],
    guides: ["connect-shopify", "add-your-website", "website-orders", "products-and-skus"],
  },
  {
    slug: "woocommerce",
    name: "WooCommerce",
    headline: "Your WooCommerce store, beside your marketplaces",
    seoTitle: "Bookalyze for WooCommerce (WordPress): orders, refunds, stock and cost of goods",
    tagline: "WooCommerce orders and refunds from your WordPress site, with no plugin to install.",
    where: "Any WordPress site that sells with WooCommerce, at its own address or in a folder",
    connect:
      "Connect with a read-only key from your WordPress admin. No plugin, nothing to install on your site.",
    connected: true,
    brings: [
      "Every order, with its items, fees, shipping and tax",
      "Refunds, line by line",
      "Products and variations linked to yours, with or without a SKU",
      "Stock and cost of goods sold across your site and marketplaces",
      "One Orders list for your site and every marketplace",
    ],
    intro:
      "A WooCommerce store is yours from top to bottom, which usually means its numbers live in WordPress and nowhere else. Bookalyze reads your orders and refunds a few times a day with a read-only key, and puts them in the same Orders list as Amazon, Walmart, Noon and eBay, linked to the same products and the same stock.",
    steps: [
      {
        title: "Add your site as a channel",
        body: "In Commerce → Channels → Add a channel → Website, type your site's address, choose WooCommerce (WordPress) and the currency its prices are in.",
      },
      {
        title: "Make a read-only key in WordPress",
        body: "In your WordPress admin, open WooCommerce → Settings → Advanced → REST API and choose Add key. Describe it as Bookalyze, pick an administrator or shop manager, and set Permissions to Read.",
      },
      {
        title: "Paste the key and secret",
        body: "On the channel's page, choose Connect WooCommerce and paste the consumer key and secret. Bookalyze checks them with your site and saves them encrypted. Then pick the day to bring orders in from.",
      },
    ],
    sections: [
      {
        title: "Orders, read the way your books need them",
        body: "Orders arrive a few times a day, and an order that changes later is read again.",
        points: [
          "Items with SKU, quantity and price before tax, plus fees, shipping and tax",
          "Pending, To ship, Shipped and Cancelled, from WooCommerce's own statuses",
          "A product without a SKU still links, by its product or variation number",
          "A shop in a folder (yourshop.com/store) and a site that only answers with www both work",
          "Every read starts a few hours early, so an order near midnight in your time zone is never missed",
        ],
      },
      {
        title: "Refunds",
        body: "Each refund is read from the order it belongs to.",
        points: [
          "One row for each refunded item",
          "Refunded shipping and goodwill amounts kept as their own row",
          "Refunded and Partly refunded badges on the order",
        ],
      },
      {
        title: "One stock, one cost of goods sold",
        body: "Link each WooCommerce product to a Bookalyze product once. Shipped orders then use the same stock lots as your marketplace sales.",
        points: [
          "WooCommerce SKUs linked to the same products as your marketplace listings",
          "Cost of goods sold worked out first-in first-out, freight and duties included",
          "A site your supplier ships for you (dropshipping) kept out of stock",
          "Your own costs, like hosting, plugins and ads, counted against the site",
        ],
      },
      {
        title: "Read-only, with nothing installed",
        body: "Bookalyze talks to the REST API that WooCommerce already has.",
        points: [
          "A Read key can't change orders, products or customers",
          "Sent over https only, encrypted before it's saved, and never shown again",
          "No buyer names, emails or addresses kept: only the ship-to country and region",
          "Clear messages when WordPress says no: a revoked key, Plain permalinks, a security plugin in the way",
        ],
      },
    ],
    notYet: [
      "Stripe, PayPal and cash-on-delivery payouts and fees, posted and matched to your bank",
      "WooCommerce sales posted to your books month by month",
      "WooCommerce as a column in Channel profit",
      "Orders the moment they happen (today: a few times a day)",
    ],
    faq: [
      {
        q: "Do I need to install a plugin?",
        a: "No. WooCommerce comes with a REST API, and the key you make in its settings is all Bookalyze needs.",
      },
      {
        q: "Is it safe to give Bookalyze a key?",
        a: "The key is read-only, so it can't change anything on your site. It's sent only over https, encrypted before it's saved, and you can revoke it in WordPress or disconnect in Bookalyze at any time.",
      },
      {
        q: "Bookalyze says WooCommerce isn't answering.",
        a: "The usual causes are WordPress permalinks set to Plain (choose any other setting under Settings → Permalinks), a security plugin or firewall blocking the REST API, or a site without https. The message on the channel's page says which, and the guide walks through each one.",
      },
      {
        q: "Does it post my WooCommerce sales to the books?",
        a: "Not yet. Today orders and refunds come in for the Orders list, stock and cost of goods sold. Posting sales and matching Stripe, PayPal and courier payouts to your bank is being built next.",
      },
      {
        q: "My shop is at yourshop.com/store, not at the top of the site.",
        a: "Include the folder when you connect. Bookalyze keeps the address WordPress answers at, with or without www.",
      },
      {
        q: "I run several WooCommerce sites.",
        a: "Add each one as its own channel, in its own currency, with its own key. They sit side by side in Orders.",
      },
    ],
    guides: ["connect-woocommerce", "add-your-website", "website-orders", "products-and-skus"],
  },
  {
    slug: "custom",
    name: "Custom-built sites",
    headline: "A site built for you, as a channel",
    seoTitle: "Bookalyze for custom-built online stores",
    tagline: "Add any online store as a channel today. Its orders, by API or file, come next.",
    where: "A store built for you, or a platform not listed here",
    connect:
      "Add the site as a channel now. Sending its orders to Bookalyze by API, or uploading an orders file, is being built.",
    connected: false,
    brings: [
      "Your site as a channel, in its own currency",
      "Its SKUs linked to your products",
      "Your own costs counted against it",
      "Ready for orders the day the Orders API arrives",
    ],
    intro:
      "Not every store runs on Shopify or WooCommerce. If your site was built for you, add it as a channel today so its name, currency and SKU links are in place. Orders come next: your site will send each one to Bookalyze's API with a key you make, or you'll upload an orders file.",
    steps: [
      {
        title: "Add your site as a channel",
        body: "In Commerce → Channels → Add a channel → Website, type the site's address, choose Custom-built or something else, and the currency its prices are in.",
      },
      {
        title: "Link its SKUs to your products",
        body: "On Inventory → Products, link the SKUs your site sells to the products you already keep stock for.",
      },
      {
        title: "Count your own costs against it",
        body: "Hosting, ads and payment fees can be counted against the site, so its costs are in one place when its orders arrive.",
      },
    ],
    sections: [
      {
        title: "What works today",
        body: "The channel itself, ready for its orders.",
        points: [
          "One channel per site, known by its address",
          "Its own currency and name, as it will show in Orders",
          "SKU links to your products",
          "If the site later moves to Shopify or WooCommerce, change what runs it and connect",
        ],
      },
    ],
    notYet: [
      "An Orders API your site calls when an order is paid, changed, refunded or cancelled",
      "Uploading an orders file (a spreadsheet with our columns)",
      "Sales posted to your books, and payouts matched to your bank",
    ],
    faq: [
      {
        q: "When will custom sites send orders?",
        a: "It's the next thing being built for websites. We don't give dates we can't keep; write to us if you'd like to be told when it's ready, or to try it first.",
      },
      {
        q: "My store runs on BigCommerce, Wix, Squarespace or Magento.",
        a: "Add it as a custom site today. Those platforms don't have their own connection yet; tell us which one you use, because we build what sellers ask for.",
      },
    ],
    guides: ["add-your-website", "products-and-skus", "channels"],
  },
];

export function website(slug: string) {
  return WEBSITES.find((w) => w.slug === slug);
}

/** The stores whose orders come in on their own today. */
export const CONNECTED_WEBSITES = WEBSITES.filter((w) => w.connected);
