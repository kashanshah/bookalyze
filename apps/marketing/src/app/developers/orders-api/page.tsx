import { ArrowRight, FileCode2, KeyRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { DocBlocks } from "@/components/api-doc";
import { ButtonLink } from "@/components/button";
import { JsonLd } from "@/components/json-ld";
import { Section } from "@/components/section";
import { ORDERS_API_PATH, ordersApiDoc } from "@/lib/orders-api-doc";
import { APP_URL, OG_ALT, SIGN_UP_URL } from "@/lib/site";
import { breadcrumbs } from "@/lib/structured-data";

const TITLE = "Orders API: send your website's orders to Bookalyze";
const DESCRIPTION =
  "Developer guide for custom-built online stores: send each order to Bookalyze with one PUT request. Authentication, the order object, every endpoint, errors, and examples in cURL, TypeScript, PHP and Python.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: {
    canonical: ORDERS_API_PATH,
    types: { "text/markdown": `${ORDERS_API_PATH}.md` },
  },
  openGraph: {
    type: "article",
    title: TITLE,
    description: DESCRIPTION,
    images: [{ url: "/opengraph-image.png", width: 1200, height: 630, alt: OG_ALT }],
  },
};

export default function OrdersApiPage() {
  const doc = ordersApiDoc();
  const contents = (
    <ol className="grid gap-1.5 border-s ps-4 text-muted-foreground">
      {doc.sections.map((s) => (
        <li key={s.id}>
          <a href={`#${s.id}`} className="hover:text-foreground">
            {s.title}
          </a>
        </li>
      ))}
    </ol>
  );
  return (
    <Section className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_15rem] lg:items-start">
      <JsonLd
        data={[
          {
            "@context": "https://schema.org",
            "@type": "TechArticle",
            headline: TITLE,
            description: DESCRIPTION,
            proficiencyLevel: "Beginner",
          },
          breadcrumbs([
            ["Developers", "/developers"],
            ["Orders API", ORDERS_API_PATH],
          ]),
        ]}
      />
      <article className="grid min-w-0 gap-12">
        <header className="fade-in-0 slide-in-from-bottom-3 grid animate-in gap-5 duration-700">
          <nav aria-label="Breadcrumb" className="text-muted-foreground text-sm">
            <Link href="/developers" className="hover:text-foreground">
              Developers
            </Link>
            <span aria-hidden="true" className="mx-2">
              /
            </span>
            <span>Orders API</span>
          </nav>
          <h1 className="text-balance font-semibold text-3xl tracking-tight sm:text-4xl">
            {doc.title}
          </h1>
          <div className="grid max-w-2xl gap-4 text-lg text-muted-foreground leading-relaxed">
            <DocBlocks tokens={doc.intro} />
          </div>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href={`${APP_URL}/sign-in`}>
              <KeyRound />
              Make a site key
            </ButtonLink>
            <ButtonLink href={`${ORDERS_API_PATH}.md`} variant="outline">
              <FileCode2 />
              Markdown for your AI assistant
            </ButtonLink>
          </div>
          <details className="rounded-xl border bg-card px-4 py-3 text-sm lg:hidden">
            <summary className="cursor-pointer font-medium">On this page</summary>
            <nav aria-label="On this page" className="mt-3">
              {contents}
            </nav>
          </details>
        </header>

        {doc.sections.map((section) => (
          <section
            key={section.id}
            aria-labelledby={section.id}
            className="grid min-w-0 scroll-mt-24 gap-5"
          >
            <h2
              id={section.id}
              className="scroll-mt-24 border-t pt-10 font-semibold text-2xl tracking-tight"
            >
              <a href={`#${section.id}`}>{section.title}</a>
            </h2>
            <DocBlocks tokens={section.tokens} />
          </section>
        ))}

        <aside className="grid gap-4 rounded-2xl border bg-sidebar p-6 sm:flex sm:items-center sm:justify-between">
          <p>
            <span className="block font-medium">Stuck, or something unclear?</span>
            <span className="text-muted-foreground text-sm">
              Tell us what you tried and what Bookalyze answered. We read every message and fix this
              page.
            </span>
          </p>
          <ButtonLink href="/contact?topic=help" variant="outline">
            Contact us
          </ButtonLink>
        </aside>
      </article>

      <aside className="hidden lg:sticky lg:top-24 lg:grid lg:gap-6">
        <nav aria-label="On this page" className="grid gap-2 text-sm">
          <p className="font-medium">On this page</p>
          {contents}
        </nav>
        <div className="grid gap-2 rounded-xl border bg-card p-4 text-sm">
          <p className="font-medium">New to Bookalyze?</p>
          <p className="text-muted-foreground">Add your site as a channel, then make its key.</p>
          <Link
            href={SIGN_UP_URL}
            className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
          >
            Start free
            <ArrowRight className="size-3.5 rtl:rotate-180" />
          </Link>
        </div>
      </aside>
    </Section>
  );
}
