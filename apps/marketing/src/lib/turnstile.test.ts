import { describe, expect, it, vi } from "vitest";
import { verifyTurnstile } from "./turnstile";

const KEYS = { siteKey: "site", secret: "secret" };

function answering(body: unknown, status = 200) {
  return vi.fn(
    async () => new Response(JSON.stringify(body), { status }),
  ) as unknown as typeof fetch;
}

describe("verifyTurnstile", () => {
  it("checks nothing when the keys aren't set", async () => {
    const fetcher = answering({ success: false });
    expect(
      await verifyTurnstile("", undefined, { siteKey: "", secret: "", fetch: fetcher }),
    ).toEqual({ ok: true, checked: false });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("refuses a missing token without asking Cloudflare", async () => {
    const fetcher = answering({ success: true });
    const result = await verifyTurnstile("", "1.2.3.4", { ...KEYS, fetch: fetcher });
    expect(result).toEqual({ ok: false, codes: ["missing-input-response"] });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("passes a token Cloudflare accepts, sending the secret, token and address", async () => {
    const fetcher = answering({ success: true });
    expect(await verifyTurnstile("tok", "1.2.3.4", { ...KEYS, fetch: fetcher })).toEqual({
      ok: true,
      checked: true,
    });
    const [, init] = (fetcher as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [
      string,
      { body: URLSearchParams },
    ];
    expect(Object.fromEntries(init.body)).toEqual({
      secret: "secret",
      response: "tok",
      remoteip: "1.2.3.4",
    });
  });

  it("refuses a token Cloudflare rejects", async () => {
    const fetcher = answering({ success: false, "error-codes": ["timeout-or-duplicate"] });
    expect(await verifyTurnstile("tok", undefined, { ...KEYS, fetch: fetcher })).toEqual({
      ok: false,
      codes: ["timeout-or-duplicate"],
    });
  });

  it("lets the visitor in when Cloudflare is down", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const down = vi.fn(async () => {
      throw new Error("network");
    }) as unknown as typeof fetch;
    expect(await verifyTurnstile("tok", undefined, { ...KEYS, fetch: down })).toEqual({
      ok: true,
      checked: false,
    });
    expect(await verifyTurnstile("tok", undefined, { ...KEYS, fetch: answering({}, 500) })).toEqual(
      { ok: true, checked: false },
    );
    log.mockRestore();
  });
});
