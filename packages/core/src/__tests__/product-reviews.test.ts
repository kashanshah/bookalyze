import { describe, expect, it } from "vitest";
import { ratingSummary, reviewAskDue, reviewSnoozeUntil, wouldRecommend } from "../reviews";

const now = new Date("2026-12-01T12:00:00Z");
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);

describe("asking for a review", () => {
  it("waits a week after sign-up, and stops once they've reviewed", () => {
    expect(reviewAskDue({ accountCreatedAt: daysAgo(6), now, reviewed: false })).toBe(false);
    expect(reviewAskDue({ accountCreatedAt: daysAgo(7), now, reviewed: false })).toBe(true);
    expect(reviewAskDue({ accountCreatedAt: daysAgo(90), now, reviewed: true })).toBe(false);
  });

  it("stays away for 30 days after 'not now', and ignores a broken date", () => {
    const until = reviewSnoozeUntil(now).toISOString();
    expect(until).toBe("2026-12-31T12:00:00.000Z");
    const old = daysAgo(30);
    expect(reviewAskDue({ accountCreatedAt: old, now, reviewed: false, snoozedUntil: until })).toBe(
      false,
    );
    const later = new Date("2027-01-01T00:00:00Z");
    expect(
      reviewAskDue({ accountCreatedAt: old, now: later, reviewed: false, snoozedUntil: until }),
    ).toBe(true);
    expect(
      reviewAskDue({ accountCreatedAt: old, now, reviewed: false, snoozedUntil: "garbage" }),
    ).toBe(true);
  });

  it("suggests G2 only to people who'd recommend it", () => {
    expect([1, 2, 3, 4, 5].map(wouldRecommend)).toEqual([false, false, false, true, true]);
  });
});

describe("rating summary", () => {
  it("averages to one decimal, and is null with no reviews", () => {
    expect(ratingSummary([])).toBeNull();
    expect(ratingSummary([{ rating: 5 }, { rating: 4 }, { rating: 5 }])).toEqual({
      count: 3,
      average: "4.7",
    });
    expect(ratingSummary([{ rating: 5 }, { rating: 9 }])).toEqual({ count: 1, average: "5.0" });
  });
});
