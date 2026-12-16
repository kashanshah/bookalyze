import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/button";
import { ClosingCta } from "@/components/cta";
import { Faq } from "@/components/faq";
import { GuideLinks } from "@/components/guide-links";
import { StoreOrdersPreview } from "@/components/previews";
import { Checklist, Section, SectionHeading } from "@/components/section";
import { NotYet, WebsiteCards } from "@/components/websites";
import { SELLER_SIGN_UP_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: { absolute: "Shopify and WooCommerce orders in Bookalyze, beside your marketplaces" },
  description:
    "Connect your own online store to Bookalyze. Shopify and WooCommerce orders and refunds come in on their own, share one stock and one cost of goods sold with Amazon, Walmart, Noon and eBay, with read-only access.",
  alternates: { canonical: "/online-stores" },
};

const FAQ = [
  {
    q: "Which online stores does Bookalyze connect?",
    a: "Shopify and WooCommerce (WordPress) today: their orders and refunds come in on their own. A custom-built site, or one on another platform, sends its orders through the Orders API: your developer adds one request per order.",
  },
  {
    q: "What does connecting my store do for my books?",
    a: "Your store's orders and refunds join the same Orders list as your marketplaces, and its SKUs link to the same products, so stock and cost of goods sold cover everything you sell. Posting the store's sales and matching Shopify Payments, Stripe and PayPal payouts to your bank is being built next.",
  },
  {
    q: "Can Bookalyze change anything on my store?",
    a: "No. Both connections are read-only: a Shopify app with read scopes only, and a WooCommerce key with Read permission. Bookalyze never changes orders, products, prices or customers.",
  },
  {
    q: "Do you keep my customers' details?",
    a: "No. Orders are kept without buyer names, emails or addresses. Only the ship-to country and region are kept, which sales tax needs.",
  },
  {
    q: "Which plan includes it?",
    a: "Orders and refunds come in on every Seller plan, the same plans that connect Amazon, Walmart, Noon and eBay. Stock and cost of goods sold need a plan with Stock. Stores don't cost extra, and there's no charge per order.",
  },
  {
    q: "I only sell on my own store, not on a marketplace.",
    a: "You can use Bookalyze for the books, banking, invoicing and stock, with your store's orders coming in. Be aware that the store's sales don't post to the books on their own yet; until they do, you'd record them from your bank deposits.",
  },
] as const;

export default function OnlineStoresPage() {
  return (
    <>
      <Section className="grid gap-12 lg:grid-cols-2 lg:items-center">
        <div className="fade-in-0 slide-in-from-bottom-3 grid animate-in gap-6 duration-700">
          <SectionHeading
            as="h1"
            align="start"
            eyebrow="Online stores"
            title="Your own store, beside your marketplaces"
            lead="Shopify and WooCommerce orders and refunds come into Bookalyze on their own, and share one stock and one cost of goods sold with Amazon, Walmart, Noon and eBay."
          />
          <div className="flex flex-wrap gap-3">
            <ButtonLink href={SELLER_SIGN_UP_URL} size="lg">
              Start free
              <ArrowRight className="rtl:rotate-180" />
            </ButtonLink>
            <ButtonLink href="/guides/add-your-website" variant="outline" size="lg">
              How it works
            </ButtonLink>
          </div>
          <p className="text-muted-foreground text-sm">
            Read-only access. No plugin to install. No charge per order.
          </p>
        </div>
        <div className="fade-in-0 slide-in-from-bottom-6 animate-in fill-mode-both delay-150 duration-700">
          <StoreOrdersPreview />
        </div>
      </Section>

      <Section tint className="grid gap-12">
        <SectionHeading
          eyebrow="What runs your store?"
          title="Shopify, WooCommerce, or a site built for you"
          lead="Each store is its own channel, in its own currency, known by its address."
        />
        <WebsiteCards />
      </Section>

      <Section className="grid gap-8 lg:grid-cols-2 lg:items-start">
        <SectionHeading
          align="start"
          eyebrow="Why connect it"
          title="One place for everything you sell"
          lead="A store and two marketplaces usually means three order lists and a stock spreadsheet nobody trusts. Connected, they become one."
        />
        <Checklist
          className="lg:pt-2"
          items={[
            "One Orders list: search any order from your store or a marketplace by number, SKU or title",
            "One stock: the same products behind your store's SKUs and your marketplace listings",
            "One cost of goods sold, first-in first-out, with freight and duties in each unit's cost",
            "Refunds kept against their orders, item by item",
            "Each store in its own currency, in the same company as everything else",
            "Several stores, each its own channel, if you run more than one",
          ]}
        />
      </Section>

      <Section tint className="grid gap-8 lg:grid-cols-2 lg:items-start">
        <SectionHeading
          align="start"
          eyebrow="Safe by design"
          title="Read-only, with your own key"
          lead="You make the key in your own store, so nothing sits between your store and your Bookalyze company."
        />
        <Checklist
          className="lg:pt-2"
          items={[
            "Bookalyze can read orders. It can't change your store, products, prices or customers",
            "Keys are encrypted before they're saved, and never shown again",
            "No buyer names, emails or addresses are kept on orders",
            "Test the connection, replace the key or disconnect at any time",
            "Removing a store's channel deletes its key",
          ]}
        />
      </Section>

      <Section className="grid gap-8 lg:grid-cols-2 lg:items-start">
        <SectionHeading
          align="start"
          eyebrow="Not yet"
          title="What it doesn't do yet"
          lead="A marketplace is also the bank: it collects, takes its fees and pays you. A website isn't, so its money arrives through Shopify Payments, Stripe, PayPal or a courier. That half is being built next."
        />
        <div className="grid gap-5 lg:pt-2">
          <NotYet
            items={[
              "Store sales posted to your books month by month, with sales tax by rate",
              "Shopify Payments, Stripe and PayPal payouts and fees matched to your bank",
              "Your store as a column in Channel profit",
              "Uploading an orders file for custom-built sites",
            ]}
          />
          <p className="text-muted-foreground text-sm leading-6">
            Selling mostly on marketplaces?{" "}
            <Link
              href="/marketplaces"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Amazon, Walmart, Noon and eBay
            </Link>{" "}
            already post every payout and match it to your bank.
          </p>
        </div>
      </Section>

      <Section tint className="grid gap-12">
        <SectionHeading eyebrow="Questions" title="About online stores" />
        <Faq items={FAQ} />
      </Section>

      <Section className="grid gap-10">
        <SectionHeading eyebrow="Guides" title="Read next" />
        <GuideLinks
          slugs={["add-your-website", "connect-shopify", "connect-woocommerce", "website-orders"]}
        />
      </Section>

      <div className="pt-20 sm:pt-28">
        <ClosingCta
          href={SELLER_SIGN_UP_URL}
          title="Connect your store today"
          lead="Try everything free for 30 days. Set up a company, connect your store and your marketplaces, and see every order in one place."
        />
      </div>
    </>
  );
}
