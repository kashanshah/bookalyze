import { describe, expect, it } from "vitest";
import { payoutMarketplace, payoutMarketplaces } from "./marketplace-payouts";

describe("marketplace payouts", () => {
  it("names the marketplace in a deposit's description", () => {
    expect(payoutMarketplace("AMAZON.COM.CA ULC DEPOSIT")).toBe("Amazon");
    expect(payoutMarketplace("AMZN Payments 8841")).toBe("Amazon");
    expect(payoutMarketplace("WALMART CANADA MARKETPLACE")).toBe("Walmart");
    expect(payoutMarketplace("Noon AD Payout 2026-11")).toBe("Noon");
    expect(payoutMarketplace("eBay Commerce Canada")).toBe("eBay");
  });

  it("needs the whole word", () => {
    expect(payoutMarketplace("Afternoon tea supplies")).toBeNull();
    expect(payoutMarketplace("Amazonia Coffee")).toBeNull();
    expect(payoutMarketplace("Client payment INV-1042")).toBeNull();
  });

  it("lists each marketplace once, in a fixed order", () => {
    expect(payoutMarketplaces(["eBay payout", "AMAZON deposit", "Amazon again", "rent"])).toEqual([
      "Amazon",
      "eBay",
    ]);
  });
});
