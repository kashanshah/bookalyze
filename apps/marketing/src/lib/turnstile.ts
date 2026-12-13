/**
 * Cloudflare Turnstile: the "are you a person?" check on the contact form. The widget
 * (`components/turnstile.tsx`) puts a one-time token in the form; the server action checks it
 * here before anything is sent.
 * Env: NEXT_PUBLIC_TURNSTILE_SITE_KEY (public, in the page) and TURNSTILE_SECRET_KEY (server
 * only). Without both, the check is off and the form relies on its other spam guards.
 */

/** The form field Turnstile's script adds to the form with the visitor's token. */
export const TURNSTILE_FIELD = "cf-turnstile-response";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export type TurnstileResult =
  /** No keys set: nothing was checked. */
  { ok: true; checked: false } | { ok: true; checked: true } | { ok: false; codes: string[] };

/**
 * Checks a visitor's token with Cloudflare. A missing, used, expired or made-up token fails.
 * When Cloudflare itself can't be reached, the visitor is let through (and it's logged): a real
 * message matters more than the odd bot, and the form's other guards still apply.
 */
export async function verifyTurnstile(
  token: string,
  ip: string | undefined,
  options: {
    siteKey?: string | undefined;
    secret?: string | undefined;
    fetch?: typeof fetch;
  } = {},
): Promise<TurnstileResult> {
  const siteKey = options.siteKey ?? process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const secret = options.secret ?? process.env.TURNSTILE_SECRET_KEY;
  if (!siteKey || !secret) return { ok: true, checked: false };
  // Cloudflare's limit for a token is 2,048 characters; anything else wasn't made by the widget.
  if (!token || token.length > 2048) return { ok: false, codes: ["missing-input-response"] };

  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set("remoteip", ip);
  try {
    const response = await (options.fetch ?? fetch)(VERIFY_URL, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) {
      console.error(`[turnstile] Cloudflare answered ${response.status}; letting the visitor in.`);
      return { ok: true, checked: false };
    }
    const result = (await response.json()) as { success?: boolean; "error-codes"?: string[] };
    if (result.success) return { ok: true, checked: true };
    return { ok: false, codes: result["error-codes"] ?? [] };
  } catch (error) {
    console.error("[turnstile] Cloudflare couldn't be reached; letting the visitor in.", error);
    return { ok: true, checked: false };
  }
}
