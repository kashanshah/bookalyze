import { describe, expect, it } from "vitest";
import { canSettleBankFees, guessBankFeeAccount } from "../invoicing";

describe("bank fees", () => {
  it("suggests the account named for bank charges, or none", () => {
    const pick = (names: string[]) =>
      guessBankFeeAccount(names.map((name, i) => ({ id: String(i), name })))?.name ?? null;
    expect(pick(["Advertising", "Bank service charges", "Rent"])).toBe("Bank service charges");
    expect(pick(["Bank fees"])).toBe("Bank fees");
    expect(pick(["Wire transfer fees"])).toBe("Wire transfer fees");
    expect(pick(["Advertising", "Bankruptcy costs"])).toBeNull();
  });

  it("is offered only once something arrived and some is still owed", () => {
    const base = { open: true, payable: true, received: 10_703_8900n, balance: 6_1100n };
    expect(canSettleBankFees(base)).toBe(true);
    expect(canSettleBankFees({ ...base, received: 0n })).toBe(false);
    expect(canSettleBankFees({ ...base, balance: 0n })).toBe(false);
    expect(canSettleBankFees({ ...base, open: false })).toBe(false);
    expect(canSettleBankFees({ ...base, payable: false })).toBe(false);
  });
});
