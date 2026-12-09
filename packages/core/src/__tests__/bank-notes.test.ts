import { describe, expect, it } from "vitest";
import { type BankTransaction, bankNotes } from "../banking";

const line = (over: Partial<BankTransaction>): BankTransaction => ({
  externalId: "wise:123:TRANSFER-987",
  date: "2026-11-24",
  currency: "USD",
  amount: "203.8900",
  fee: "0.0000",
  description: "Received money from Northwind Ltd with reference INV-0042",
  counterparty: "Northwind Ltd",
  reference: "INV-0042",
  kind: "deposit",
  ...over,
});

describe("bankNotes", () => {
  it("keeps what Wise said: description, sender, reference and its transaction number", () => {
    expect(bankNotes(line({}))).toBe(
      [
        "Wise: Received money from Northwind Ltd with reference INV-0042",
        "From: Northwind Ltd",
        "Reference: INV-0042",
        "Wise transaction: TRANSFER-987",
      ].join("\n"),
    );
  });

  it("says who money went to, and the fee at the currency's decimals", () => {
    const notes = bankNotes(
      line({
        externalId: "wise:123:CARD-55",
        amount: "-12.8000",
        fee: "0.3000",
        currency: "CAD",
        description: "Card transaction issued by Staples",
        counterparty: "Staples",
        reference: null,
      }),
    );
    expect(notes).toContain("To: Staples");
    expect(notes).toContain("Wise fee: 0.30 CAD");
  });

  it("finds the Wise number on either side of a split line", () => {
    expect(bankNotes(line({ externalId: "wise:123:TRANSFER-987:credit" }))).toContain(
      "Wise transaction: TRANSFER-987",
    );
  });

  it("adds nothing when the bank gave only the description", () => {
    expect(
      bankNotes(
        line({
          externalId: "csv:a:1",
          description: "SERVICE CHARGE",
          counterparty: null,
          reference: null,
        }),
      ),
    ).toBeNull();
    // A name that is the whole description isn't repeated.
    expect(
      bankNotes(
        line({
          externalId: "csv:a:2",
          description: "Staples",
          counterparty: "staples",
          reference: null,
        }),
      ),
    ).toBeNull();
  });

  it("keeps a description too long for the memo", () => {
    const long = "x".repeat(250);
    expect(
      bankNotes(
        line({ externalId: "csv:a:3", description: long, counterparty: null, reference: null }),
      ),
    ).toBe(`Bank: ${long}`);
  });
});
