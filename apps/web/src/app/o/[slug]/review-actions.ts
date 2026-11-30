"use server";

import { REVIEW_SNOOZE_COOKIE, reviewSnoozeUntil } from "@bookalyze/core";
import { getDb, saveProductReview } from "@bookalyze/db";
import { cookies } from "next/headers";
import { z } from "zod";
import { getOrgContext } from "@/server/org";

export type ReviewResult = { ok: true } | { ok: false; message: string };

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => s || null);

const review = z.object({
  rating: z.number().int().min(1).max(5),
  comment: optional(1500),
  displayName: z.string().trim().min(1).max(80),
  displayDetail: optional(120),
  mayPublish: z.boolean(),
});

/** Saves the person's review of Bookalyze (one each; writing again replaces it). */
export async function saveReviewAction(slug: string, input: unknown): Promise<ReviewResult> {
  const ctx = await getOrgContext(slug);
  const userId = ctx.session.user.id as string | null;
  if (!userId) return { ok: false, message: "Sign in to leave a review." };
  const parsed = review.safeParse(input);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    if (field === "rating") return { ok: false, message: "Choose from one to five stars." };
    if (field === "displayName") return { ok: false, message: "Add the name to show with it." };
    return { ok: false, message: "That review is too long." };
  }
  await saveProductReview(getDb(), userId, { organizationId: ctx.org.id, ...parsed.data });
  return { ok: true };
}

/** "Not now": the home page stops asking in this browser for a while. */
export async function snoozeReviewAction(): Promise<ReviewResult> {
  const until = reviewSnoozeUntil(new Date());
  (await cookies()).set(REVIEW_SNOOZE_COOKIE, until.toISOString(), {
    expires: until,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
  return { ok: true };
}
