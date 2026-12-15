import "server-only";
import { after } from "next/server";
import { currentApiPrincipal } from "./api/principal";
import { logWarn } from "./log";
import type { OrgContext } from "./org";
import { isSupportAgent } from "./support";

/**
 * Product events sent from the server to PostHog: what people do with Bookalyze (an invoice
 * issued, sent, downloaded, paid). The server sends them, so ad blockers can't drop them and
 * work done through the API or an AI assistant counts too. Without NEXT_PUBLIC_POSTHOG_KEY
 * nothing is sent.
 *
 * Like the browser's analytics (components/growth/product-analytics.tsx), an event names the
 * person by their account ID and the company by its ID only. Properties say what kind of thing
 * happened (document kind, plan, how it was done), never amounts, names, numbers or addresses.
 */

export type ProductEvent =
  | "document_created"
  | "document_issued"
  | "document_sent"
  | "document_pdf_downloaded"
  | "invoice_payment_recorded"
  | "invoice_paid_online"
  | "plan_checkout_started"
  | "plan_started_free"
  | "plan_changed";

type Props = Record<string, string | number | boolean | null>;

const HOST = "https://us.i.posthog.com";

/** Who did it: the signed-in person (or the API key's person), else the company for a job. */
function actorOf(ctx: Pick<OrgContext, "session" | "org">) {
  const userId = ctx.session.user.id as string | null;
  const via = currentApiPrincipal() ? "api" : userId ? "app" : "system";
  return {
    distinctId: userId ?? `company:${ctx.org.id}`,
    via,
    internal: userId ? isSupportAgent(ctx.session.user.email) : false,
  };
}

/** Records an event for a company, after the response is sent. Never throws, never waits. */
export function productEvent(
  ctx: Pick<OrgContext, "session" | "org">,
  event: ProductEvent,
  properties: Props = {},
) {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  if (!key) return;
  const actor = actorOf(ctx);
  const body = JSON.stringify({
    api_key: key,
    event,
    distinct_id: actor.distinctId,
    timestamp: new Date().toISOString(),
    properties: {
      ...properties,
      company: ctx.org.id,
      via: actor.via,
      internal: actor.internal,
      // Bookalyze and 3D Box Studio share one PostHog project: this keeps them apart.
      product: "bookalyze",
      surface: "server",
      // A server event shouldn't create or change a person profile on its own.
      ...(actor.via === "system" ? { $process_person_profile: false } : {}),
    },
  });
  const send = async () => {
    try {
      const response = await fetch(`${HOST}/i/v0/e/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        signal: AbortSignal.timeout(3000),
      });
      if (!response.ok) logWarn("analytics.capture_failed", { event, status: response.status });
    } catch (error) {
      logWarn("analytics.capture_failed", { event }, error);
    }
  };
  try {
    after(send);
  } catch {
    // Outside a request (a script or a test): send it now, without waiting.
    void send();
  }
}
