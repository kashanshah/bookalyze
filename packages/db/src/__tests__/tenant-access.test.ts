import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The app may log in as the tables' owner (Vercel's Neon integration), which bypasses row-level
// security outside withOrg(). So tenant data must only be queried inside withOrg(). This guard
// lists every web file that uses the database handle directly; each was reviewed to touch only
// sign-in, membership and reference tables there. A new file using getDb() outside withOrg() fails
// this test: route its tenant queries through withOrg() (or withAccounting()), or, if it only reads
// non-tenant tables, add it below after review.
const REVIEWED_DIRECT_USE = [
  "app/accept-invitation/[id]/page.tsx", // invitation
  "app/o/[slug]/page.tsx", // member, invitation
  "app/o/[slug]/settings/members/page.tsx", // member, user, invitation
  "server/auth.ts", // Better Auth tables, invitation
  "server/amazon-orders.ts", // syncable_sales_channels() for the daily job; the rest in withOrg()
  "server/amazon-ledger.ts", // syncable_sales_channels() for the daily job; the rest in withOrg()
  "server/listing-watch.ts", // listing_watch_orgs() and the company name for the hourly job; watches are read in withOrg()
  "server/analytics-digest.ts", // analytics_digest_orgs() and owners/admins (member, user) for the weekly email; the rest in withOrg()
  "server/amazon-settlements.ts", // syncable_amazon_connections() for the daily job; the rest in withOrg()
  "server/amount-fix.ts", // fx_rates (reference data); the rest runs in withOrg()
  "server/banking.ts", // syncable_connections() for the daily job; the rest runs in withOrg()
  "server/compliance.ts", // organization, member, user for the daily reminders; the rest in withOrg()
  "server/fx.ts", // fx_rates (reference data)
  "server/org.ts", // member, organization, invitation (team size)
  "server/organizations.ts", // organization
  "server/settlement-posting.ts", // organization for the daily job; the rest in withOrg()
  "server/noon-daily.ts", // organization for the daily job; the rest in withOrg()
  "server/ebay-finances.ts", // organization for the daily job; the rest in withOrg()
  "server/walmart-daily.ts", // organization for the daily job; the rest in withOrg()
  "server/amazon-ads-sync.ts", // organization for the ads jobs; the rest in withOrg()
  "server/walmart-ads-sync.ts", // organization for the ads jobs; the rest in withOrg()
  "app/api/ebay/account-deletion/route.ts", // organization, to find who connected the eBay user; the rest in withOrg()
  "server/reviews.ts", // review_request_orgs() for the hourly job; the rest in withOrg()
  "server/invoicing-jobs.ts", // invoicing_due_orgs() for the hourly job; the rest in withOrg() via loadSystemOrgContext()
  "server/invoicing-hosted.ts", // document_by_token() for the customer's link; the document is read in withOrg()
  "server/invoicing-subscriptions.ts", // document_by_token() to cancel from the customer's link; the schedule is changed in withOrg()
  "server/stripe-connect.ts", // invoicing_org_for_stripe_account() for the Connect webhook; the rest in withOrg()
  "server/invoicing-portal.ts", // customer_portal_by_token() for the portal link; documents are read in withOrg()
  "server/inbound-email.ts", // invoice_inbox_org() to find the company of a forwarded email; the rest in withOrg()
  "app/account/api-keys/page.tsx", // api_keys via withUser(); listUserOrgs()
  "app/account/api-keys/actions.ts", // api_keys via withUser(); listUserOrgs()
  "server/api/core.ts", // api_key_lookup()/api_key_touch(), user; company data via getOrgContext() and withOrg()
  "server/api/site-orders.ts", // channel_key_lookup()/channel_key_touch() for a site key; orders in withOrg()
  "app/oauth/authorize/actions.ts", // oauth_codes (no tenant data); api_keys via withUser(); listUserOrgs()
  "app/oauth/register/route.ts", // oauth_clients only (no tenant data)
  "app/oauth/token/route.ts", // oauth_codes; api_keys via withUser() and oauth_refresh()
  "app/oauth/revoke/route.ts", // oauth_revoke() only
  "server/oauth-request.ts", // oauth_clients only (no tenant data)
  "server/ai-assistants.ts", // api_keys via listApiKeys() → withUser() (no tenant data)
  "server/billing-webhook.ts", // billing_org_for_customer() to find the company of a Stripe customer; the rest in withBillingWriter()
  "server/ebay-users.ts", // organization, to list connected eBay users once a day; their connections in withOrg()
  "app/admin/growth/page.tsx", // platform_funnel(), platform_signup_sources() and platform_invoicing(): totals only, for platform admins
  "app/admin/people/page.tsx", // platform_people(): sign-ups for platform admins, never a company's books
  "app/admin/companies/page.tsx", // platform_companies(): counts and dates for platform admins, never a company's books
  "app/admin/companies/[id]/page.tsx", // platform_companies() and platform_company_usage(): counts and dates only
  "app/api/o/[slug]/usage/route.ts", // organization and member, to check membership; the visit is written in withOrg()
  "app/admin/page.tsx", // platform_overview() and platform_daily(): totals only, for platform admins
  "app/admin/reviews/page.tsx", // product_reviews via withSupportDesk() (listProductReviews), user, organization names
  "app/admin/reviews/actions.ts", // product_reviews via withSupportDesk() (setProductReviewStatus)
  "app/o/[slug]/review-actions.ts", // product_reviews via withUser() (saveProductReview); no tenant data
  "server/product-reviews.ts", // product_reviews via withUser() (myProductReview); no tenant data
  "app/api/public/reviews/route.ts", // published_product_reviews(): what bookalyze.com shows, no person or company
];

const webSrc = fileURLToPath(new URL("../../../../apps/web/src", import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/**
 * getDb() calls that aren't the first argument of withOrg(), withSupportDesk() or
 * withBillingWriter() (all switch to the app_runtime role, so row-level security applies).
 */
function directUses(source: string): number {
  return [...source.matchAll(/getDb\(\)/g)].filter(
    (m) => !/(withOrg|withSupportDesk|withBillingWriter)\(\s*$/.test(source.slice(0, m.index)),
  ).length;
}

describe("tenant data access", () => {
  it("uses the database handle outside withOrg() only in reviewed files", () => {
    const direct = sourceFiles(webSrc)
      .filter((file) => directUses(readFileSync(file, "utf8")) > 0)
      .map((file) => relative(webSrc, file).replaceAll("\\", "/"))
      .sort();
    expect(direct).toEqual([...REVIEWED_DIRECT_USE].sort());
  });
});
