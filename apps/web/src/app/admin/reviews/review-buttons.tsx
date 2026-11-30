"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { setReviewStatusAction } from "./actions";

type Status = "new" | "published" | "hidden";

/** Publish / Hide / Back to new, for one review. */
export function ReviewButtons({
  userId,
  status,
  mayPublish,
}: {
  userId: string;
  status: Status;
  mayPublish: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const set = (next: Status, done: string) =>
    startTransition(async () => {
      const result = await setReviewStatusAction({ userId, status: next });
      if (result.ok) toast.success(done);
      else toast.error(result.message);
    });

  return (
    <div className="flex flex-wrap items-center gap-2">
      {pending ? <Spinner className="size-4" /> : null}
      {status !== "published" && mayPublish ? (
        <Button
          size="sm"
          disabled={pending}
          onClick={() => set("published", "Published on bookalyze.com")}
        >
          Publish
        </Button>
      ) : null}
      {status !== "hidden" ? (
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => set("hidden", "Hidden")}
        >
          Hide
        </Button>
      ) : null}
      {status !== "new" ? (
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => set("new", "Back in the queue")}
        >
          Back to new
        </Button>
      ) : null}
    </div>
  );
}
