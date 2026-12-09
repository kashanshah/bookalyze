import { describe, expect, it } from "vitest";
import { FREE_MEMBER_LIMIT, memberLimit } from "../billing";

describe("memberLimit", () => {
  it("keeps free invoicing, and no plan at all, to one person", () => {
    expect(FREE_MEMBER_LIMIT).toBe(1);
    expect(memberLimit({ modules: ["invoicing"] })).toBe(1);
    expect(memberLimit({ modules: [] })).toBe(1);
  });

  it("has no limit on any paid plan, early access or the trial", () => {
    expect(memberLimit({ modules: ["invoicing", "invoicing_pro"] })).toBeNull();
    expect(memberLimit({ modules: ["accounting", "banking", "entity", "invoicing"] })).toBeNull();
    expect(memberLimit({ modules: ["reviews", "invoicing"] })).toBeNull();
  });
});
