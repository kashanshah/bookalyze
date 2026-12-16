import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ButtonLink } from "@/components/button";
import { ClosingCta } from "@/components/cta";
import { Faq } from "@/components/faq";
import { GuideLinks } from "@/components/guide-links";
import { JsonLd } from "@/components/json-ld";
import { StoreOrdersPreview } from "@/components/previews";
import { Checklist, Section, SectionHeading } from "@/components/section";
import { NotYet } from "@/components/websites";
import { ORDERS_API_GUIDE, WEBSITES, website } from "@/content/websites";
import { SELLER_SIGN_UP_URL } from "@/lib/site";
import { breadcrumbs } from "@/lib/structured-data";

export function generateStaticParams() {
  return WEBSITES.map((w) => ({ slug: w.slug }));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const w = website((await params).slug);
  if (!w) return {};
  return {
    title: { absolute: w.seoTitle },
    description: `${w.tagline} ${w.connect}`,
    alternates: { canonical: `/online-stores/${w.slug}` },
  };
}

export default async function OnlineStorePage({ params }: { params: Promise<{ slug: string }> }) {
  const w = website((await params).slug);
  if (!w) notFound();
  const howTo = w.guides[0];
  const others = WEBSITES.filter((x) => x.slug !== w.slug);
  const [first, ...rest] = w.sections;

  return (
    <>
      <JsonLd
        data={[
          breadcrumbs([
            ["Online stores", "/online-stores"],
            [w.name, `/online-stores/${w.slug}`],
          ]),
        ]}
      />
      <Section className="grid gap-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-start">
        <div className="fade-in-0 slide-in-from-bottom-3 grid animate-in gap-6 duration-700">
          <nav aria-label="Breadcrumb" className="text-muted-foreground text-sm">
            <Link href="/online-stores" className="hover:text-foreground">
              Online stores
            </Link>
            <span aria-hidden="true" className="mx-2">
              /
            </span>
            <span aria-current="page">{w.name}</span>
          </nav>
          <SectionHeading as="h1" align="start" title={w.headline} lead={w.tagline} />
          <p className="max-w-2xl text-pretty text-muted-foreground leading-relaxed">{w.intro}</p>
          <p className="text-sm">
            <span className="font-medium">Works with: </span>
            <span className="text-muted-foreground">{w.where}</span>
          </p>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href={SELLER_SIGN_UP_URL} size="lg">
              Start free
              <ArrowRight className="rtl:rotate-180" />
            </ButtonLink>
            {w.api ? (
              <ButtonLink href={ORDERS_API_GUIDE} variant="outline" size="lg">
                Read the Orders API guide
              </ButtonLink>
            ) : howTo ? (
              <ButtonLink href={`/guides/${howTo}`} variant="outline" size="lg">
                {w.connected ? `How to connect ${w.name}` : "How to add your site"}
              </ButtonLink>
            ) : null}
          </div>
        </div>
        <div className="fade-in-0 slide-in-from-bottom-6 grid animate-in gap-4 rounded-2xl border bg-card fill-mode-both p-6 shadow-xs delay-150 duration-700 sm:p-7">
          <h2 className="font-semibold">{w.connected ? "What comes in" : "What you get today"}</h2>
          <Checklist items={w.brings} />
          <p className="rounded-xl bg-accent px-4 py-3 text-accent-foreground text-sm leading-6">
            {w.connect}
          </p>
        </div>
      </Section>

      <Section tint className="grid gap-12">
        <SectionHeading
          eyebrow={w.connected ? "Connecting" : "Getting started"}
          title={
            w.api
              ? "Connect your site in three steps"
              : w.connected
                ? `Connect ${w.name} in three steps`
                : "Add your site in three steps"
          }
          lead={
            w.api
              ? "One request per order from your site, and nothing to get approved."
              : w.connected
                ? "About ten minutes, with no developer and nothing to get approved."
                : undefined
          }
        />
        <ol className="grid gap-6 md:grid-cols-3">
          {w.steps.map((step, i) => (
            <li
              key={step.title}
              className="grid content-start gap-3 rounded-2xl border bg-card p-6 shadow-xs"
            >
              <span className="flex size-8 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground text-sm">
                {i + 1}
              </span>
              <h3 className="font-semibold">{step.title}</h3>
              <p className="text-muted-foreground text-sm leading-6">{step.body}</p>
            </li>
          ))}
        </ol>
      </Section>

      {first ? (
        <Section className="grid gap-10 lg:grid-cols-2 lg:items-center">
          <div className="grid gap-6">
            <SectionHeading align="start" title={first.title} lead={first.body} />
            <Checklist items={first.points} />
          </div>
          {w.connected ? <StoreOrdersPreview /> : null}
        </Section>
      ) : null}

      {rest.map((section, i) => (
        <Section
          key={section.title}
          tint={i % 2 === 0}
          className="grid gap-8 lg:grid-cols-2 lg:items-start"
        >
          <SectionHeading align="start" title={section.title} lead={section.body} />
          <Checklist items={section.points} className="lg:pt-2" />
        </Section>
      ))}

      <Section tint={rest.length % 2 === 0} className="grid gap-8 lg:grid-cols-2 lg:items-start">
        <SectionHeading
          align="start"
          eyebrow="Not yet"
          title="What it doesn't do yet"
          lead="We'd rather you know before you sign up. These are being built, in this order."
        />
        <NotYet items={w.notYet} className="lg:pt-2" />
      </Section>

      <Section tint={rest.length % 2 === 1} className="grid gap-12">
        <SectionHeading eyebrow="Questions" title={`About ${w.name}`} />
        <Faq items={w.faq} />
      </Section>

      <Section tint={rest.length % 2 === 0} className="grid gap-10">
        <SectionHeading eyebrow="Guides" title="Read next" />
        <GuideLinks slugs={w.guides} />
      </Section>

      <Section tint={rest.length % 2 === 1} className="grid gap-8">
        <SectionHeading eyebrow="Also" title="Other stores and marketplaces" />
        <ul className="flex flex-wrap justify-center gap-3">
          {[
            ...others.map((x) => ({ href: `/online-stores/${x.slug}`, label: x.name })),
            { href: "/marketplaces", label: "Amazon, Walmart, Noon and eBay" },
          ].map((l) => (
            <li key={l.href}>
              <Link
                href={l.href}
                className="inline-flex items-center gap-2 rounded-full border bg-card px-4 py-2 text-sm shadow-xs hover:bg-accent hover:text-accent-foreground"
              >
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      <div className="pt-20 sm:pt-28">
        <ClosingCta
          href={SELLER_SIGN_UP_URL}
          title={
            w.api
              ? "Connect your site today"
              : w.connected
                ? `Connect ${w.name} today`
                : "Add your site today"
          }
          lead={
            w.api
              ? "Try everything free for 30 days. Set up a company, add your site, send it a test order, and see it beside your marketplaces."
              : w.connected
                ? `Try everything free for 30 days. Set up a company, connect ${w.name}, and see your store's orders beside your marketplaces.`
                : "Try everything free for 30 days. Set up a company, add your site, and connect the marketplaces you sell on."
          }
        />
      </div>
    </>
  );
}
