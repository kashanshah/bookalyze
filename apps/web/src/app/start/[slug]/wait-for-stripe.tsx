"use client";

import { track } from "@vercel/analytics";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { syncFromStripeAction } from "@/app/o/[slug]/settings/billing/actions";
import { Spinner } from "@/components/ui/spinner";

/** How long to keep checking before saying something's wrong. */
const GIVE_UP_AFTER_MS = 60_000;

/**
 * Back from Checkout: asks Stripe directly every few seconds (so a slow or missing webhook
 * can't leave people waiting) and reloads once the plan is recorded, which opens the company.
 */
export function WaitForStripe({ slug }: { slug: string }) {
  const router = useRouter();
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    track("Checkout finished");
    const started = Date.now();
    let busy = false;
    const check = async () => {
      if (busy) return;
      busy = true;
      try {
        await syncFromStripeAction(slug);
      } finally {
        busy = false;
        router.refresh();
      }
      if (Date.now() - started > GIVE_UP_AFTER_MS) setStuck(true);
    };
    void check();
    const timer = setInterval(check, 3000);
    return () => clearInterval(timer);
  }, [router, slug]);
  if (stuck) {
    return (
      <p className="fade-in-0 animate-in rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
        This is taking longer than it should. Reload the page in a minute; if your company still
        doesn't open, contact support and we'll sort it out. Nothing is charged twice.
      </p>
    );
  }
  return (
    <p className="fade-in-0 flex animate-in items-center gap-2.5 rounded-xl border border-success/40 bg-success/10 px-4 py-3 text-sm">
      <Spinner />
      Thanks. Stripe is confirming your plan; your company opens in a few seconds.
    </p>
  );
}
