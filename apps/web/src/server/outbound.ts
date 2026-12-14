import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * Calls to an address a person typed (their own website's API). The address must be a public
 * https site: never this server's own network. Checked before every call, and redirects are
 * not followed, so an answer can't send the call (and its key) somewhere else.
 */

export class OutboundError extends Error {
  constructor(
    message: string,
    readonly code: "blocked" | "unreachable",
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "OutboundError";
  }
}

/** Whether an IP address is on a private, loopback, link-local or otherwise internal range. */
export function isPrivateAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) {
    const [a = 0, b = 0] = address.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (version === 6) {
    const v = address.toLowerCase();
    const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped?.[1]) return isPrivateAddress(mapped[1]);
    return (
      v === "::" ||
      v === "::1" ||
      v.startsWith("fc") ||
      v.startsWith("fd") ||
      /^fe[89ab]/.test(v) ||
      v.startsWith("ff") ||
      v.startsWith("::ffff:")
    );
  }
  return true;
}

/**
 * One call to a person's own site. `url` must be https on the default port; its host must
 * resolve to public addresses only. Times out after `timeoutMs`. Redirects come back as they
 * are (status 3xx), for the caller to explain.
 */
export async function publicFetch(
  url: string,
  init: { headers?: Record<string, string>; timeoutMs?: number } = {},
): Promise<Response> {
  let target: URL;
  try {
    target = new URL(url);
  } catch (cause) {
    throw new OutboundError("That isn't a website address.", "blocked", { cause });
  }
  if (target.protocol !== "https:" || (target.port && target.port !== "443")) {
    throw new OutboundError("The site must answer on https.", "blocked");
  }
  if (target.username || target.password || isIP(target.hostname.replace(/^\[|\]$/g, ""))) {
    throw new OutboundError("That isn't a public website address.", "blocked");
  }
  let addresses: { address: string }[];
  try {
    addresses = await lookup(target.hostname, { all: true });
  } catch (cause) {
    throw new OutboundError(
      `${target.hostname} couldn't be found. Check the address.`,
      "unreachable",
      { cause },
    );
  }
  if (!addresses.length || addresses.some((a) => isPrivateAddress(a.address))) {
    throw new OutboundError("That isn't a public website address.", "blocked");
  }
  try {
    return await fetch(target, {
      method: "GET",
      headers: init.headers,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(init.timeoutMs ?? 20_000),
    });
  } catch (cause) {
    throw new OutboundError(
      `${target.hostname} didn't answer. Check that the site is up, then try again.`,
      "unreachable",
      { cause },
    );
  }
}
