import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { ClosingCta } from "@/components/cta";
import { InvoiceGenerator } from "@/components/invoice-generator";
import { Checklist, Section } from "@/components/section";
import { GENERATOR_PAGES, type GeneratorPage } from "@/content/invoice-templates";
import { FREE_POINTS } from "@/content/invoicing";
import { INVOICING_SIGN_UP_URL } from "@/lib/site";

/** The free invoice generator, on its own page or a template page (`page` given). */
export function GeneratorScreen({ page }: { page?: GeneratorPage }) {
  return (
    <>
      <section className="mx-auto grid max-w-6xl gap-10 px-4 pt-14 pb-20 sm:px-6 sm:pt-20">
        <div className="fade-in-0 slide-in-from-bottom-3 grid max-w-3xl animate-in gap-5 duration-700">
          <nav aria-label="Breadcrumb" className="text-muted-foreground text-sm">
            <Link href="/invoicing" className="hover:text-foreground">
              Invoicing
            </Link>
            <span aria-hidden="true" className="mx-2">
              /
            </span>
            {page ? (
              <Link href="/tools/invoice-generator" className="hover:text-foreground">
                Free invoice generator
              </Link>
            ) : (
              <span aria-current="page">Free invoice generator</span>
            )}
          </nav>
          <h1 className="text-balance font-semibold text-4xl tracking-tight sm:text-6xl">
            {page ? page.name : "Free invoice generator"}
          </h1>
          <p className="text-pretty text-lg leading-relaxed sm:text-xl">
            {page
              ? page.summary
              : "Fill it in, watch the invoice as you type, and download a PDF. No sign-up, nothing to install, and the totals add up to the cent."}
          </p>
        </div>
        <InvoiceGenerator
          sampleId={page?.sample}
          template={page?.template}
          storageKey={`bookalyze-invoice-generator${page ? `-${page.slug}` : ""}`}
        />
      </section>

      {page ? (
        <Section tint className="grid gap-12 lg:grid-cols-2 lg:items-start">
          <div className="grid content-start gap-5">
            <h2 className="text-balance font-semibold text-3xl tracking-tight sm:text-4xl">
              What it should show
            </h2>
            <Checklist items={page.musts} className="text-base" />
          </div>
          <div className="grid content-start gap-5">
            <h2 className="font-semibold text-2xl tracking-tight">Good to know</h2>
            <ul className="grid gap-3 leading-7">
              {page.tips.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            <p className="text-muted-foreground text-sm leading-6">
              General guidance, checked in November 2026, not tax advice. Rules change; check with
              your tax office or an adviser.
            </p>
            {page.readMore ? (
              <Link
                href={page.readMore.href}
                className="inline-flex items-center gap-1.5 font-medium text-primary underline-offset-4 hover:underline"
              >
                {page.readMore.label}
                <ArrowRight className="size-4 rtl:rotate-180" />
              </Link>
            ) : null}
          </div>
        </Section>
      ) : null}

      <Section tint={!page} className="grid gap-12 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="grid content-start gap-5">
          <h2 className="text-balance font-semibold text-3xl tracking-tight sm:text-4xl">
            Sending more than one?
          </h2>
          <p className="text-pretty text-lg leading-relaxed">
            The generator makes a PDF. A free Bookalyze account sends it, chases it and gets it
            paid, and keeps every invoice in real books.
          </p>
          <a
            href={INVOICING_SIGN_UP_URL}
            className="inline-flex w-fit items-center gap-1.5 font-medium text-primary underline-offset-4 hover:underline"
          >
            Create a free account, no card required
            <ArrowRight className="size-4 rtl:rotate-180" />
          </a>
        </div>
        <Checklist items={FREE_POINTS} className="text-base" />
      </Section>

      <Section className="grid gap-8">
        <h2 className="font-semibold text-2xl tracking-tight">
          Invoice templates by country and trade
        </h2>
        <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {GENERATOR_PAGES.filter((p) => p.slug !== page?.slug).map((p) => (
            <li key={p.slug}>
              <Link
                href={`/tools/invoice-generator/${p.slug}`}
                className="group -m-3 grid gap-1 rounded-xl p-3 transition-colors hover:bg-accent/60"
              >
                <span className="font-semibold group-hover:text-primary">{p.name}</span>
                <span className="text-muted-foreground text-sm leading-6">{p.summary}</span>
              </Link>
            </li>
          ))}
          {page ? (
            <li>
              <Link
                href="/tools/invoice-generator"
                className="group -m-3 grid gap-1 rounded-xl p-3 transition-colors hover:bg-accent/60"
              >
                <span className="font-semibold group-hover:text-primary">
                  Free invoice generator
                </span>
                <span className="text-muted-foreground text-sm leading-6">
                  A blank invoice for any country, in any currency.
                </span>
              </Link>
            </li>
          ) : null}
        </ul>
      </Section>

      <ClosingCta
        title="Invoicing, free for good"
        lead="Email with the PDF, a Pay now button, reminders and real books behind every invoice. No card required."
        href={INVOICING_SIGN_UP_URL}
        action="Start invoicing free"
      />
    </>
  );
}
