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

/**
 * The moments a free company is offered more, as the plan has them (docs/FREE-BOOKS.md §5): one
 * line where the need shows, never a pop-up on arrival.
 */
export const UPGRADE_MOMENTS = {
  /** A second statement upload on one account: Books Pro brings Wise in every day. */
  statementAgain: "books.statement_again",
  /** The third time a payee goes to the same category by hand: make it a rule. */
  repeatPayee: "books.repeat_payee",
  /** A deposit from Amazon, Walmart, Noon or eBay: Marketplaces splits the payout. */
  marketplacePayout: "marketplaces.payout",
} as const;

/** Every prompt an upgrade can come from: a Books Pro feature or one of the moments. */
export type UpgradePrompt =
  | BooksProFeature
  | (typeof UPGRADE_MOMENTS)[keyof typeof UPGRADE_MOMENTS];

const PROMPTS: readonly string[] = [
  ...Object.values(BOOKS_PRO_FEATURES),
  ...Object.values(UPGRADE_MOMENTS),
];

const from = (prompt?: UpgradePrompt) => (prompt ? `&from=${prompt}` : "");

/**
 * Where every Books Pro prompt sends people: Plan and billing, with Books Pro ticked. `from` names
 * the prompt, so the upgrade can be traced back to the prompt that led to it.
 */
export const booksProUpgradePath = (slug: string, prompt?: UpgradePrompt) =>
  `/o/${slug}/settings/billing?upgrade=books_pro${from(prompt)}`;

/** The same for Marketplaces (it brings Books Pro with it). */
export const marketplacesUpgradePath = (slug: string, prompt?: UpgradePrompt) =>
  `/o/${slug}/settings/billing?upgrade=marketplaces${from(prompt)}`;

/** The prompt an upgrade came from (`?from=`), or null for anything else. */
export function upgradeSource(value: unknown): UpgradePrompt | null {
  return typeof value === "string" && PROMPTS.includes(value) ? (value as UpgradePrompt) : null;
}
