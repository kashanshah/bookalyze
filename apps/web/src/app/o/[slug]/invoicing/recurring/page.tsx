import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { getInvoicingContext } from "@/server/invoicing";

export const metadata: Metadata = { title: "Recurring invoices" };

/** Recurring schedules arrive in the next release; until then, the two ways to repeat a bill. */
export default async function RecurringPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await getInvoicingContext(slug);
  const base = `/o/${slug}/invoicing`;
  return (
    <div className="grid gap-6">
      <PageHeader
        title="Recurring invoices"
        description="Bill the same customer on a schedule (every month, quarter or year) and Bookalyze makes, sends and books each invoice for you."
      />
      <section className="grid gap-6 rounded-2xl border bg-card p-6 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="grid content-start gap-2">
          <p className="font-medium text-lg">Schedules are coming in the next update</p>
          <p className="max-w-md text-muted-foreground text-sm leading-relaxed">
            You&apos;ll pick an invoice, choose how often, and whether each one is sent
            automatically or saved as a draft for you to check. Nothing to set up now.
          </p>
        </div>
        <div className="grid gap-4">
          <p className="font-medium text-sm">Until then, repeating a bill takes two clicks</p>
          <ol className="grid gap-3 text-sm">
            <li className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-2">
              <span className="tabular text-muted-foreground">1</span>
              <span>
                Open last month&apos;s invoice and choose <strong>Duplicate</strong>. The copy is
                dated today with its due date worked out again.
              </span>
            </li>
            <li className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-2">
              <span className="tabular text-muted-foreground">2</span>
              <span>
                Or save the customer, lines and terms as a <strong>preset</strong> in the editor,
                and start each invoice from it.
              </span>
            </li>
          </ol>
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href={`${base}/invoices`}>Find an invoice to duplicate</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`${base}/new?kind=invoice`}>New invoice</Link>
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
