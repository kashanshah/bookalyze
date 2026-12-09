import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ClosingCta } from "@/components/cta";
import { Section, SectionHeading } from "@/components/section";
import { COMPARISONS } from "@/content/comparisons";

export const metadata: Metadata = {
  title: "Compare Bookalyze",
  description:
    "How Bookalyze compares with other marketplace accounting tools: what each does, what each costs, and which fits your business.",
  alternates: { canonical: "/compare" },
};

export default function ComparePage() {
  return (
    <>
      <Section className="grid gap-12">
        <div className="fade-in-0 slide-in-from-bottom-3 animate-in duration-700">
          <SectionHeading
            as="h1"
            eyebrow="Compare"
            title="Bookalyze and the alternatives"
            lead="Honest side-by-side comparisons: what each tool does, what it costs, and who it suits better."
          />
        </div>
        <ul className="mx-auto grid w-full max-w-3xl gap-4">
          {COMPARISONS.map((c) => (
            <li key={c.slug}>
              <Link
                href={`/compare/${c.slug}`}
                className="group grid gap-2 rounded-2xl border bg-card p-6 shadow-xs transition-colors hover:bg-accent"
              >
                <span className="flex items-center justify-between gap-4 font-semibold text-lg">
                  Bookalyze vs {c.name}
                  <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 rtl:rotate-180" />
                </span>
                <span className="text-muted-foreground text-sm leading-6">{c.description}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>
      <div className="pt-4 sm:pt-8">
        <ClosingCta />
      </div>
    </>
  );
}
