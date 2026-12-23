"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { syncAllMessage } from "../../banking/accounts/summary";
import { syncAllBanksAction } from "../../banking/actions";

/**
 * "Sync banks" on the Transactions screen: brings in new transactions from every connected bank
 * now, instead of waiting for the daily sync.
 */
export function SyncBanksButton({
  slug,
  banks,
  lastSyncedLabel,
}: {
  slug: string;
  /** How many banks are connected (the button says "bank" or "banks"). */
  banks: number;
  /** "Last synced 3 hours ago", or null when none has synced yet. */
  lastSyncedLabel: string | null;
}) {
  const router = useRouter();
  const [syncing, start] = useTransition();
  const label = banks === 1 ? "Sync bank" : "Sync banks";

  return (
    <Button
      type="button"
      variant="outline"
      disabled={syncing}
      title={lastSyncedLabel ?? "Bring in new transactions from your connected banks"}
      onClick={() =>
        start(async () => {
          const result = await syncAllBanksAction(slug);
          if (!result.ok) {
            toast.error(result.message);
            return;
          }
          const { title, description, tone } = syncAllMessage(result.summary);
          (tone === "error" ? toast.error : toast.success)(title, { description });
          router.refresh();
        })
      }
    >
      {syncing ? <Spinner /> : <RefreshCw />}
      {syncing ? "Syncing…" : label}
    </Button>
  );
}
