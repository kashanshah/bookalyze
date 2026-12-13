import "server-only";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(32, "Generate one with: openssl rand -base64 32"),
  BETTER_AUTH_URL: z.url(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  /** Signing secret of the Resend webhook for received emails ("whsec_…"). */
  RESEND_WEBHOOK_SECRET: z.string().optional(),
  /** Domain that receives forwarded emails (invoice requests), e.g. in.bookalyze.com. */
  INBOUND_EMAIL_DOMAIN: z.string().optional(),
  EMAIL_FROM: z.string().default("Bookalyze <no-reply@bookalyze.com>"),
  /** Write emails to .dev-mail.log instead of sending them (local/CI testing without Resend). */
  EMAIL_DEV_LOG: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  SIGNUP_MODE: z.enum(["invite_only", "open"]).default("invite_only"),
  PLATFORM_ADMIN_EMAILS: z
    .string()
    .default("")
    .transform((v) =>
      v
        .split(",")
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    ),
  /**
   * Bookalyze's listing in each assistant's directory, once approved (e.g.
   * https://claude.ai/directory/connectors/bookalyze). Set, "Connect" opens the listing, where
   * one click connects; unset, people add a custom connector. See docs/AI-DIRECTORIES.md.
   */
  CLAUDE_DIRECTORY_URL: z.url().optional(),
  CHATGPT_DIRECTORY_URL: z.url().optional(),
  GEMINI_DIRECTORY_URL: z.url().optional(),
  /** OpenAI's domain verification token, served at /.well-known/openai-apps-challenge. */
  OPENAI_APPS_CHALLENGE: z.string().max(500).optional(),
  /** Production URL that handles OAuth callbacks for preview deployments (Better Auth OAuth proxy). */
  OAUTH_PROXY_PRODUCTION_URL: z.url().optional(),
  /** Receipts and documents. See docs/SETUP.md for the bucket, CORS and IAM setup. */
  AWS_REGION: z.string().default("ca-central-1"),
  AWS_S3_BUCKET: z.string().optional(),
  AWS_ACCESS_KEY_ID: z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),
  /** Encrypts saved connection credentials (Wise and others): 32 random bytes, base64. */
  APP_ENCRYPTION_KEY: z.string().optional(),
  /** Base URL of the Wise API. Tests point it at a local stand-in; leave unset in production. */
  WISE_API_URL: z.url().optional(),
  /** Amazon's Login with Amazon token URL and SP-API base URL. Tests point them at a stand-in. */
  AMAZON_LWA_URL: z.url().optional(),
  AMAZON_SPAPI_URL: z.url().optional(),
  /** The Bank of Canada's Valet API base URL. Tests point it at a stand-in; leave unset in production. */
  BANK_OF_CANADA_URL: z.url().optional(),
  /** Noon's partner API base URL. Tests point it at a stand-in; leave unset in production. */
  NOON_API_URL: z.url().optional(),
  /** Walmart's Marketplace API base URL. Tests point it at a stand-in; leave unset in production. */
  WALMART_API_URL: z.url().optional(),
  /**
   * Bookalyze's own eBay developer app (one app; each company connects its own seller account
   * by consent). Without these three, Connect eBay is unavailable. See docs/SETUP.md → eBay.
   */
  EBAY_CLIENT_ID: z.string().optional(),
  EBAY_CLIENT_SECRET: z.string().optional(),
  /** The app's redirect name (RuName) from eBay's developer site, not a URL. */
  EBAY_RU_NAME: z.string().optional(),
  EBAY_ENVIRONMENT: z.enum(["production", "sandbox"]).default("production"),
  /** The token chosen for eBay's account-deletion notices (32–80 letters, digits, _ or -). */
  EBAY_VERIFICATION_TOKEN: z.string().optional(),
  /** eBay's consent, API and apiz base URLs. Tests point them at a stand-in. */
  EBAY_AUTH_URL: z.url().optional(),
  EBAY_API_URL: z.url().optional(),
  EBAY_APIZ_URL: z.url().optional(),
  /**
   * Bookalyze's own Amazon Ads API app: a Login with Amazon security profile approved for the
   * Ads API (one app; each company connects its own ads accounts by consent). Without these two,
   * Connect Amazon Ads is unavailable. See docs/SETUP.md → Amazon Ads.
   */
  AMAZON_ADS_CLIENT_ID: z.string().optional(),
  AMAZON_ADS_CLIENT_SECRET: z.string().optional(),
  /** Amazon's consent page, token URL and Ads API base URL. Tests point them at a stand-in. */
  AMAZON_ADS_AUTH_URL: z.url().optional(),
  AMAZON_ADS_TOKEN_URL: z.url().optional(),
  AMAZON_ADS_API_URL: z.url().optional(),
  /**
   * Bookalyze as a Walmart Connect API partner (Sponsored Search): the consumer ID Walmart issued
   * at onboarding, the private key it signs with (PEM, PKCS#8; "\n" for line breaks is fine), the
   * key's version and the partner token. Without all of them, Walmart Connect is unavailable. See
   * docs/SETUP.md → Walmart Connect.
   */
  WALMART_ADS_CONSUMER_ID: z.string().optional(),
  WALMART_ADS_PRIVATE_KEY: z.string().optional(),
  WALMART_ADS_KEY_VERSION: z.string().default("1"),
  WALMART_ADS_TOKEN: z.string().optional(),
  /** Walmart Connect's API base URL. Tests point it at a stand-in. */
  WALMART_ADS_API_URL: z.url().optional(),
  /** Secret Vercel Cron sends as a bearer token to scheduled routes (e.g. the daily FX sync). */
  CRON_SECRET: z.string().min(16).optional(),
  /**
   * Stripe, test mode only: a live key (sk_live_/rk_live_) is ignored, and billing stays off,
   * unless STRIPE_LIVE=true, which only the owner sets when billing goes live.
   */
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_LIVE: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  /**
   * Publishable key ("pk_…") of the same mode as STRIPE_SECRET_KEY: the card form then shows on
   * our page. Without it (or with a mismatch), the plan step sends people to Stripe's own page.
   */
  STRIPE_PUBLISHABLE_KEY: z.string().optional(),
  /** Signing secret of the Stripe webhook pointing at /api/stripe/webhook ("whsec_…"). */
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  /** Stripe's API base URL. Tests point it at a stand-in; leave unset in production. */
  STRIPE_API_URL: z.url().optional(),
  /**
   * Stripe Connect for Invoicing's Pay now (PR 7): the platform's Connect client id ("ca_…",
   * Stripe → Connect → Settings → OAuth). Pay now stays off without it.
   */
  STRIPE_CONNECT_CLIENT_ID: z.string().optional(),
  /** Signing secret of the Connect webhook pointing at /api/stripe/connect/webhook ("whsec_…"). */
  STRIPE_CONNECT_WEBHOOK_SECRET: z.string().optional(),
  /** Stripe's OAuth host (connect.stripe.com). Tests point it at a stand-in. */
  STRIPE_CONNECT_URL: z.url().optional(),
  /** The day billing starts (YYYY-MM-DD). Until then, and while unset, everything is free. */
  BILLING_STARTS_ON: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
    .optional(),
  /**
   * Shared with the public site: its contact form sends enquiries to /api/support/intake with
   * this as a bearer token. Without it the endpoint is switched off.
   */
  SUPPORT_INTAKE_SECRET: z.string().min(32).optional(),
  /**
   * Cloudflare Turnstile, the bot check on sign-up by email (Cloudflare → Turnstile → the widget's
   * site key and secret key). With either one missing the check is off. The same two names as the
   * public site (apps/marketing).
   */
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().optional(),
  TURNSTILE_SECRET_KEY: z.string().optional(),
  /**
   * Checking new passwords against Have I Been Pwned's breach list (k-anonymity: only a hash
   * prefix leaves the server). "off" only in tests, which mustn't call outside services.
   */
  PASSWORD_BREACH_CHECK: z.enum(["on", "off"]).default("on"),
  /** "s3", or "local" to keep files on disk (development and CI only). */
  STORAGE_DRIVER: z.enum(["s3", "local", ""]).optional(),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/** Validated server environment. Read lazily so `next build` works without runtime secrets. */
export function env(): Env {
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      throw new Error(`Invalid environment:\n${z.prettifyError(parsed.error)}`);
    }
    cached = parsed.data;
  }
  return cached;
}

/** The bot check's keys (Cloudflare Turnstile), or null when it's off (either key missing). */
export function turnstileKeys(): { siteKey: string; secretKey: string } | null {
  const e = env();
  return e.NEXT_PUBLIC_TURNSTILE_SITE_KEY && e.TURNSTILE_SECRET_KEY
    ? { siteKey: e.NEXT_PUBLIC_TURNSTILE_SITE_KEY, secretKey: e.TURNSTILE_SECRET_KEY }
    : null;
}

export function isGoogleEnabled(): boolean {
  const e = env();
  return Boolean(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET);
}
