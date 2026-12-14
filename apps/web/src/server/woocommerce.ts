import "server-only";
import { WOO_API_PATH, type WooCredentials, wooErrorDetail } from "@bookalyze/core";
import { logWarn } from "./log";
import { OutboundError, publicFetch } from "./outbound";

/**
 * A WordPress site's WooCommerce REST API, read with the owner's read-only key (HTTP Basic over
 * https). Errors come back in words the owner can act on in their WordPress admin.
 */

export class WooError extends Error {
  constructor(
    message: string,
    readonly code:
      | "unauthorized"
      | "forbidden"
      | "not_found"
      | "moved"
      | "blocked"
      | "throttled"
      | "unavailable"
      | "unexpected",
    options?: { cause?: unknown; movedTo?: string },
  ) {
    super(message, options);
    this.name = "WooError";
    this.movedTo = options?.movedTo ?? null;
  }
  /** For "moved": where the site sent us, when it's the same site with or without www. */
  readonly movedTo: string | null;
}

const USER_AGENT = "Bookalyze/1.0 (+https://bookalyze.com)";

/** The same site, with or without www? (A redirect anywhere else is never followed.) */
function sameSite(a: string, b: string) {
  const bare = (h: string) => h.toLowerCase().replace(/^www\./, "");
  return bare(a) === bare(b);
}

/** One GET of JSON from the store at `base` (https://host[/folder]). */
export async function wooGet(
  base: string,
  creds: WooCredentials,
  path: string,
): Promise<{ json: unknown; totalPages: number | null }> {
  const url = `${base}${WOO_API_PATH}${path}`;
  const host = new URL(base).hostname;
  let response: Response;
  try {
    response = await publicFetch(url, {
      headers: {
        Authorization: `Basic ${Buffer.from(`${creds.consumerKey}:${creds.consumerSecret}`).toString("base64")}`,
        Accept: "application/json",
        "User-Agent": USER_AGENT,
      },
    });
  } catch (error) {
    if (error instanceof OutboundError) {
      throw new WooError(error.message, error.code === "blocked" ? "blocked" : "unavailable", {
        cause: error,
      });
    }
    throw error;
  }
  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get("location") ?? "";
    let movedTo: string | null = null;
    try {
      const to = new URL(location, url);
      if (to.protocol === "https:" && sameSite(to.hostname, host)) {
        const at = to.pathname.indexOf(WOO_API_PATH);
        movedTo = `https://${to.hostname}${at >= 0 ? to.pathname.slice(0, at) : ""}`;
      }
    } catch {
      movedTo = null;
    }
    throw new WooError(
      movedTo
        ? `The site answers at ${movedTo}. Connect with that address.`
        : `${host} sent us to another address instead of answering. Check the store's address.`,
      "moved",
      movedTo ? { movedTo } : undefined,
    );
  }
  const type = response.headers.get("content-type") ?? "";
  const body = type.includes("json") ? await response.json().catch(() => null) : null;
  if (response.ok && body !== null) {
    const pages = Number(response.headers.get("x-wp-totalpages"));
    return { json: body, totalPages: Number.isFinite(pages) && pages > 0 ? pages : null };
  }
  const detail = wooErrorDetail(body);
  logWarn("woocommerce.error", { host, status: response.status, code: detail?.code ?? null });
  if (body === null && (response.ok || response.status === 403 || response.status === 503)) {
    throw new WooError(
      `${host} answered with a web page instead of WooCommerce's data. A security plugin or firewall may be blocking outside requests to /wp-json: allow them, then try again.`,
      "blocked",
    );
  }
  if (response.status === 401 || detail?.code.includes("authentication")) {
    throw new WooError(
      "WooCommerce didn't accept this key. Check that the consumer key and secret were copied in full, and that the key hasn't been revoked (WooCommerce → Settings → Advanced → REST API).",
      "unauthorized",
    );
  }
  if (response.status === 403 || detail?.code === "woocommerce_rest_cannot_view") {
    throw new WooError(
      "This key isn't allowed to read orders. In WooCommerce → Settings → Advanced → REST API, make a key with Read permission for an administrator or shop manager.",
      "forbidden",
    );
  }
  if (response.status === 404) {
    throw new WooError(
      `WooCommerce isn't answering at ${base}. Check that the WooCommerce plugin is active, and that WordPress → Settings → Permalinks isn't set to Plain.`,
      "not_found",
    );
  }
  if (response.status === 429) {
    throw new WooError(
      `${host} is limiting requests right now. Try again in a minute.`,
      "throttled",
    );
  }
  if (response.status >= 500) {
    throw new WooError(
      `${host} is having trouble (${response.status}). Try again soon.`,
      "unavailable",
    );
  }
  throw new WooError(
    `WooCommerce answered with an error (${response.status})${detail?.message ? `: ${detail.message}` : ""}.`,
    "unexpected",
  );
}

/**
 * Checks a key against a store: one order asked for, which is exactly what the key is for.
 * A site that only answers with (or without) www is tried there once. Returns the address
 * that worked.
 */
export async function checkWooKey(base: string, creds: WooCredentials): Promise<string> {
  try {
    await wooGet(base, creds, "/orders?per_page=1");
    return base;
  } catch (error) {
    if (!(error instanceof WooError) || error.code !== "moved" || !error.movedTo) throw error;
    await wooGet(error.movedTo, creds, "/orders?per_page=1");
    return error.movedTo;
  }
}
