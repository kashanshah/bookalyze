import "server-only";

/**
 * A small fixed-window limit for the public document pages (per server instance): enough to stop
 * a script hammering one link for PDFs or answers, without a store. Tokens are unguessable, so
 * this is about cost and noise, not secrecy.
 */
const windows = new Map<string, { start: number; count: number }>();

export function withinLimit(
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
): boolean {
  const entry = windows.get(key);
  if (!entry || now - entry.start >= windowMs) {
    if (windows.size > 20_000) windows.clear();
    windows.set(key, { start: now, count: 1 });
    return true;
  }
  entry.count += 1;
  return entry.count <= limit;
}

/** The caller's address as the platform reports it (the first hop of x-forwarded-for). */
export function clientIp(headers: Headers): string {
  return (
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || "unknown"
  );
}
