"use client";

import { BookCheck, RefreshCw, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { postSettlementsAction, repostSettlementsAction, unpostSettlementAction } from "./actions";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "Post to books" for one settlement. */
export function PostSettlementButton({ slug, id }: { slug: string; id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      onClick={() =>
        start(async () => {
          const result = await postSettlementsAction(slug, { id });
          if (!result.ok) return void toast.error(result.message);
          toast.success("In your books", {
            description: "Next, match its bank deposit (below), so its sales are counted once.",
          });
          router.refresh();
        })
      }
      disabled={pending}
    >
      {pending ? <Spinner /> : <BookCheck />}
      {pending ? "Posting…" : "Post to books"}
    </Button>
  );
}

/**
 * "Take out of books": reverses the settlement's entry. When its matched deposit is on a finished
 * bank reconciliation (`reconciled`), it asks first: the deposit stays as the statement shows it.
 */
export function UnpostSettlementButton({
  slug,
  id,
  reconciled = null,
}: {
  slug: string;
  id: string;
  reconciled?: { account: string; statement: string; clearing: string } | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const unpost = () =>
    start(async () => {
      const result = await unpostSettlementAction(slug, id, reconciled !== null);
      if (!result.ok) return void toast.error(result.message);
      setOpen(false);
      toast.success("Taken out of your books", {
        description: reconciled
          ? `Its entry was reversed. The deposit is still in ${reconciled.clearing}.`
          : "Its entry was reversed. You can post it again.",
      });
      router.refresh();
    });
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => (reconciled ? setOpen(true) : unpost())}
        disabled={pending}
      >
        {pending ? <Spinner /> : <Undo2 />}
        Take out of books
      </Button>
      {reconciled ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Take it out and leave the deposit?</DialogTitle>
              <DialogDescription>
                Its deposit is reconciled in {reconciled.account}, on the statement of{" "}
                {reconciled.statement}. The deposit and that reconciliation stay exactly as they
                are; only the settlement's own entry is reversed. The deposit is then left in{" "}
                {reconciled.clearing}: add a journal entry to move it to the account it belongs in.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="button" onClick={unpost} disabled={pending}>
                {pending ? <Spinner /> : <Undo2 />}
                Take out, leave the deposit
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}

/**
 * "Post again": reverses the settlement's entry and posts it with the accounts as they are now.
 * Its matched deposit stays matched.
 */
export function RepostSettlementButton({ slug, id }: { slug: string; id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={() =>
        start(async () => {
          const result = await repostSettlementsAction(slug, { id });
          if (!result.ok) return void toast.error(result.message);
          toast.success("Posted again", {
            description: "With the accounts as they are now. Its deposit is still matched.",
          });
          router.refresh();
        })
      }
      disabled={pending}
    >
      {pending ? <Spinner /> : <RefreshCw />}
      Post again
    </Button>
  );
}

/**
 * "Post N again": every settlement in the books, with the accounts as they are now (after
 * they changed). Calls the server a page at a time.
 */
export function RepostAllSettlementsButton({ slug, count }: { slug: string; count: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      onClick={() =>
        start(async () => {
          let reposted = 0;
          let failed = 0;
          let message: string | null = null;
          let after: string | null = null;
          do {
            const result = await repostSettlementsAction(slug, { after });
            if (!result.ok) return void toast.error(result.message);
            reposted += result.reposted;
            failed += result.failed;
            message ??= result.message;
            after = result.next;
          } while (after);
          router.refresh();
          toast.success(
            `${plural(reposted, "settlement")} posted again`,
            failed
              ? { description: `${plural(failed, "settlement")} couldn't be: ${message}` }
              : { description: "Matched deposits are still matched." },
          );
        })
      }
      disabled={pending}
    >
      {pending ? <Spinner /> : <RefreshCw />}
      {pending ? "Posting again…" : `Post ${plural(count, "settlement")} again`}
    </Button>
  );
}

/** "Post N ready": every settlement from the start date on that isn't in the books. */
export function PostAllSettlementsButton({ slug, count }: { slug: string; count: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      onClick={() =>
        start(async () => {
          const result = await postSettlementsAction(slug, { all: true });
          if (!result.ok) return void toast.error(result.message);
          router.refresh();
          if (result.posted) {
            toast.success(
              `${plural(result.posted, "settlement")} in your books`,
              result.failed
                ? {
                    description: `${plural(result.failed, "settlement")} couldn't post: ${result.message}`,
                  }
                : {},
            );
          } else if (result.message) {
            toast.error(result.message);
          }
        })
      }
      disabled={pending}
    >
      {pending ? <Spinner /> : <BookCheck />}
      {pending ? "Posting…" : `Post ${count} ready`}
    </Button>
  );
}
