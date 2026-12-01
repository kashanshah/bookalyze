import { describe, expect, it } from "vitest";
import { entityWording, isIndividual } from "../entity";

describe("entity wording", () => {
  it("talks to an individual as a person, with no incorporation", () => {
    expect(isIndividual("individual")).toBe(true);
    const words = entityWording("individual");
    expect(words.incorporated).toBe(false);
    expect(words.legalNameField).toBe("Your full name");
    expect(words.address).toBe("Address");
  });

  it("keeps business wording for every other type", () => {
    for (const type of ["corporation", "sole_proprietorship", "llc", "other", null]) {
      expect(isIndividual(type)).toBe(false);
      const words = entityWording(type);
      expect(words.incorporated).toBe(true);
      expect(words.legalNameField).toBe("Registered legal name");
      expect(words.address).toBe("Registered address");
    }
  });
});
