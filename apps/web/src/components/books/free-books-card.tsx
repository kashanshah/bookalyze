"use client";

import { ArrowRight, BookOpenCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { turnOnFreeBooksAction } from "@/app/o/[slug]/settings/modules/actions";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

/**
 * For a company that started with invoicing only: its books are free too, and already hold every
 * invoice and payment. One click switches on Accounting and Banking.
 */
export function FreeBooksCard({
  slug,
  canEdit,
  className,
}: {
  slug: string;
  /** Owners and admins switch features on; anyone else is told who can. */
  canEdit: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <section
      className={cn(
        "fade-in-0 flex animate-in flex-wrap items-start gap-4 rounded-2xl border bg-card p-5 shadow-xs sm:flex-nowrap",
        className,
      )}
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-success/12 text-success">
        <BookOpenCheck className="size-5" />
      </span>
      <div className="grid min-w-0 flex-1 gap-1">
        <h2 className="font-semibold">Your books are free too</h2>
        <p className="text-muted-foreground text-sm">
          Every invoice and payment is already in them. Add your other income and spending, upload
          bank statements, reconcile, and see your profit and loss, at no cost.
        </p>
      </div>
      {canEdit ? (
        <Button
          className="shrink-0"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const result = await turnOnFreeBooksAction(slug);
              if (!result.ok) {
                toast.error(result.message);
                return;
              }
              toast.success("Your books are on.");
              router.push(`/o/${slug}/accounting/transactions`);
              router.refresh();
            })
          }
        >
          {pending ? <Spinner /> : <ArrowRight className="rtl:rotate-180" />}
          Open my books
        </Button>
      ) : (
        <p className="shrink-0 self-center text-muted-foreground text-sm">
          An owner or admin can switch them on.
        </p>
      )}
    </section>
  );
}
