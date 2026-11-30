import { getDb, publishedProductReviews } from "@bookalyze/db";

/**
 * Published reviews of Bookalyze, for bookalyze.com (Home and Pricing, and their structured data).
 * Only what the site shows: stars, words, the name the person chose and its line, the date. No
 * email, person or company. Cached for an hour, like the site's own copy.
 */
export async function GET() {
  const reviews = await publishedProductReviews(getDb());
  return Response.json(
    { reviews },
    { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } },
  );
}
