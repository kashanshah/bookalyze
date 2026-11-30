"use server";

import { getDb, setProductReviewStatus } from "@bookalyze/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSupportAgent } from "@/server/support";

export type ReviewDeskResult = { ok: true } | { ok: false; message: string };

const change = z.object({
  userId: z.uuid(),
  status: z.enum(["new", "published", "hidden"]),
});

/**
 * Publishes, hides or re-queues a review of Bookalyze. bookalyze.com picks up published ones
 * within the hour.
 */
export async function setReviewStatusAction(input: unknown): Promise<ReviewDeskResult> {
  const session = await requireSupportAgent("/admin/reviews");
  const parsed = change.safeParse(input);
  if (!parsed.success) return { ok: false, message: "That change isn't possible." };
  try {
    await setProductReviewStatus(getDb(), session.user.id, parsed.data.userId, parsed.data.status);
  } catch {
    return { ok: false, message: "Only reviews the person allowed can be published." };
  }
  revalidatePath("/admin/reviews");
  return { ok: true };
}
