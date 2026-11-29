import { Download, FileText, Globe, Mail, Phone } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { PortalDocument, PortalView } from "@/server/invoicing-portal";

/**
 * The customer's portal: everything a company has sent them in one place. What they owe (by
 * currency), quotes waiting for an answer, every document with its own page and PDF, and a
 * statement for the last year. The company's brand and nothing of ours beyond a small badge on
 * free invoicing. A plain view of `PortalView`, so the development preview can draw it too.
 */
export function PortalPage({
  view,
  statementHref,
}: {
  view: PortalView;
  /** The URL for another statement currency. */
  statementHref: (currency: string) => string;
}) {
  return (
    <PortalShell company={view.company} badge={view.badge}>
      <div className="fade-in-0 slide-in-from-bottom-2 grid animate-in gap-1">
        <p className="text-muted-foreground text-sm">Your account with {view.company.name}</p>
        <h1 className="font-semibold text-2xl tracking-tight">{view.customerName}</h1>
      </div>

      <section aria-labelledby="owed" className="grid gap-3">
        <h2 id="owed" className="sr-only">
          What you owe
        </h2>
        {view.balances.length ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {view.balances.map((b) => (
              <div key={b.currency} className="rounded-2xl border bg-card p-5 shadow-sm">
                <p className="text-muted-foreground text-sm">You owe</p>
                <p className="tabular mt-1 font-semibold text-[28px] leading-none tracking-tight">
                  {b.owed}
                </p>
                <p className="mt-2 text-muted-foreground text-sm">
                  {b.openCount} open {b.openCount === 1 ? "invoice" : "invoices"}
                  {b.overdue ? (
                    <>
                      {" · "}
                      <span className="text-destructive">{b.overdue} overdue</span>
                    </>
                  ) : null}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border bg-card p-5 shadow-sm">
            <p className="font-medium">You're all paid up.</p>
            <p className="mt-1 text-muted-foreground text-sm">Nothing is owed right now.</p>
          </div>
        )}
      </section>

      {view.quotes.length ? (
        <section aria-labelledby="quotes" className="grid gap-3">
          <h2 id="quotes" className="font-semibold text-base">
            Quotes waiting for your answer
          </h2>
          <ul className="grid gap-2">
            {view.quotes.map((q) => (
              <li
                key={q.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-3 shadow-sm"
              >
                <div className="min-w-0">
                  <p className="font-medium">
                    {q.kindLabel} {q.number}
                  </p>
                  <p className="text-muted-foreground text-sm">
                    {q.issued}
                    {q.dateNote ? ` · ${q.dateNote}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="tabular text-sm">{q.total}</span>
                  {q.href ? (
                    <Button asChild size="sm">
                      <Link href={q.href}>View and answer</Link>
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="documents" className="grid gap-3">
        <h2 id="documents" className="font-semibold text-base">
          Documents
        </h2>
        {view.documents.length ? (
          <DocumentTable documents={view.documents} />
        ) : (
          <p className="rounded-2xl border bg-card p-5 text-muted-foreground text-sm shadow-sm">
            Nothing has been sent to you yet.
          </p>
        )}
      </section>

      {view.statement ? (
        <section aria-labelledby="statement" className="grid gap-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="statement" className="font-semibold text-base">
                Statement
              </h2>
              <p className="text-muted-foreground text-sm">{view.statement.period}</p>
            </div>
            {view.statement.currencies.length > 1 ? (
              <nav aria-label="Statement currency" className="flex flex-wrap gap-1">
                {view.statement.currencies.map((c) => (
                  <Button
                    key={c}
                    asChild
                    size="sm"
                    variant={c === view.statement?.currency ? "secondary" : "ghost"}
                  >
                    <Link
                      href={statementHref(c)}
                      scroll={false}
                      aria-current={c === view.statement?.currency ? "true" : undefined}
                    >
                      {c}
                    </Link>
                  </Button>
                ))}
              </nav>
            ) : null}
          </div>
          <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
            <dl className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4">
              {[
                ["Opening balance", view.statement.opening],
                ["Billed", view.statement.billed],
                ["Paid", view.statement.paid],
                ["Balance", view.statement.closing],
              ].map(([label, value]) => (
                <div key={label} className="bg-card px-4 py-3">
                  <dt className="text-muted-foreground text-xs">{label}</dt>
                  <dd className="tabular mt-0.5 font-medium text-sm">{value}</dd>
                </div>
              ))}
            </dl>
            {view.statement.lines.length ? (
              <table className="w-full border-t text-sm">
                <thead className="max-sm:sr-only">
                  <tr className="text-muted-foreground text-xs">
                    <th className="px-4 py-2 text-start font-medium">Date</th>
                    <th className="px-4 py-2 text-start font-medium">Details</th>
                    <th className="px-4 py-2 text-end font-medium">Billed</th>
                    <th className="px-4 py-2 text-end font-medium">Paid</th>
                    <th className="px-4 py-2 text-end font-medium">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {view.statement.lines.map((l, i) => (
                    <tr
                      // biome-ignore lint/suspicious/noArrayIndexKey: lines have no id of their own.
                      key={i}
                      className="max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-x-3 max-sm:px-4 max-sm:py-2.5"
                    >
                      <td className="tabular whitespace-nowrap px-4 py-2 text-muted-foreground max-sm:order-2 max-sm:col-span-2 max-sm:p-0 max-sm:text-xs">
                        {l.date}
                      </td>
                      <td className="px-4 py-2 max-sm:order-1 max-sm:p-0">{l.description}</td>
                      <td className="tabular px-4 py-2 text-end max-sm:hidden">{l.charge}</td>
                      <td className="tabular px-4 py-2 text-end max-sm:hidden">{l.credit}</td>
                      <td className="tabular px-4 py-2 text-end max-sm:order-1 max-sm:p-0">
                        <span className="sm:hidden">
                          {l.charge ? `+${l.charge}` : l.credit ? `−${l.credit}` : ""}
                        </span>
                        <span className="max-sm:hidden">{l.balance}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="border-t px-4 py-3 text-muted-foreground text-sm">
                Nothing billed or paid in this period.
              </p>
            )}
          </div>
        </section>
      ) : null}
    </PortalShell>
  );
}

/** Documents: a table on wider screens, a two-line list on a phone. */
function DocumentTable({ documents }: { documents: PortalDocument[] }) {
  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
      <table className="w-full text-sm">
        <thead className="max-md:sr-only">
          <tr className="border-b text-muted-foreground text-xs">
            <th className="px-4 py-2 text-start font-medium">Document</th>
            <th className="px-4 py-2 text-start font-medium">Date</th>
            <th className="px-4 py-2 text-start font-medium">Status</th>
            <th className="px-4 py-2 text-end font-medium">Total</th>
            <th className="px-4 py-2 text-end font-medium">To pay</th>
            <th className="px-4 py-2">
              <span className="sr-only">PDF</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {documents.map((d) => (
            <tr
              key={d.id}
              className="max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:items-center max-md:gap-x-3 max-md:gap-y-1 max-md:px-4 max-md:py-3"
            >
              <td className="px-4 py-2.5 max-md:p-0">
                {d.href ? (
                  <Link href={d.href} className="font-medium hover:underline">
                    {d.kindLabel} {d.number}
                  </Link>
                ) : (
                  <span className="font-medium">
                    {d.kindLabel} {d.number}
                  </span>
                )}
              </td>
              <td className="px-4 py-2.5 text-muted-foreground max-md:order-3 max-md:p-0 max-md:text-xs">
                <span className="tabular">{d.issued}</span>
                {d.dateNote ? (
                  <span
                    className={cn(
                      "block text-xs max-md:inline",
                      d.status.tone === "destructive" && "text-destructive",
                    )}
                  >
                    <span className="md:hidden"> · </span>
                    {d.dateNote}
                  </span>
                ) : null}
              </td>
              <td className="px-4 py-2.5 max-md:order-4 max-md:p-0 max-md:text-end">
                <Badge
                  variant={d.status.tone}
                  className={d.status.tone === "outline" ? "text-muted-foreground" : undefined}
                >
                  {d.status.label}
                </Badge>
              </td>
              <td className="tabular px-4 py-2.5 text-end max-md:hidden">{d.total}</td>
              <td className="tabular px-4 py-2.5 text-end max-md:order-2 max-md:p-0">
                {d.balance ?? <span className="md:hidden">{d.total}</span>}
              </td>
              <td className="px-2 py-2.5 text-end max-md:hidden">
                {d.pdfHref ? (
                  <Button asChild variant="ghost" size="icon" className="size-8">
                    <a href={`${d.pdfHref}?download=1`} aria-label={`Download ${d.number} as PDF`}>
                      <Download />
                    </a>
                  </Button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The company's band and header, the page body, and the badge footer. */
export function PortalShell({
  company,
  badge,
  children,
}: {
  company: PortalView["company"];
  badge: boolean;
  children: ReactNode;
}) {
  const accent = company.accentColor;
  return (
    <div className="min-h-dvh bg-muted/40 dark:bg-background">
      <div
        aria-hidden
        className="h-1 bg-primary"
        style={accent ? { backgroundColor: accent } : undefined}
      />
      <header className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 pt-6 sm:px-6 sm:pt-10">
        {company.logoUrl ? (
          // biome-ignore lint/performance/noImgElement: an inline data: URL, nothing to optimise
          <img
            src={company.logoUrl}
            alt={company.name}
            className="h-10 w-auto max-w-[180px] rounded-sm object-contain dark:bg-white dark:p-1"
          />
        ) : (
          <span className="truncate font-semibold text-lg tracking-tight">{company.name}</span>
        )}
      </header>
      <main className="mx-auto grid max-w-5xl gap-8 px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      <footer className="mx-auto grid max-w-5xl justify-items-center gap-4 px-4 pb-10 text-muted-foreground text-xs sm:px-6">
        <Contact company={company} />
        {badge ? (
          <a
            href="https://bookalyze.com/invoicing?ref=portal"
            className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 hover:text-foreground"
          >
            Made with <span className="font-medium text-foreground">Bookalyze</span>
          </a>
        ) : null}
      </footer>
    </div>
  );
}

function Contact({ company }: { company: PortalView["company"] }) {
  if (!company.email && !company.phone && !company.website) return null;
  const site = company.website
    ? company.website.startsWith("http")
      ? company.website
      : `https://${company.website}`
    : null;
  return (
    <ul className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm">
      {company.email ? (
        <li>
          <a
            href={`mailto:${company.email}`}
            className="inline-flex items-center gap-2 hover:text-foreground"
          >
            <Mail className="size-4" />
            {company.email}
          </a>
        </li>
      ) : null}
      {company.phone ? (
        <li>
          <a
            href={`tel:${company.phone.replace(/[^\d+]/g, "")}`}
            className="inline-flex items-center gap-2 hover:text-foreground"
          >
            <Phone className="size-4" />
            {company.phone}
          </a>
        </li>
      ) : null}
      {site ? (
        <li>
          <a
            href={site}
            rel="noreferrer"
            target="_blank"
            className="inline-flex items-center gap-2 hover:text-foreground"
          >
            <Globe className="size-4" />
            {company.website?.replace(/^https?:\/\//, "")}
          </a>
        </li>
      ) : null}
    </ul>
  );
}

/** The page a link shows once the company is no longer on Invoicing Pro. */
export function PortalUnavailable({
  companyName,
  companyEmail,
}: {
  companyName: string;
  companyEmail: string | null;
}) {
  return (
    <div className="grid min-h-dvh place-items-center bg-muted/40 px-4 dark:bg-background">
      <div className="fade-in-0 grid max-w-sm animate-in justify-items-center gap-3 rounded-2xl border bg-card p-6 text-center shadow-sm">
        <FileText className="size-6 text-muted-foreground" aria-hidden />
        <h1 className="font-semibold text-lg">This page isn't available any more</h1>
        <p className="text-muted-foreground text-sm">
          Contact {companyName} for your documents.
          {companyEmail ? (
            <>
              {" "}
              <a
                href={`mailto:${companyEmail}`}
                className="font-medium text-foreground underline-offset-4 hover:underline"
              >
                {companyEmail}
              </a>
            </>
          ) : null}
        </p>
      </div>
    </div>
  );
}
