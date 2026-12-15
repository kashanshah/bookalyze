import "server-only";
import {
  ACCOUNT_TYPES,
  type AccountType,
  BOOKS_PRO_FEATURES,
  type BooksProFeature,
  can,
  type LedgerAccount,
} from "@bookalyze/core";
import { getDb, schema, type Transaction, withOrg } from "@bookalyze/db";
import { asc } from "drizzle-orm";
import { notFound } from "next/navigation";
import { guardWrites } from "./billing";
import { getOrgContext, type OrgContext, type OrgProfile } from "./org";

export type AccountingContext = OrgContext & { profile: OrgProfile };
export type AccountRow = typeof schema.accounts.$inferSelect;

/**
 * The org context for accounting pages and actions. 404s unless the Accounting module is active
 * and the company profile (base currency, financial year) exists.
 */
export async function getAccountingContext(slug: string): Promise<AccountingContext> {
  const ctx = await getOrgContext(slug);
  if (!can(ctx.plan, ctx.enabledModules, "accounting.core") || !ctx.profile) notFound();
  await guardWrites(ctx, "accounting");
  return ctx as AccountingContext;
}

/** The context for banking pages and actions: Accounting plus the Banking module. */
export async function getBankingContext(slug: string): Promise<AccountingContext> {
  const ctx = await getAccountingContext(slug);
  if (!can(ctx.plan, ctx.enabledModules, "banking.wise")) notFound();
  await guardWrites(ctx, "banking");
  return ctx;
}

/** What each Books Pro feature says when the free books meet it. */
const BOOKS_PRO_REFUSALS: Record<BooksProFeature, string> = {
  [BOOKS_PRO_FEATURES.bankSync]:
    "Wise sync comes with Books Pro. On the free books, upload a statement from Wise instead, or add Books Pro in Plan and billing.",
  [BOOKS_PRO_FEATURES.rules]:
    "Rules come with Books Pro. Add it in Plan and billing; your rules are kept either way.",
  [BOOKS_PRO_FEATURES.files]:
    "Receipts and files come with Books Pro. Add it in Plan and billing; files already here stay.",
  [BOOKS_PRO_FEATURES.team]:
    "The free plan is for one person. Add Books Pro in Plan and billing to invite your team.",
};

/** Whether the company has a Books Pro feature (its plan, early access or the trial). */
export function hasBooksPro(ctx: OrgContext, feature: BooksProFeature): boolean {
  return can(ctx.plan, ctx.enabledModules, feature);
}

/**
 * Refuses a Books Pro feature on the free books: the failure to return, or null to carry on.
 * Pages still open, so people see what they'd get.
 */
export function booksProRefusal(
  ctx: OrgContext,
  feature: BooksProFeature,
): { ok: false; message: string } | null {
  return hasBooksPro(ctx, feature) ? null : { ok: false, message: BOOKS_PRO_REFUSALS[feature] };
}

/** Runs `fn` scoped to the organization, as the signed-in user. */
export function inOrg<T>(ctx: OrgContext, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return withOrg(getDb(), { orgId: ctx.org.id, userId: ctx.session.user.id }, fn);
}

export async function listAccounts(ctx: OrgContext): Promise<AccountRow[]> {
  return inOrg(ctx, (tx) =>
    tx.select().from(schema.accounts).orderBy(asc(schema.accounts.code), asc(schema.accounts.name)),
  );
}

export function toLedgerMap(accounts: AccountRow[]): Map<string, LedgerAccount> {
  return new Map(
    accounts.map((a) => [
      a.id,
      { id: a.id, name: a.name, currency: a.currency, isArchived: a.isArchived },
    ]),
  );
}

export type AccountOption = {
  id: string;
  label: string;
  type: AccountType;
  currency: string | null;
};

/** Active accounts grouped by type, for account pickers. */
export function accountOptions(
  accounts: AccountRow[],
): { type: AccountType; options: AccountOption[] }[] {
  return ACCOUNT_TYPES.map((type) => ({
    type,
    options: accounts
      .filter((a) => a.type === type && !a.isArchived)
      .map((a) => ({
        id: a.id,
        label: a.code ? `${a.code} · ${a.name}` : a.name,
        type,
        currency: a.currency,
      })),
  })).filter((g) => g.options.length > 0);
}
