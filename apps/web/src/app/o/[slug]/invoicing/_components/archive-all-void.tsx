"use client";

import { Archive } from "lucide-react";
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
import { archiveAllVoidAction } from "../actions";
import type { ListScope } from "./document-list-scopes";

/** "Archive all" on a list's Void tab: every void document of that list leaves the lists. */
export function ArchiveAllVoidButton({
  slug,
  scope,
  count,
}: {
  slug: string;
  scope: ListScope;
  count: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const noun = count === 1 ? "document" : "documents";

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Archive />
        Archive all {count}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Archive {count} void {noun}?
            </DialogTitle>
            <DialogDescription>
              They leave your lists and move to the Archived tab. Their numbers, history and
              everything in your books stay as they are, and you can bring any of them back.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const result = await archiveAllVoidAction(slug, scope);
                  if (!result.ok) {
                    toast.error(result.message);
                    return;
                  }
                  setOpen(false);
                  toast.success(
                    result.count === 1
                      ? "1 document archived"
                      : `${result.count} documents archived`,
                  );
                  router.refresh();
                })
              }
            >
              {pending ? "Archiving…" : "Archive them"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
