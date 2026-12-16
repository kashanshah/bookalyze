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

const FEATURE_VALUES: readonly string[] = Object.values(BOOKS_PRO_FEATURES);

/**
 * Where every Books Pro prompt sends people: Plan and billing, with Books Pro ticked. `from` names
 * the prompt's feature, so the upgrade can be traced back to the prompt that led to it.
 */
export const booksProUpgradePath = (slug: string, from?: BooksProFeature) =>
  `/o/${slug}/settings/billing?upgrade=books_pro${from ? `&from=${from}` : ""}`;

/** The Books Pro prompt an upgrade came from (`?from=`), or null for anything else. */
export function upgradeSource(value: unknown): BooksProFeature | null {
  return typeof value === "string" && FEATURE_VALUES.includes(value)
    ? (value as BooksProFeature)
    : null;
}
