import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ButtonLink } from "@/components/button";
import { ClosingCta } from "@/components/cta";
import { Faq } from "@/components/faq";
import { GuideLinks } from "@/components/guide-links";
import { JsonLd } from "@/components/json-ld";
import { Checklist, Section, SectionHeading } from "@/components/section";
import { type Cell, COMPARISONS, comparison } from "@/content/comparisons";
import { SIGN_UP_URL } from "@/lib/site";
import { breadcrumbs } from "@/lib/structured-data";

export function generateStaticParams() {
  return COMPARISONS.map((c) => ({ slug: c.slug }));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const c = comparison((await params).slug);
  if (!c) return {};
  return {
    title: c.title,
    description: c.description,
    alternates: { canonical: `/compare/${c.slug}` },
  };
}

/** A yes, a no, or a few words, in one cell of the table. */
function CellValue({ cell }: { cell: Cell }) {
  if (cell === true || cell === false) {
    return (
      <span className="inline-flex items-center gap-2">
        <svg
          viewBox="0 0 16 16"
          aria-hidden="true"
          className={
            cell
              ? "size-4 shrink-0 fill-none stroke-2 stroke-success"
              : "size-4 shrink-0 fill-none stroke-2 stroke-muted-foreground"
          }
        >
          {cell ? (
            <path d="m3.5 8.5 3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
          ) : (
            <path d="M4.5 4.5l7 7m0-7-7 7" strokeLinecap="round" />
          )}
        </svg>
        <span className={cell ? "" : "text-muted-foreground"}>{cell ? "Yes" : "No"}</span>
      </span>
    );
  }
  return <span>{cell}</span>;
}

export default async function ComparePage({ params }: { params: Promise<{ slug: string }> }) {
  const c = comparison((await params).slug);
  if (!c) notFound();

  return (
    <>
      <JsonLd
        data={[
          breadcrumbs([
            ["Compare", "/compare"],
            [`Bookalyze vs ${c.name}`, `/compare/${c.slug}`],
          ]),
        ]}
      />
      <Section className="grid gap-10">
        <div className="fade-in-0 slide-in-from-bottom-3 grid animate-in gap-6 duration-700">
          <nav aria-label="Breadcrumb" className="text-muted-foreground text-sm">
            <Link href="/compare" className="hover:text-foreground">
              Compare
            </Link>
            <span aria-hidden="true" className="mx-2">
              /
            </span>
            <span aria-current="page">Bookalyze vs {c.name}</span>
          </nav>
          <SectionHeading as="h1" align="start" title={c.heading} lead={c.lead} />
          <p className="max-w-3xl text-pretty text-muted-foreground leading-relaxed">{c.intro}</p>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href={SIGN_UP_URL} size="lg">
              Start free
              <ArrowRight className="rtl:rotate-180" />
            </ButtonLink>
            <ButtonLink href="/pricing" variant="outline" size="lg">
              See pricing
            </ButtonLink>
          </div>
        </div>
        <div className="fade-in-0 slide-in-from-bottom-6 grid animate-in gap-4 fill-mode-both delay-150 duration-700 md:grid-cols-2">
          {c.pick.map((p) => (
            <div
              key={p.who}
              className="grid content-start gap-4 rounded-2xl border bg-card p-6 shadow-xs"
            >
              <h2 className="font-semibold">{p.who}</h2>
              <Checklist items={p.when} />
            </div>
          ))}
        </div>
      </Section>

      <Section tint className="grid gap-10">
        <SectionHeading
          eyebrow="Side by side"
          title={`Bookalyze and ${c.name}, feature by feature`}
          lead={c.checked}
        />
        <div className="hidden overflow-hidden rounded-2xl border bg-card shadow-xs md:block">
          <table className="w-full text-start text-sm [&_th]:text-start">
            <caption className="sr-only">Bookalyze compared with {c.name}</caption>
            <thead>
              <tr className="border-b">
                <th scope="col" className="w-2/5 px-5 py-4 font-medium text-muted-foreground">
                  <span className="sr-only">Feature</span>
                </th>
                <th scope="col" className="px-5 py-4 font-semibold">
                  Bookalyze
                </th>
                <th scope="col" className="px-5 py-4 font-semibold">
                  {c.name}
                </th>
              </tr>
            </thead>
            {c.table.map((group) => (
              <tbody key={group.title} className="border-b last:border-b-0">
                <tr className="bg-muted/50">
                  <th scope="colgroup" colSpan={3} className="px-5 py-2.5 font-semibold">
                    {group.title}
                  </th>
                </tr>
                {group.rows.map((row) => (
                  <tr key={row.feature} className="border-t align-top">
                    <th scope="row" className="px-5 py-3.5 font-normal">
                      {row.feature}
                    </th>
                    <td className="px-5 py-3.5 leading-6">
                      <CellValue cell={row.us} />
                    </td>
                    <td className="px-5 py-3.5 leading-6">
                      <CellValue cell={row.them} />
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
        {/* On phones, each row as a small card: the table would need scrolling sideways. */}
        <div className="grid gap-8 md:hidden">
          {c.table.map((group) => (
            <div key={group.title} className="grid gap-3">
              <h3 className="font-semibold">{group.title}</h3>
              <ul className="grid gap-3">
                {group.rows.map((row) => (
                  <li
                    key={row.feature}
                    className="grid gap-2.5 rounded-2xl border bg-card p-4 text-sm shadow-xs"
                  >
                    <p className="font-medium">{row.feature}</p>
                    <dl className="grid grid-cols-[6rem_1fr] gap-x-3 gap-y-2 leading-6">
                      <dt className="text-muted-foreground">Bookalyze</dt>
                      <dd>
                        <CellValue cell={row.us} />
                      </dd>
                      <dt className="text-muted-foreground">{c.name}</dt>
                      <dd>
                        <CellValue cell={row.them} />
                      </dd>
                    </dl>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>

      {c.sections.map((section, i) => (
        <Section
          key={section.title}
          tint={i % 2 === 1}
          className="grid gap-8 lg:grid-cols-2 lg:items-start"
        >
          <SectionHeading align="start" title={section.title} lead={section.body} />
          <Checklist items={section.points} className="lg:pt-2" />
        </Section>
      ))}

      <Section tint={c.sections.length % 2 === 1} className="grid gap-12">
        <SectionHeading eyebrow="Questions" title={`Bookalyze or ${c.name}?`} />
        <Faq items={c.faq} />
      </Section>

      <Section tint={c.sections.length % 2 === 0} className="grid gap-10">
        <SectionHeading eyebrow="Guides" title="Read next" />
        <GuideLinks slugs={c.guides} />
      </Section>

      <div className="pt-20 sm:pt-28">
        <ClosingCta title={c.cta} />
      </div>
    </>
  );
}
