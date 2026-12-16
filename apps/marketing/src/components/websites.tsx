import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { WEBSITES, type Website } from "@/content/websites";
import { cn } from "@/lib/site";
import { Checklist } from "./section";

/**
 * The online store cards (Home, the Online stores page): what each kind of site brings in and how
 * it connects, each linking to its own page. The facts live in `content/websites.ts`.
 */
export function WebsiteCards({
  items = WEBSITES,
  className,
}: {
  items?: readonly Website[];
  className?: string;
}) {
  return (
    <div className={cn("grid gap-5 md:grid-cols-2 lg:grid-cols-3", className)}>
      {items.map((w) => (
        <article
          key={w.slug}
          className="group relative flex flex-col gap-5 rounded-2xl border bg-card p-6 shadow-xs transition-shadow hover:shadow-md sm:p-7"
        >
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-semibold text-2xl tracking-tight">
                <Link
                  href={`/online-stores/${w.slug}`}
                  className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none"
                >
                  {w.name}
                </Link>
              </h3>
              {w.connected ? (
                <span className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-success/12 px-2.5 py-1 font-medium text-success text-xs">
                  <span className="relative flex size-1.5">
                    <span className="anim-ping absolute inline-flex size-full rounded-full bg-success" />
                    <span className="relative inline-flex size-1.5 rounded-full bg-success" />
                  </span>
                  {w.api ? "Orders by API" : "Orders sync"}
                </span>
              ) : (
                <span className="inline-flex whitespace-nowrap rounded-full bg-muted px-2.5 py-1 font-medium text-muted-foreground text-xs">
                  Orders next
                </span>
              )}
            </div>
            <p className="text-muted-foreground text-sm leading-6">{w.where}</p>
          </div>
          <Checklist items={w.brings} />
          <p className="mt-auto rounded-xl bg-accent px-4 py-3 text-accent-foreground text-sm leading-6">
            {w.connect}
          </p>
          <span className="inline-flex items-center gap-1.5 font-medium text-primary text-sm">
            More about {w.name}
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5" />
          </span>
        </article>
      ))}
    </div>
  );
}

/** What isn't built yet, said plainly (the site's honesty rule). */
export function NotYet({ items, className }: { items: readonly string[]; className?: string }) {
  return (
    <ul className={cn("grid gap-2.5 text-sm leading-6", className)}>
      {items.map((item) => (
        <li key={item} className="flex gap-3">
          <span
            aria-hidden="true"
            className="mt-2.5 size-1.5 shrink-0 rounded-full bg-muted-foreground/50"
          />
          <span className="text-muted-foreground">{item}</span>
        </li>
      ))}
    </ul>
  );
}
