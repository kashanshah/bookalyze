import type { Post } from "./types";

export const INTRODUCING_SUBSCRIPTIONS: Post = {
  slug: "introducing-subscriptions",
  title: "Subscriptions in Bookalyze: recurring invoices that pay themselves",
  summary:
    "Bill a customer every week, month or year and have each invoice paid by card automatically. Your customer subscribes once, on clear terms you choose, including whether they can cancel. Free with Bookalyze Invoicing.",
  date: "2026-12-18",
  topic: "Product",
  sections: [
    {
      heading: "Why",
      blocks: [
        {
          p: "Recurring invoices already send themselves. But for a retainer, a membership or a maintenance plan, someone still has to pay each one, and someone has to chase the ones that slip. A subscription removes both steps: the customer agrees once, and every invoice after that is paid on the day it's made.",
        },
      ],
    },
    {
      heading: "How it works",
      blocks: [
        {
          steps: [
            {
              title: "You set up a schedule",
              body: "In Invoicing → Recurring, as for any recurring invoice: the customer, what to bill, how often and when it ends. Choose **Subscription** under How does the customer pay?",
            },
            {
              title: "Your customer subscribes",
              body: "The first invoice's page shows the terms in one sentence: the amount, how often, until when, and whether they can cancel. They tick to agree and pay it by card, Apple Pay or Google Pay.",
            },
            {
              title: "Every invoice after pays itself",
              body: "Each one is made on its date, paid with the saved card, posted to your books, and the customer gets a receipt.",
            },
          ],
        },
      ],
    },
    {
      heading: "Your terms, in plain words",
      blocks: [
        {
          p: "When you set up a subscription you choose how a customer can leave:",
        },
        {
          table: {
            head: ["Choice", "What the customer sees"],
            rows: [
              [
                "Cancel any time",
                "A Cancel subscription button on every invoice page. Cancelling stops future payments; nothing already paid is refunded.",
              ],
              [
                "Not before it ends",
                "A fixed term, ending after a number of payments or on a date. The terms and every invoice page say it can't be cancelled before then, and to contact you.",
              ],
            ],
          },
        },
        {
          p: "The words your customer agrees to are shown to you, word for word, before you save the schedule, and kept with the subscription once they subscribe. Nothing is ever charged before they've agreed and paid the first invoice themselves.",
        },
      ],
    },
    {
      heading: "When a card doesn't go through",
      blocks: [
        {
          p: "The invoice goes out by email like any other, with a link to pay it (paying there saves the new card for next time). You get an email with the reason Stripe gave, reminders follow as usual, and the subscription carries on.",
        },
      ],
    },
    {
      heading: "What it costs",
      blocks: [
        {
          p: "Subscriptions are part of free invoicing. Payments go to your own Stripe account, with Stripe's usual fees, plus Bookalyze's 1% platform fee on free invoicing. With Invoicing Pro there's no platform fee. The card is kept on your Stripe account, never in Bookalyze.",
        },
      ],
    },
    {
      heading: "Start",
      blocks: [
        {
          p: "Connect Stripe in Invoicing → Settings → Card payments, then open Invoicing → Recurring → New schedule and choose Subscription. The guide below walks through every step, including what your customer sees.",
        },
      ],
    },
  ],
  guides: ["invoicing-subscriptions", "invoicing-get-paid-online", "invoicing-recurring"],
  related: ["get-paid-faster", "introducing-invoicing", "free-vs-paid-invoicing-software"],
};
