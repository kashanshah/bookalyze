"use server";

import { headers } from "next/headers";
import { clientIp, withinLimit } from "@/server/hosted-limits";
import { answerHostedQuote } from "@/server/invoicing-hosted";

/** The customer accepts or declines a quote on its page (no sign-in: the link is the key). */
export async function answerQuoteFromLinkAction(token: string, input: unknown) {
  const h = await headers();
  if (
    typeof token !== "string" ||
    !withinLimit(`answer:${token}`, 5, 10 * 60_000) ||
    !withinLimit(`answer-ip:${clientIp(h)}`, 20, 10 * 60_000)
  ) {
    return { ok: false as const, message: "Too many tries. Wait a few minutes and try again." };
  }
  return answerHostedQuote(token, input);
}
