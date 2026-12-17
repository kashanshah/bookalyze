import { describe, expect, it } from "vitest";
import {
  digestDue,
  newlyFlagged,
  verdictSnapshot,
  weekChange,
  weekStartOf,
} from "../analytics/digest";

describe("weekStartOf", () => {
  it("is the Monday of the week", () => {
    expect(weekStartOf("2026-12-14")).toBe("2026-12-14"); // Monday
    expect(weekStartOf("2026-12-17")).toBe("2026-12-14"); // Thursday
    expect(weekStartOf("2026-12-20")).toBe("2026-12-14"); // Sunday
    expect(weekStartOf("2027-01-01")).toBe("2026-12-28"); // across the year
  });
});

describe("digestDue", () => {
  it("goes out from 8 on Monday morning, once a week", () => {
    expect(digestDue({ today: "2026-12-14", hour: 6, lastWeekOf: "2026-12-07" })).toBe(false);
    expect(digestDue({ today: "2026-12-14", hour: 8, lastWeekOf: "2026-12-07" })).toBe(true);
    expect(digestDue({ today: "2026-12-14", hour: 12, lastWeekOf: "2026-12-14" })).toBe(false);
  });
  it("catches up later in the week, and the first time", () => {
    expect(digestDue({ today: "2026-12-17", hour: 2, lastWeekOf: "2026-12-07" })).toBe(true);
    expect(digestDue({ today: "2026-12-17", hour: 2, lastWeekOf: null })).toBe(true);
    expect(digestDue({ today: "2026-12-20", hour: 23, lastWeekOf: "2026-12-14" })).toBe(false);
  });
});

describe("newlyFlagged", () => {
  const rows = [
    { key: "a", verdict: "discontinue" as const },
    { key: "b", verdict: "watch" as const },
    { key: "c", verdict: "watch" as const },
    { key: "d", verdict: "continue" as const },
    { key: "e", verdict: "discontinue" as const },
  ];
  it("lists every flagged row the first time", () => {
    const first = newlyFlagged(null, rows);
    expect(first.discontinue.map((r) => r.key)).toEqual(["a", "e"]);
    expect(first.watch.map((r) => r.key)).toEqual(["b", "c"]);
  });
  it("leaves out rows already sent with the same suggestion", () => {
    const next = newlyFlagged({ a: "discontinue", b: "continue", c: "watch", e: "watch" }, rows);
    expect(next.discontinue.map((r) => r.key)).toEqual(["e"]);
    expect(next.watch.map((r) => r.key)).toEqual(["b"]);
  });
  it("snapshots every row's suggestion", () => {
    expect(verdictSnapshot(rows.slice(0, 2))).toEqual({ a: "discontinue", b: "watch" });
  });
});

describe("weekChange", () => {
  it("is the change as a share of the week before", () => {
    expect(weekChange("125.00", "100.00")).toBeCloseTo(0.25);
    expect(weekChange("50.00", "100.00")).toBeCloseTo(-0.5);
    // From a loss to a smaller loss is up.
    expect(weekChange("-50.00", "-100.00")).toBeCloseTo(0.5);
    expect(weekChange("10.00", "0")).toBeNull();
    expect(weekChange(null, "10.00")).toBeNull();
  });
});
