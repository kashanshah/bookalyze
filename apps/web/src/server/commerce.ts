import "server-only";
import type {
  CONNECTION_AREA,
  NoonCredentials,
  ShopifyCredentials,
  WalmartCredentials,
  WooCredentials,
} from "@bookalyze/core";
import { can } from "@bookalyze/core";
import { connectionSecretContext, openSecret, sealSecret } from "@bookalyze/db";
import { notFound } from "next/navigation";
import type { AmazonCredentials } from "./amazon";
import { guardWrites } from "./billing";
import { env } from "./env";
import { getOrgContext, type OrgContext, type OrgProfile } from "./org";

export type CommerceContext = OrgContext & { profile: OrgProfile };

/**
 * The context for Commerce pages and actions: the Commerce module must be on. Actions that
 * connect marketplaces or bring in orders pass `area` "connections", which Review requests only
 * may use while the rest of Commerce is read-only.
 */
export async function getCommerceContext(
  slug: string,
  area?: typeof CONNECTION_AREA,
): Promise<CommerceContext> {
  const ctx = await getOrgContext(slug);
  if (!can(ctx.plan, ctx.enabledModules, "commerce.channels") || !ctx.profile) notFound();
  await guardWrites(ctx, "commerce", area);
  return ctx as CommerceContext;
}

/** The context for Review requests pages and actions: the Review requests module must be on. */
export async function getReviewsContext(slug: string): Promise<CommerceContext> {
  const ctx = await getOrgContext(slug);
  if (!can(ctx.plan, ctx.enabledModules, "reviews.manual") || !ctx.profile) notFound();
  await guardWrites(ctx, "reviews");
  return ctx as CommerceContext;
}

/** Amazon credentials are kept sealed in the vault as one JSON value. */
export function sealAmazonCredentials(
  orgId: string,
  connectionId: string,
  creds: AmazonCredentials,
) {
  return sealSecret(
    JSON.stringify(creds),
    connectionSecretContext(orgId, connectionId),
    env().APP_ENCRYPTION_KEY,
  );
}

export function openAmazonCredentials(
  orgId: string,
  connectionId: string,
  sealed: string,
): AmazonCredentials {
  return JSON.parse(
    openSecret(sealed, connectionSecretContext(orgId, connectionId), env().APP_ENCRYPTION_KEY),
  ) as AmazonCredentials;
}

/** Noon's key (ID, private key, project code), sealed like Amazon's credentials. */
export function sealNoonCredentials(orgId: string, connectionId: string, creds: NoonCredentials) {
  return sealSecret(
    JSON.stringify(creds),
    connectionSecretContext(orgId, connectionId),
    env().APP_ENCRYPTION_KEY,
  );
}

export function openNoonCredentials(
  orgId: string,
  connectionId: string,
  sealed: string,
): NoonCredentials {
  return JSON.parse(
    openSecret(sealed, connectionSecretContext(orgId, connectionId), env().APP_ENCRYPTION_KEY),
  ) as NoonCredentials;
}

/** A Walmart API key (client ID and secret), sealed like the others. */
export function sealWalmartCredentials(
  orgId: string,
  connectionId: string,
  creds: WalmartCredentials,
) {
  return sealSecret(
    JSON.stringify(creds),
    connectionSecretContext(orgId, connectionId),
    env().APP_ENCRYPTION_KEY,
  );
}

export function openWalmartCredentials(
  orgId: string,
  connectionId: string,
  sealed: string,
): WalmartCredentials {
  return JSON.parse(
    openSecret(sealed, connectionSecretContext(orgId, connectionId), env().APP_ENCRYPTION_KEY),
  ) as WalmartCredentials;
}

/** A WooCommerce key or a Shopify app's credentials, sealed like the others. */
function sealJson(orgId: string, connectionId: string, creds: unknown) {
  return sealSecret(
    JSON.stringify(creds),
    connectionSecretContext(orgId, connectionId),
    env().APP_ENCRYPTION_KEY,
  );
}
const openJson = (orgId: string, connectionId: string, sealed: string) =>
  JSON.parse(
    openSecret(sealed, connectionSecretContext(orgId, connectionId), env().APP_ENCRYPTION_KEY),
  );

export const sealWooCredentials = (orgId: string, connectionId: string, creds: WooCredentials) =>
  sealJson(orgId, connectionId, creds);
export const openWooCredentials = (orgId: string, connectionId: string, sealed: string) =>
  openJson(orgId, connectionId, sealed) as WooCredentials;
export const sealShopifyCredentials = (
  orgId: string,
  connectionId: string,
  creds: ShopifyCredentials,
) => sealJson(orgId, connectionId, creds);
export const openShopifyCredentials = (orgId: string, connectionId: string, sealed: string) =>
  openJson(orgId, connectionId, sealed) as ShopifyCredentials;
