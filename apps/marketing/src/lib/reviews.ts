import { z } from "zod";
import { APP_URL } from "./site";

/**
 * Published reviews of Bookalyze, from the app (`/api/public/reviews`): people rate it on their
 * home page and a platform admin publishes the ones they allowed. Fetched at most once an hour;
 * if the app can't be reached the pages simply show no reviews.
 */

const schema = z.object({
  reviews: z.array(
    z.object({
      rating: z.number().int().min(1).max(5),
      comment: z.string().nullable(),
      displayName: z.string(),
      displayDetail: z.string().nullable(),
      publishedAt: z.string(),
    }),
  ),
});

export type SiteReview = z.infer<typeof schema>["reviews"][number];

export async function publishedReviews(): Promise<SiteReview[]> {
  try {
    const res = await fetch(`${APP_URL}/api/public/reviews`, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    const parsed = schema.safeParse(await res.json());
    return parsed.success ? parsed.data.reviews : [];
  } catch {
    return [];
  }
}
