import { shouldAskForReview } from "@/server/product-reviews";
import { ReviewAsk } from "./review-ask";

/** Asks for a review of Bookalyze on the home page, when it's time (server/product-reviews.ts). */
export async function ReviewAskSlot({
  user,
  slug,
  helpHref,
}: {
  user: { id: string; name: string; createdAt: Date };
  slug: string;
  helpHref: string;
}) {
  if (!(await shouldAskForReview(user))) return null;
  return <ReviewAsk slug={slug} name={user.name} helpHref={helpHref} />;
}
