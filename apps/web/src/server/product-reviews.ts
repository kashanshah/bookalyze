import "server-only";
import { REVIEW_SNOOZE_COOKIE, reviewAskDue } from "@bookalyze/core";
import { getDb, myProductReview } from "@bookalyze/db";
import { cookies } from "next/headers";

/**
 * Reviews of Bookalyze itself (db product-reviews.ts): whether to ask this person now. Their own
 * review is read through withUser(); nothing here touches a company's books.
 */
export async function shouldAskForReview(user: { id: string; createdAt: Date }): Promise<boolean> {
  const now = new Date();
  const snoozedUntil = (await cookies()).get(REVIEW_SNOOZE_COOKIE)?.value ?? null;
  // The cheap checks first: no database read for new accounts or a snoozed browser.
  if (
    !reviewAskDue({
      accountCreatedAt: new Date(user.createdAt),
      now,
      reviewed: false,
      snoozedUntil,
    })
  ) {
    return false;
  }
  return (await myProductReview(getDb(), user.id)) === null;
}
