"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { syncFromStripeAction } from "./actions";

/**
 * Back from Stripe's portal (a cancelled plan, a new card, another plan): reads the subscription
 * from Stripe straight away, so the page shows the change even when the webhook is slow or
 * didn't arrive. Then drops `?portal=done` from the address, so a reload doesn't sync again.
 */
export function SyncAfterPortal({ slug }: { slug: string }) {
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    let cancelled = false;
    void syncFromStripeAction(slug)
      .catch(() => undefined)
      .then(() => {
        if (cancelled) return;
        router.replace(pathname, { scroll: false });
        router.refresh();
      });
    return () => {
      cancelled = true;
    };
  }, [pathname, router, slug]);
  return null;
}
