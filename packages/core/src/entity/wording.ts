/**
 * How the app talks about the company, by its type. Most are businesses ("Registered legal name",
 * "Registered address"); an individual is a person invoicing in their own name, with no
 * registration, incorporation or registered office.
 */

/** Whether the "company" is a person working in their own name, not a registered business. */
export function isIndividual(entityType: string | null | undefined): boolean {
  return entityType === "individual";
}

export type EntityWording = {
  /** False for an individual: no incorporation date or jurisdiction to ask for or show. */
  incorporated: boolean;
  /** Short label for the legal name, e.g. on the Profile page. */
  legalName: string;
  /** The legal name's field label in forms. */
  legalNameField: string;
  legalNameHint: string;
  legalNameMissing: string;
  /** The trade name's field label (forms add "(optional)" themselves where needed). */
  tradeName: string;
  tradeNameHint: string;
  /** The address printed on documents. */
  address: string;
  /** Said when that address isn't set, e.g. "Your company address isn't set". */
  addressMissing: string;
  /** What the account is, in a sentence: "this company" or "your account". */
  self: string;
};

export function entityWording(entityType: string | null | undefined): EntityWording {
  if (isIndividual(entityType)) {
    return {
      incorporated: false,
      legalName: "Full name",
      legalNameField: "Your full name",
      legalNameHint: "As it should appear on your invoices.",
      legalNameMissing: "Enter your full name.",
      tradeName: "Business name",
      tradeNameHint: "If you work under a name other than your own.",
      address: "Address",
      addressMissing: "Your address isn't set",
      self: "your account",
    };
  }
  return {
    incorporated: true,
    legalName: "Legal name",
    legalNameField: "Registered legal name",
    legalNameHint: "Exactly as on your registration documents.",
    legalNameMissing: "Enter the registered legal name.",
    tradeName: "Trade name",
    tradeNameHint: "If you sell under a different name.",
    address: "Registered address",
    addressMissing: "Your company address isn't set",
    self: "this company",
  };
}
