import type { Metadata } from "next";
import Link from "next/link";
import { ClosingCta } from "@/components/cta";
import { Section } from "@/components/section";
import { POSTS, readingMinutes } from "@/content/blog";
import { formatDate } from "@/lib/invoice";
import { INVOICING_SIGN_UP_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Blog",
  description:
    "Plain-language articles on invoicing, tax invoices, getting paid and selling online, from the team behind Bookalyze.",
  alternates: { canonical: "/blog" },
};

export default function BlogPage() {
  const [latest, ...rest] = POSTS;
  return (
    <>
      <Section className="grid gap-14">
        <div className="fade-in-0 slide-in-from-bottom-3 grid max-w-3xl animate-in gap-4 duration-700">
          <h1 className="text-balance font-semibold text-5xl tracking-tight sm:text-6xl">Blog</h1>
          <p className="text-pretty text-lg leading-relaxed sm:text-xl">
            Invoicing, tax and getting paid, written plainly. Useful whether or not you use
            Bookalyze.
          </p>
        </div>

        {latest ? (
          <article className="group relative grid gap-4 rounded-3xl bg-sidebar p-7 transition-colors hover:bg-accent/60 sm:p-10 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:gap-12">
            <div className="grid content-start gap-4">
              <p className="text-muted-foreground text-sm">
                {latest.topic} · {formatDate(latest.date)} · {readingMinutes(latest)} min read
              </p>
              <h2 className="text-balance font-semibold text-3xl tracking-tight sm:text-4xl">
                <Link
                  href={`/blog/${latest.slug}`}
                  className="after:absolute after:inset-0 after:rounded-3xl"
                >
                  {latest.title}
                </Link>
              </h2>
            </div>
            <p className="text-pretty text-lg leading-relaxed lg:pt-9">{latest.summary}</p>
          </article>
        ) : null}

        <ul className="grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
          {rest.map((p) => (
            <li key={p.slug} className="group relative grid content-start gap-3">
              <p className="text-muted-foreground text-sm">
                {p.topic} · {formatDate(p.date)}
              </p>
              <h2 className="text-balance font-semibold text-xl leading-snug tracking-tight">
                <Link
                  href={`/blog/${p.slug}`}
                  className="underline-offset-4 after:absolute after:inset-0 group-hover:text-primary group-hover:underline"
                >
                  {p.title}
                </Link>
              </h2>
              <p className="line-clamp-3 text-muted-foreground leading-7">{p.summary}</p>
              <p className="text-muted-foreground text-sm">{readingMinutes(p)} min read</p>
            </li>
          ))}
        </ul>
      </Section>

      <div className="pt-8 sm:pt-12">
        <ClosingCta
          title="Invoicing, free for good"
          lead="Every document, your brand, Pay now and reminders, with real books behind it. No card required."
          href={INVOICING_SIGN_UP_URL}
          action="Start invoicing free"
        />
      </div>
    </>
  );
}
