import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ButtonLink } from "@/components/button";
import { anchor, GuideBlock } from "@/components/guide-blocks";
import { GuideLinks } from "@/components/guide-links";
import { Section } from "@/components/section";
import { POSTS, post, readingMinutes } from "@/content/blog";
import { formatDate } from "@/lib/invoice";
import { INVOICING_SIGN_UP_URL, SITE_URL } from "@/lib/site";

export function generateStaticParams() {
  return POSTS.map((p) => ({ slug: p.slug }));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const p = post((await params).slug);
  if (!p) return {};
  return {
    title: p.title,
    description: p.summary,
    alternates: { canonical: `/blog/${p.slug}` },
    openGraph: {
      type: "article",
      title: p.title,
      description: p.summary,
      publishedTime: p.date,
      modifiedTime: p.updated ?? p.date,
    },
  };
}

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const p = post((await params).slug);
  if (!p) notFound();
  const related = (p.related ?? []).map(post).filter((r) => r !== undefined);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: p.title,
    description: p.summary,
    datePublished: p.date,
    dateModified: p.updated ?? p.date,
    url: `${SITE_URL}/blog/${p.slug}`,
    author: { "@type": "Organization", name: "Bookalyze" },
    publisher: { "@type": "Organization", name: "Bookalyze" },
  };

  return (
    <Section className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_15rem] lg:items-start">
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: our own JSON, not user input
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <article className="grid min-w-0 max-w-3xl gap-10">
        <header className="fade-in-0 slide-in-from-bottom-3 grid animate-in gap-5 duration-700">
          <Link
            href="/blog"
            className="inline-flex w-fit items-center gap-1.5 text-muted-foreground text-sm hover:text-foreground"
          >
            <ArrowLeft className="size-3.5 rtl:rotate-180" />
            Blog
          </Link>
          <h1 className="text-balance font-semibold text-4xl tracking-tight sm:text-5xl">
            {p.title}
          </h1>
          <p className="text-pretty text-lg leading-relaxed sm:text-xl">{p.summary}</p>
          <p className="text-muted-foreground text-sm">
            {p.topic} · <time dateTime={p.date}>{formatDate(p.date)}</time>
            {p.updated ? (
              <>
                {" "}
                · updated <time dateTime={p.updated}>{formatDate(p.updated)}</time>
              </>
            ) : null}{" "}
            · {readingMinutes(p)} min read
          </p>
        </header>

        {p.sections.map((section) => (
          <section
            key={section.heading}
            id={anchor(section.heading)}
            aria-labelledby={`${anchor(section.heading)}-title`}
            className="grid scroll-mt-24 gap-5"
          >
            <h2
              id={`${anchor(section.heading)}-title`}
              className="font-semibold text-2xl tracking-tight"
            >
              {section.heading}
            </h2>
            {section.blocks.map((block, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a post's blocks never move
              <GuideBlock key={i} block={block} />
            ))}
          </section>
        ))}

        {p.guides?.length ? (
          <section aria-labelledby="guides-title" className="grid gap-5 pt-6">
            <h2 id="guides-title" className="font-semibold text-xl tracking-tight">
              How it works in Bookalyze
            </h2>
            <GuideLinks slugs={p.guides} />
          </section>
        ) : null}

        {related.length ? (
          <section aria-labelledby="related-title" className="grid gap-5 pt-6">
            <h2 id="related-title" className="font-semibold text-xl tracking-tight">
              Read next
            </h2>
            <ul className="grid gap-4 sm:grid-cols-2">
              {related.map((r) => (
                <li key={r.slug} className="group relative grid gap-2 rounded-2xl bg-sidebar p-5">
                  <p className="text-muted-foreground text-xs">{r.topic}</p>
                  <Link
                    href={`/blog/${r.slug}`}
                    className="font-semibold leading-snug after:absolute after:inset-0 group-hover:text-primary"
                  >
                    {r.title}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </article>

      <aside className="hidden lg:sticky lg:top-24 lg:grid lg:gap-6">
        <nav aria-label="In this article" className="grid gap-2 text-sm">
          <p className="font-medium">In this article</p>
          <ul className="grid gap-1.5 border-s ps-4 text-muted-foreground">
            {p.sections.map((s) => (
              <li key={s.heading}>
                <a href={`#${anchor(s.heading)}`} className="hover:text-foreground">
                  {s.heading}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="grid gap-3 rounded-2xl bg-sidebar p-5">
          <p className="font-medium text-sm">Invoicing, free for good</p>
          <p className="text-muted-foreground text-sm leading-6">
            Every document, your brand and Pay now. No card.
          </p>
          <ButtonLink href={INVOICING_SIGN_UP_URL} size="sm">
            Start invoicing free
          </ButtonLink>
          <Link
            href="/tools/invoice-generator"
            className="text-primary text-sm underline-offset-4 hover:underline"
          >
            Or try the free generator
          </Link>
        </div>
      </aside>
    </Section>
  );
}
