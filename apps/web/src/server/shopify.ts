import "server-only";
import {
  parseShopifyShop,
  parseShopifyToken,
  SHOPIFY_SHOP_QUERY,
  type ShopifyCredentials,
  type ShopifyShop,
  shopifyGraphqlError,
  shopifyGraphqlUrl,
  shopifyTokenBody,
  shopifyTokenUrl,
} from "@bookalyze/core";
import { logWarn } from "./log";

/**
 * A Shopify store's Admin GraphQL API, with the owner's own app. A Dev Dashboard app's client
 * ID and secret are exchanged for a token that lasts a day (kept in memory, renewed early); an
 * older custom app's token is used as it is. Calls only ever go to `<store>.myshopify.com`.
 */

export class ShopifyError extends Error {
  constructor(
    message: string,
    readonly code:
      | "unauthorized"
      | "forbidden"
      | "not_found"
      | "throttled"
      | "too_costly"
      | "unavailable"
      | "unexpected",
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "ShopifyError";
  }
}

const USER_AGENT = "Bookalyze/1.0 (+https://bookalyze.com)";
const tokens = new Map<string, { token: string; expires: number }>();
/** The cache key: never the secret itself. */
const cacheKey = (creds: { shop: string; clientId: string }) => `${creds.shop}|${creds.clientId}`;

async function send(url: string, init: RequestInit, shop: string): Promise<Response> {
  if (!/^https:\/\/[a-z0-9][a-z0-9-]*\.myshopify\.com\//.test(url)) {
    throw new ShopifyError("That isn't a Shopify store address.", "unexpected");
  }
  try {
    return await fetch(url, {
      ...init,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
  } catch (cause) {
    throw new ShopifyError(`Shopify didn't answer for ${shop}. Try again soon.`, "unavailable", {
      cause,
    });
  }
}

async function accessToken(creds: ShopifyCredentials): Promise<string> {
  if (creds.kind === "token") return creds.accessToken;
  const key = cacheKey(creds);
  const cached = tokens.get(key);
  if (cached && cached.expires > Date.now()) return cached.token;
  const response = await send(
    shopifyTokenUrl(creds.shop),
    {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
        "User-Agent": USER_AGENT,
      },
      body: shopifyTokenBody(creds),
    },
    creds.shop,
  );
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const why =
      body && typeof body === "object"
        ? String(
            (body as Record<string, unknown>).error_description ??
              (body as Record<string, unknown>).error ??
              "",
          )
        : "";
    logWarn("shopify.token_refused", { shop: creds.shop, status: response.status });
    if (response.status === 404 || (response.status >= 300 && response.status < 400)) {
      throw new ShopifyError(
        `There's no Shopify store at ${creds.shop}. Check the address in Shopify admin → Settings → Domains.`,
        "not_found",
      );
    }
    if (response.status === 429) {
      throw new ShopifyError(
        "Shopify is limiting requests right now. Try again in a minute.",
        "throttled",
      );
    }
    if (response.status >= 500) {
      throw new ShopifyError("Shopify is having trouble. Try again soon.", "unavailable");
    }
    throw new ShopifyError(
      /not_installed/i.test(why)
        ? "The app isn't installed on this store yet. In Shopify's Dev Dashboard, open the app, release a version and install it on the store, then try again."
        : `Shopify didn't accept this Client ID and secret${why ? ` (${why})` : ""}. Check that both were copied in full, and that the app belongs to the same Shopify organization as the store and is installed on it.`,
      "unauthorized",
    );
  }
  let parsed: ReturnType<typeof parseShopifyToken>;
  try {
    parsed = parseShopifyToken(body);
  } catch (cause) {
    throw new ShopifyError("Shopify answered but sent no access token. Try again.", "unexpected", {
      cause,
    });
  }
  // Renew five minutes early, so a call never goes out with a token about to run out.
  tokens.set(key, {
    token: parsed.accessToken,
    expires: Date.now() + Math.max(60, parsed.expiresIn - 300) * 1000,
  });
  return parsed.accessToken;
}

/** One GraphQL call; its `data`. A token Shopify no longer takes is renewed once. */
export async function shopifyGraphql(
  creds: ShopifyCredentials,
  query: string,
  variables: Record<string, unknown> = {},
): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    const token = await accessToken(creds);
    const response = await send(
      shopifyGraphqlUrl(creds.shop),
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "User-Agent": USER_AGENT,
          "X-Shopify-Access-Token": token,
        },
        body: JSON.stringify({ query, variables }),
      },
      creds.shop,
    );
    const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    const problem = shopifyGraphqlError(body);
    if (response.ok && body && !problem && body.data) return body.data;
    if (response.status === 401 && attempt === 0 && creds.kind === "client") {
      tokens.delete(cacheKey(creds));
      continue;
    }
    logWarn("shopify.error", {
      shop: creds.shop,
      status: response.status,
      code: problem?.code ?? null,
      // Shopify's own words say which permission is missing; they hold no store data.
      reason: problem?.message.slice(0, 300) ?? null,
    });
    if (response.status === 401) {
      throw new ShopifyError(
        creds.kind === "token"
          ? "Shopify stopped accepting this access token. The app may have been uninstalled: connect the store again."
          : "Shopify stopped accepting this app. Check that it's still installed on the store, then connect again.",
        "unauthorized",
      );
    }
    if (response.status === 429 || problem?.code === "THROTTLED") {
      throw new ShopifyError(
        "Shopify is limiting requests right now. Try again in a minute.",
        "throttled",
      );
    }
    if (problem?.code === "MAX_COST_EXCEEDED") {
      throw new ShopifyError("Shopify says this request asks for too much at once.", "too_costly");
    }
    if (response.status === 403 || problem?.code === "ACCESS_DENIED") {
      // Shopify refuses for more than one reason (a missing scope, order data the app hasn't been
      // cleared to see), so its own words are shown: a fixed guess sends people the wrong way.
      const reason = problem?.message.replace(/\s+/g, " ").trim().slice(0, 300);
      // Orders count as customer data at Shopify: beside the read_orders scope, the app needs
      // "Protected customer data" access, which is chosen on its Access requests page.
      const fix = /not approved to (access|use)/i.test(reason ?? "")
        ? " In Shopify's Dev Dashboard, open the app → Settings → Access requests, find Protected customer data, choose Customer data and save, then try again."
        : "";
      throw new ShopifyError(
        reason
          ? `Shopify wouldn't let the app read this. Shopify says: “${reason}”${fix}`
          : "The app isn't allowed to read orders. In Shopify's Dev Dashboard, check that the app has the read_orders scope, that the version is released and that it's installed on the store, then try again.",
        "forbidden",
      );
    }
    if (response.status === 404 || (response.status >= 300 && response.status < 400)) {
      throw new ShopifyError(
        `There's no Shopify store at ${creds.shop}. Check the address in Shopify admin → Settings → Domains.`,
        "not_found",
      );
    }
    if (response.status === 402 || response.status === 423) {
      throw new ShopifyError(
        "Shopify has this store paused or locked. Open the Shopify admin to see why.",
        "forbidden",
      );
    }
    if (response.status >= 500) {
      throw new ShopifyError("Shopify is having trouble. Try again soon.", "unavailable");
    }
    throw new ShopifyError(
      `Shopify answered with an error (${response.status})${problem?.message ? `: ${problem.message}` : ""}.`,
      "unexpected",
    );
  }
}

/**
 * Checks the credentials against the store with a fresh token (so a replaced or uninstalled app
 * shows up at once): the store's name and currency, and what the app may read.
 */
export async function checkShopify(creds: ShopifyCredentials): Promise<ShopifyShop> {
  if (creds.kind === "client") tokens.delete(cacheKey(creds));
  const data = await shopifyGraphql(creds, SHOPIFY_SHOP_QUERY);
  try {
    return parseShopifyShop(data);
  } catch (cause) {
    throw new ShopifyError(
      "Shopify's answer about the store didn't make sense. Try again.",
      "unexpected",
      {
        cause,
      },
    );
  }
}
