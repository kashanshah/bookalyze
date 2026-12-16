import {
  FREE_INVOICING_INFO,
  PLAN_PART_INFO,
  partForModule,
  partPrice,
  planSummary,
  TRIAL_DAYS,
} from "@bookalyze/core";
import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ButtonLink } from "@/components/button";
import { ClosingCta } from "@/components/cta";
import { Faq } from "@/components/faq";
import { GuideLinks } from "@/components/guide-links";
import {
  InvoiceLivePreview,
  PayNowPreview,
  TemplatesPreview,
} from "@/components/invoicing-previews";
import { JsonLd } from "@/components/json-ld";
import {
  AssistantChatPreview,
  BankMatchPreview,
  CompaniesPreview,
  InvoicePreview,
  LotsPreview,
  ProductProfitPreview,
  ProfitWaterfall,
  ReorderChart,
  ReviewsPreview,
  SettlementPreview,
  StoreOrdersPreview,
  TransactionsPreview,
} from "@/components/previews";
import { Checklist, Section, SectionHeading } from "@/components/section";
import { FEATURES, type FeaturePicture, feature } from "@/content/features";
import { INVOICING_SIGN_UP_URL, moduleSignUpUrl } from "@/lib/site";
import { breadcrumbs } from "@/lib/structured-data";

const PICTURES: Record<FeaturePicture, () => React.ReactNode> = {
  assistant: AssistantChatPreview,
  reviews: ReviewsPreview,
  invoice: InvoicePreview,
  "invoice-live": InvoiceLivePreview,
  templates: TemplatesPreview,
  "pay-now": PayNowPreview,
  settlement: SettlementPreview,
  "store-orders": StoreOrdersPreview,
  bank: BankMatchPreview,
  lots: LotsPreview,
  reorder: ReorderChart,
  profit: ProfitWaterfall,
  products: ProductProfitPreview,
  transactions: TransactionsPreview,
  companies: CompaniesPreview,
};

export function generateStaticParams() {
  return FEATURES.map((f) => ({ slug: f.slug }));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const f = feature((await params).slug);
  if (!f) return {};
  return {
    title: f.name,
    description: f.tagline,
    alternates: {
      canonical: `/features/${f.slug}`,
      types: { "text/markdown": `/features/${f.slug}.md` },
    },
  };
}

const dollars = (amount: string) => `$${amount.replace(/\.00$/, "")}`;

export default async function FeaturePage({ params }: { params: Promise<{ slug: string }> }) {
  const f = feature((await params).slug);
  if (!f) notFound();
  // Sign-up with this feature's part ticked in the app's plan picker; free ones start on the free
  // plan.
  const startHref = f.free ? INVOICING_SIGN_UP_URL : moduleSignUpUrl(f.module);
  // What to tick for it in the plan picker, and what that costs, from the app's own plan rules.
  const part = f.free ? null : partForModule(f.module);
  const starting = part ? planSummary([part], "month") : null;
  // For a free feature, the paid part that adds to it, and what it costs.
  const pro =
    f.free && f.pro ? { name: PLAN_PART_INFO[f.pro].name, ...planSummary([f.pro], "month") } : null;
  const Picture = f.picture ? PICTURES[f.picture] : null;
  const howTo = f.guides[0];

  return (
    <>
      <JsonLd
        data={[
          breadcrumbs([
            ["Features", "/features"],
            [f.name, `/features/${f.slug}`],
          ]),
        ]}
      />
      <Section className="grid gap-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-start">
        <div className="fade-in-0 slide-in-from-bottom-3 grid animate-in gap-6 duration-700">
          <nav aria-label="Breadcrumb" className="text-muted-foreground text-sm">
            <Link href="/features" className="hover:text-foreground">
              Features
            </Link>
            <span aria-hidden="true" className="mx-2">
              /
            </span>
            <span aria-current="page">{f.name}</span>
          </nav>
          <SectionHeading as="h1" align="start" title={f.name} lead={f.tagline} />
          <p className="max-w-2xl text-pretty text-muted-foreground leading-relaxed">{f.intro}</p>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href={startHref} size="lg">
              Start free
              <ArrowRight className="rtl:rotate-180" />
            </ButtonLink>
            {howTo ? (
              <ButtonLink href={`/guides/${howTo}`} variant="outline" size="lg">
                How it works
              </ButtonLink>
            ) : null}
          </div>
        </div>
        <aside
          aria-label="Plans that include it"
          className="fade-in-0 slide-in-from-bottom-6 grid animate-in gap-4 rounded-2xl border bg-card fill-mode-both p-6 shadow-xs delay-150 duration-700 sm:p-7"
        >
          <h2 className="font-semibold">{starting ? "What to choose" : "Included in"}</h2>
          <ul className="grid gap-2">
            {starting ? (
              starting.lines.map((line) => (
                <li
                  key={line.part}
                  className="flex items-baseline justify-between gap-3 rounded-xl bg-accent/60 px-4 py-3 text-sm"
                >
                  <span className="font-medium">{line.name}</span>
                  <span className="tabular-nums">
                    <span className="font-semibold">{dollars(line.amount)}</span>
                    <span className="text-muted-foreground text-xs"> a month</span>
                  </span>
                </li>
              ))
            ) : (
              <>
                <li className="flex items-baseline justify-between gap-3 rounded-xl bg-accent/60 px-4 py-3 text-sm">
                  <span className="font-medium">{FREE_INVOICING_INFO.name}</span>
                  <span className="font-semibold">Free</span>
                </li>
                {pro ? (
                  <li className="flex items-baseline justify-between gap-3 rounded-xl border px-4 py-3 text-sm">
                    <span>
                      <span className="font-medium">{pro.name}</span>
                      <span className="text-muted-foreground"> for the extras</span>
                    </span>
                    <span className="tabular-nums">
                      <span className="font-semibold">{dollars(pro.total)}</span>
                      <span className="text-muted-foreground text-xs"> a month</span>
                    </span>
                  </li>
                ) : null}
              </>
            )}
          </ul>
          {starting && starting.lines.length > 1 ? (
            <p className="flex items-baseline justify-between gap-3 border-t pt-3 text-sm">
              <span className="text-muted-foreground">From</span>
              <span className="tabular-nums">
                <span className="font-semibold text-lg">{dollars(starting.total)}</span>
                <span className="text-muted-foreground text-xs"> a month</span>
              </span>
            </p>
          ) : null}
          {part === "reviews" ? (
            <p className="text-muted-foreground text-sm">
              {dollars(partPrice("reviews", ["marketplaces"], "month"))} a month on top of
              Marketplaces, if you also want your sales in your books.
            </p>
          ) : null}
          <p className="text-muted-foreground text-sm leading-6">
            {f.free
              ? "Per company, in US dollars. The free plan never ends, no card required; every other plan includes it too."
              : `Per company, in US dollars. ${TRIAL_DAYS} days free with everything included; cancel any time.`}{" "}
            <Link
              href="/pricing"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Compare plans
            </Link>
          </p>
        </aside>
      </Section>

      {f.sections.map((section, i) =>
        i === 0 && Picture ? (
          <Section key={section.title} tint className="grid gap-10 lg:grid-cols-2 lg:items-center">
            <div className="grid gap-6">
              <SectionHeading align="start" title={section.title} lead={section.body} />
              <Checklist items={section.points} />
            </div>
            <Picture />
          </Section>
        ) : (
          <Section
            key={section.title}
            tint={i % 2 === 0}
            className="grid gap-8 lg:grid-cols-2 lg:items-start"
          >
            <SectionHeading align="start" title={section.title} lead={section.body} />
            <Checklist items={section.points} className="lg:pt-2" />
          </Section>
        ),
      )}

      <Section tint={f.sections.length % 2 === 0} className="grid gap-12">
        <SectionHeading eyebrow="Getting started" title="How it works" />
        <ol className="grid gap-6 md:grid-cols-3">
          {f.steps.map((step, i) => (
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

      <Section tint={f.sections.length % 2 === 1} className="grid gap-12">
        <SectionHeading eyebrow="Questions" title="Good to know" />
        <Faq items={f.faq} />
      </Section>

      <Section tint={f.sections.length % 2 === 0} className="grid gap-10">
        <SectionHeading eyebrow="Guides" title="Read next" />
        <GuideLinks slugs={f.guides} />
      </Section>

      <div className="pt-20 sm:pt-28">
        <ClosingCta href={startHref} />
      </div>
    </>
  );
}
