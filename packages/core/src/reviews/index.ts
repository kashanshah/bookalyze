/**
 * Reviews of Bookalyze itself: when the app asks for one, where G2's form is, and the star
 * summary bookalyze.com shows. Stored in the database's `product_reviews`.
 */

/** Bookalyze on G2, and the form for writing a review there. */
export const G2_PRODUCT_URL = "https://www.g2.com/products/bookalyze/reviews";
export const G2_REVIEW_URL = "https://www.g2.com/products/bookalyze/take_survey";

/** The home page asks once the account is this old, so there's something to judge. */
export const REVIEW_ASK_AFTER_DAYS = 7;
/** "Not now" puts it away for this long. */
export const REVIEW_SNOOZE_DAYS = 30;
/** The cookie that holds "not now" until (an ISO date), per browser. */
export const REVIEW_SNOOZE_COOKIE = "bk_review_snooze";

const DAY = 86_400_000;

/** Whether the home page should ask this person for a review now. */
export function reviewAskDue(input: {
  accountCreatedAt: Date;
  now: Date;
  reviewed: boolean;
  snoozedUntil?: string | null;
}): boolean {
  if (input.reviewed) return false;
  if (input.now.getTime() - input.accountCreatedAt.getTime() < REVIEW_ASK_AFTER_DAYS * DAY) {
    return false;
  }
  const until = input.snoozedUntil ? Date.parse(input.snoozedUntil) : Number.NaN;
  return Number.isNaN(until) || until <= input.now.getTime();
}

/** When "not now" ends, from `now`. */
export function reviewSnoozeUntil(now: Date): Date {
  return new Date(now.getTime() + REVIEW_SNOOZE_DAYS * DAY);
}

/** Good enough to ask them to say it on G2 as well. */
export function wouldRecommend(rating: number): boolean {
  return rating >= 4;
}

/** How many reviews and their average, to one decimal ("4.7"); null with none. */
export function ratingSummary(
  reviews: readonly { rating: number }[],
): { count: number; average: string } | null {
  const ratings = reviews.map((r) => r.rating).filter((r) => r >= 1 && r <= 5);
  if (!ratings.length) return null;
  const average = ratings.reduce((sum, r) => sum + r, 0) / ratings.length;
  return { count: ratings.length, average: average.toFixed(1) };
}
