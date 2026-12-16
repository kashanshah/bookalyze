import type { Guide } from "./types";

/**
 * Your own online store as a channel: adding it, connecting Shopify or WooCommerce, what comes in
 * and what to do when a connection says no. True to docs/STATUS.md "Phase 4f".
 */
export const WEBSITE_GUIDES: readonly Guide[] = [
  {
    slug: "add-your-website",
    category: "marketplaces",
    title: "Add your own website as a channel",
    summary:
      "Your online store sits beside your marketplaces as its own channel, whatever runs it: Shopify, WooCommerce (WordPress) or a site built for you. Add it in a minute, then connect it.",
    sections: [
      {
        heading: "What a website channel is",
        blocks: [
          {
            p: "A marketplace has a fixed list of countries. A website doesn't, so Bookalyze knows a site by **its address**. Each site is one channel, in the currency its prices are in, and you ship its orders.",
          },
          {
            table: {
              head: ["What runs the site", "How its orders reach Bookalyze"],
              rows: [
                ["Shopify", "An app you make for your own store, allowed to read orders only"],
                ["WooCommerce (WordPress)", "A read-only key from your WordPress admin. No plugin"],
                [
                  "Custom-built or something else",
                  "Your site sends each order to Bookalyze's [Orders API](https://bookalyze.com/developers/orders-api) with a site key you make",
                ],
              ],
            },
          },
        ],
      },
      {
        heading: "Add the site",
        blocks: [
          { where: "Commerce → Channels → Add a channel → Website" },
          {
            steps: [
              {
                title: "Type the website address",
                body: "Where customers shop, like **yourshop.com**. You can paste a whole link; Bookalyze keeps the site's name. `www.` is dropped so the same site can't be added twice. Other subdomains (shop.yourshop.com) are kept, because they can be different stores.",
              },
              {
                title: "Give it a name, if you like",
                body: "How it shows in Orders. Left empty, it's the address.",
              },
              {
                title: "Say what runs the site",
                body: "Shopify, WooCommerce (WordPress), or Custom-built or something else. A **myshopify.com** address chooses Shopify on its own.",
              },
              {
                title: "Choose its currency",
                body: "The currency the site's prices are in. Your company's main currency is offered first. **It can't be changed later.**",
              },
            ],
          },
          {
            note: "Run more than one store? Add each as its own channel. A site you had before and switched off comes back with its history and keeps its currency.",
            tone: "tip",
          },
        ],
      },
      {
        heading: "The website's page",
        blocks: [
          { where: "Commerce → Channels → (your site)" },
          {
            list: [
              "**The website** card: the address (it opens the site), what runs it, and how its orders come in.",
              "**Connect Shopify** or **Connect WooCommerce**, for owners and admins of the company.",
              "**What runs the site?** can be changed while the site isn't connected, for a store that moves from one platform to another. Disconnect first if it's connected.",
              "**Ships from your stock:** on by default. Switch it off when a supplier ships every order (dropshipping).",
              "Switch the channel off, or remove one added by mistake, as for any channel.",
            ],
          },
        ],
      },
      {
        heading: "What you should see",
        blocks: [
          {
            check: [
              "On Commerce → Channels, a row with your site's name, what runs it and **Not connected**",
              "The site's page with **The website** card and a Connect button for Shopify or WooCommerce",
              "After connecting: **Connected**, and orders arriving on Commerce → Orders",
              "For a custom site: a **Connect the site** box on its page, to choose a start date and make the site key",
            ],
          },
        ],
      },
      {
        heading: "Not yet",
        blocks: [
          {
            list: [
              "Uploading an orders file for a custom-built site, with no code. Today its orders come through the Orders API.",
              "Posting a website's sales to your books, and matching Shopify Payments, Stripe or PayPal payouts to your bank.",
              "Other platforms (BigCommerce, Wix, Squarespace, Magento) with their own connection. Add them as a custom site for now.",
            ],
          },
        ],
      },
    ],
    related: ["connect-shopify", "connect-woocommerce", "website-orders", "channels"],
  },
  {
    slug: "connect-shopify",
    category: "marketplaces",
    title: "Connect Shopify: make an app for your own store",
    summary:
      "Build a small app in Shopify's Dev Dashboard that can only read orders, install it on your store and paste its Client ID and secret into Bookalyze. About 10 minutes, with nothing to get approved.",
    sections: [
      {
        heading: "Before you start",
        blocks: [
          {
            p: "You need to be the store's owner, or a staff member allowed to develop apps. Add the store as a channel first: see **Add your own website as a channel**.",
          },
          {
            p: "Have the store's own **myshopify.com** address ready. It's in your Shopify admin under **Settings → Domains**, and looks like `your-store.myshopify.com`. The connection always uses this address, even when customers shop at your own domain.",
          },
        ],
      },
      {
        heading: "Make the app in Shopify",
        blocks: [
          {
            steps: [
              {
                title: "Open Develop apps",
                body: "In your Shopify admin: **Settings → Apps → Develop apps**, then build an app in the **Dev Dashboard**. Call it **Bookalyze**.",
              },
              {
                title: "Add the read_orders scope",
                body: "In the app's version, add **read_orders**, and **read_all_orders** too if Shopify accepts it, then **release** the version. Both are read-only.",
              },
              {
                title: "Let the app see order data",
                body: "Shopify treats orders as customer data. In the app's **Settings → Access requests**, find **Protected customer data**. If it says **Included by default** there's nothing to do; otherwise choose **Customer data** and save.",
              },
              {
                title: "Install the app on your store",
                body: "Shopify asks you to approve what the app can read.",
              },
              {
                title: "Copy the Client ID and Client secret",
                body: "They're in the app's **Settings**. Keep the secret like a password.",
              },
            ],
          },
          {
            note: "**read_all_orders** is what lets Bookalyze read orders older than 60 days. Without it everything still works, for the last 60 days only, and the channel's page says so. If Shopify calls it an invalid scope, the app belongs to a Shopify Partner organization: ask for **Read all orders** under **Settings → Access requests** first, or leave it out.",
            tone: "tip",
          },
        ],
      },
      {
        heading: "Paste the keys into Bookalyze",
        blocks: [
          { where: "Commerce → Channels → (your site) → The website → Connect Shopify" },
          {
            steps: [
              {
                title: "Shopify address",
                body: "The store's myshopify.com address, not your custom domain.",
              },
              {
                title: "Client ID and Client secret",
                body: "Paste both. Bookalyze asks Shopify for access with them, checks what the app can read, and saves them encrypted.",
              },
              {
                title: "Bring orders in",
                body: "On **Commerce → Orders**, choose the day to bring orders in from. After that they arrive on their own, a few times a day.",
              },
            ],
          },
          {
            check: [
              "The site shows **Connected**, with the store's myshopify.com address and when it was last checked",
              "“Shopify answered” after **Test connection**",
              "On Commerce → Orders, the store's orders, numbered as in Shopify (#1001 shows as 1001)",
              "A heads-up if the store sells in a different currency from the channel",
            ],
          },
        ],
      },
      {
        heading: "An older custom app with an access token",
        blocks: [
          {
            p: "If you made a custom app in the Shopify admin before 2026, it has an **Admin API access token** that starts with `shpat_`. Choose **I have an older custom app with an access token** and paste it. The app needs **read_orders**, and **read_all_orders** for orders older than 60 days. Shopify no longer makes these, so new connections use a Client ID and secret.",
          },
        ],
      },
      {
        heading: "Replacing or removing the keys",
        blocks: [
          {
            list: [
              "**Replace key** takes a new Client ID and secret, for example after you rotate the secret in Shopify.",
              "**Disconnect** deletes the keys from Bookalyze. The channel keeps its orders and history. You can also uninstall the app in Shopify.",
              "Removing the channel deletes its keys too.",
            ],
          },
        ],
      },
      {
        heading: "Not yet",
        blocks: [
          {
            list: [
              "Shopify Payments payouts and fees in your books.",
              "A one-click Bookalyze app in the Shopify App Store. Today you make your own, which keeps your data between Shopify and you.",
              "Orders the moment they happen. They're read a few times a day.",
            ],
          },
        ],
      },
    ],
    related: [
      "add-your-website",
      "website-orders",
      "website-connection-problems",
      "products-and-skus",
    ],
  },
  {
    slug: "connect-woocommerce",
    category: "marketplaces",
    title: "Connect WooCommerce: make a read-only key in WordPress",
    summary:
      "Make a REST API key with Read permission in your WordPress admin and paste it into Bookalyze. About five minutes, with no plugin to install.",
    sections: [
      {
        heading: "Before you start",
        blocks: [
          {
            p: "You need to sign in to WordPress as an administrator or shop manager, and the site must use **https**. Add the site as a channel first: see **Add your own website as a channel**.",
          },
        ],
      },
      {
        heading: "Make the key in WordPress",
        blocks: [
          {
            steps: [
              {
                title: "Open the REST API settings",
                body: "In your WordPress admin: **WooCommerce → Settings → Advanced → REST API**, then **Add key**.",
              },
              {
                title: "Describe it and choose the user",
                body: "Describe it as **Bookalyze** and pick an administrator or shop manager as the user.",
              },
              {
                title: "Set Permissions to Read",
                body: "Read is all Bookalyze needs. It never changes anything on your site.",
              },
              {
                title: "Generate the key and copy both values",
                body: "The **consumer key** starts with `ck_` and the **consumer secret** with `cs_`. WordPress shows the secret once.",
              },
            ],
          },
        ],
      },
      {
        heading: "Paste the key into Bookalyze",
        blocks: [
          { where: "Commerce → Channels → (your site) → The website → Connect WooCommerce" },
          {
            steps: [
              {
                title: "Store address",
                body: "Where WordPress lives. Include the folder if the shop is in one, like **yourshop.com/store**.",
              },
              {
                title: "Consumer key and consumer secret",
                body: "Paste both. Bookalyze asks your site for one order to check the key works, and saves it encrypted.",
              },
              {
                title: "Bring orders in",
                body: "On **Commerce → Orders**, choose the day to bring orders in from. After that they arrive on their own, a few times a day.",
              },
            ],
          },
          {
            check: [
              "The site shows **Connected**, with your store's address and “Key ending …”",
              "“WooCommerce answered” after **Test connection**",
              "On Commerce → Orders, your site's orders with their WooCommerce order numbers",
            ],
          },
          {
            note: "If your site only answers with `www` (or only without), Bookalyze offers that address when you connect, and keeps it.",
            tone: "tip",
          },
        ],
      },
      {
        heading: "Replacing or removing the key",
        blocks: [
          {
            list: [
              "**Replace key** takes a new consumer key and secret, for example after you revoke the old one in WordPress.",
              "**Disconnect** deletes the key from Bookalyze. The channel keeps its orders and history. Revoke the key in WordPress too if you won't use it again.",
              "Removing the channel deletes its key too.",
            ],
          },
        ],
      },
      {
        heading: "Not yet",
        blocks: [
          {
            list: [
              "Stripe, PayPal and cash-on-delivery payouts and fees in your books.",
              "Approving Bookalyze from a WordPress screen instead of pasting a key.",
              "Orders the moment they happen. They're read a few times a day.",
            ],
          },
        ],
      },
    ],
    related: [
      "add-your-website",
      "website-orders",
      "website-connection-problems",
      "products-and-skus",
    ],
  },
  {
    slug: "website-orders",
    category: "marketplaces",
    title: "Website orders: what comes in from Shopify and WooCommerce",
    summary:
      "How your store's orders, statuses, tax and refunds read in Bookalyze, how to link the store's SKUs to your products, and what a website's orders don't do yet.",
    sections: [
      {
        heading: "Where they show",
        blocks: [
          { where: "Commerce → Orders" },
          {
            p: "Your store's orders sit in the same list as your marketplaces'. Filter by channel to see one store, search by order number, SKU or title, and open any order for its items, shipping, tax, discounts and refunds.",
          },
          {
            p: "The first time, an admin picks **Bring in orders placed from**. After that new orders, and orders that changed, are read a few times a day. **Bring in new orders** fetches the latest straight away.",
          },
        ],
      },
      {
        heading: "Statuses",
        blocks: [
          {
            table: {
              head: ["In Bookalyze", "Shopify", "WooCommerce"],
              rows: [
                ["Pending", "", "Pending payment, On hold"],
                ["To ship", "Paid or unpaid, not yet fulfilled", "Processing"],
                ["Partly shipped", "Partially fulfilled", ""],
                ["Shipped", "Fulfilled", "Completed, Refunded"],
                [
                  "Cancelled",
                  "Cancelled or voided, or refunded in full before anything shipped",
                  "Cancelled, Failed",
                ],
              ],
            },
          },
          {
            p: "On Shopify, sent wins over paid: a cash-on-delivery order that's fulfilled shows as **Shipped** even before the money arrives.",
          },
        ],
      },
      {
        heading: "Prices, tax and shipping",
        blocks: [
          {
            list: [
              "**Prices are before tax**, like every channel's. A Shopify store that shows prices with tax has the tax taken out of each line.",
              "**Tax** is kept per line. Shipping's tax is what's left of the order's tax after its lines.",
              "**Discounts** are kept on the lines they apply to. A discount on the whole Shopify order is kept on its first line, so the order's figures add up to its total.",
              "**A line with no SKU** (a service, a custom item) is a sale but not stock: there's nothing to link and nothing to cost.",
              "**WooCommerce fees** (a gift wrap, a payment surcharge) are lines with no units.",
              "**Shopify test orders** are left out.",
            ],
          },
        ],
      },
      {
        heading: "Refunds",
        blocks: [
          {
            p: "A refund is kept against its order: one row for each refunded item, and one for anything else that went back (shipping, a goodwill amount). The order shows **Refunded** or **Partly refunded**.",
          },
          {
            p: "On Orders, a cancelled order's refund isn't counted in the **refunded** total, since its sale isn't counted either. Shopify spreads an order discount over the lines, so a refunded item gives back its price less its share of the discount.",
          },
          {
            p: "**Shopify: a refunded item you restock goes back into your stock.** When you tick **Restock item** on a refund for something that had shipped, the unit counts as returned: it's back in **In the books** on **Inventory → Stock**, and that month's cost of goods sold comes down by its cost. An item refunded before it shipped never left your stock, so nothing changes.",
          },
        ],
      },
      {
        heading: "Link the store's SKUs to your products",
        blocks: [
          { where: "Inventory → Products" },
          {
            p: "Link each SKU your store sells to a product, once. Use the same products your marketplace listings link to, so a unit sold on your store and a unit sold on Amazon come out of the same stock, and cost of goods sold covers both.",
          },
          {
            list: [
              "A WooCommerce product without a SKU still links: it shows as `#` and its product or variation number.",
              "A bundle or multi-pack links to the products inside it, as for marketplace SKUs.",
              "A store your supplier ships for you: switch off **Ships from your stock** on the channel's page.",
            ],
          },
        ],
      },
      {
        heading: "Your customers' details",
        blocks: [
          {
            p: "**No buyer names, emails or addresses are kept.** Only the ship-to country and region, which sales tax needs. To see who bought, open the order in your store.",
          },
        ],
      },
      {
        heading: "Not yet",
        blocks: [
          {
            list: [
              "**Nothing posts to your books from a website's orders yet.** Record the store's sales from your bank deposits for now; posting them month by month, with sales tax by rate, is being built.",
              "**WooCommerce: a refunded item you restock doesn't go back into your stock yet.** WooCommerce's refunds don't say what was restocked, so it stays costed as sold; count it on **Inventory → Stock**.",
              "Shopify Payments, Stripe and PayPal payouts and fees matched to your bank.",
              "Your store as a column in Channel profit.",
              "Invoices and review requests from a website order.",
            ],
          },
        ],
      },
    ],
    related: ["connect-shopify", "connect-woocommerce", "orders", "products-and-skus"],
  },
  {
    slug: "website-connection-problems",
    category: "marketplaces",
    title: "Shopify or WooCommerce won't connect: what each message means",
    summary:
      "The messages Bookalyze shows when a store says no, and how to fix each one: a wrong address, a revoked key, missing scopes, Plain permalinks or a security plugin in the way.",
    sections: [
      {
        heading: "Shopify",
        blocks: [
          {
            table: {
              head: ["What Bookalyze says", "What to do"],
              rows: [
                [
                  "There's no Shopify store at …",
                  "Use the store's **myshopify.com** address from Settings → Domains, not your custom domain. Check the spelling",
                ],
                [
                  "The app isn't installed on this store yet",
                  "In Shopify's Dev Dashboard, open the app, **release** a version and **install** it on the store",
                ],
                [
                  "Shopify didn't accept this Client ID and secret",
                  "Copy both again in full. The app must belong to the same Shopify organization as the store, and be installed on it",
                ],
                [
                  "Shopify wouldn't let the app read this",
                  "The message quotes Shopify's own reason. If it says the app is not approved to access the Order object, open the app in Shopify's Dev Dashboard, go to **Settings → Access requests**, find **Protected customer data**, choose **Customer data** and save. If it names a scope, add **read_orders** to the app's version, release it, and approve the new access on your store",
                ],
                [
                  "Without the read_all_orders scope, only the last 60 days of orders can be read",
                  "Not an error. Add **read_all_orders**, release the version and approve it, then choose **Test connection**",
                ],
                [
                  "Shopify has this store paused or locked",
                  "Open your Shopify admin to see why. Connect again once the store is open",
                ],
                [
                  "The store sells in another currency than the channel",
                  "A heads-up, not an error. The channel's currency can't be changed; if it's wrong, remove the channel and add the site again with the right one",
                ],
                [
                  "Shopify is limiting requests right now",
                  "Wait a minute and try again. Nothing is lost",
                ],
              ],
            },
          },
        ],
      },
      {
        heading: "WooCommerce",
        blocks: [
          {
            table: {
              head: ["What Bookalyze says", "What to do"],
              rows: [
                [
                  "WooCommerce isn't answering at …",
                  "Check the address, and include the folder if the shop is in one. The WooCommerce plugin must be active, and in WordPress **Settings → Permalinks** must be anything but **Plain**",
                ],
                [
                  "WooCommerce didn't accept this key",
                  "The key was revoked or not copied in full. Make a new one under WooCommerce → Settings → Advanced → REST API and choose **Replace key**",
                ],
                [
                  "This key isn't allowed to read orders",
                  "Its Permissions must be **Read**, and its user an administrator or shop manager",
                ],
                [
                  "Your site answered with a web page instead of WooCommerce's data",
                  "A security plugin, firewall or maintenance page is in front of the REST API. Allow outside requests to `/wp-json` in the plugin or with your host",
                ],
                [
                  "The site answers at … Connect with that address",
                  "The site only answers with (or without) `www`. Connect with the address Bookalyze shows",
                ],
                [
                  "The site must answer on https / That isn't a public website address",
                  "Bookalyze only connects to public sites over **https**. A site on your own computer or office network can't be reached",
                ],
                [
                  "Your site is limiting requests right now",
                  "Wait a minute and try again. If it keeps happening, ask your host to allow more requests to `/wp-json`",
                ],
              ],
            },
          },
        ],
      },
      {
        heading: "A site that was connected and now needs attention",
        blocks: [
          {
            p: "The channel shows **Needs attention** when the store stops accepting the key, usually because the key was revoked, the app was uninstalled, or its secret was rotated.",
          },
          {
            steps: [
              {
                title: "Open the site's page and choose Test connection",
                body: "The message says what the store answered.",
              },
              {
                title: "Fix it in the store, or make a new key",
                body: "Then choose **Replace key** and paste the new values.",
              },
              {
                title: "Nothing is lost",
                body: "Orders already brought in stay. The next read picks up from where the last one stopped.",
              },
            ],
          },
        ],
      },
      {
        heading: "Still stuck?",
        blocks: [
          {
            p: "Tell us the store's address, what runs it and the exact message, from **Help** in the app or the contact page. Never send us the key or secret itself.",
          },
        ],
      },
    ],
    related: ["connect-shopify", "connect-woocommerce", "add-your-website"],
  },
];
