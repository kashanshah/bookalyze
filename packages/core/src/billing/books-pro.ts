/**
 * What Books Pro adds over the free books. The free plan keeps the books by hand: transactions,
 * statement upload, reconciliation, reports. Books Pro does them for you. The features live on the
 * `books_pro` module (registry), so a company that stops paying keeps what it made (rules, files,
 * a bank connection) but nothing new runs or arrives.
 */
export const BOOKS_PRO_FEATURES = {
  /** Connecting Wise and its daily sync. */
  bankSync: "books.bank_sync",
  /** Making rules, and rules sorting bank lines as they arrive. */
  rules: "books.rules",
  /** Receipts and files on transactions, uploaded or forwarded by email. */
  files: "books.files",
  /** More than one person in the company. */
  team: "books.team",
} as const;

export type BooksProFeature = (typeof BOOKS_PRO_FEATURES)[keyof typeof BOOKS_PRO_FEATURES];

/** Where every Books Pro prompt sends people: Plan and billing, with Books Pro ticked. */
export const booksProUpgradePath = (slug: string) =>
  `/o/${slug}/settings/billing?upgrade=books_pro`;
