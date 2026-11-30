import { type SQL, sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { organization, user } from "./auth";

/**
 * What people think of Bookalyze itself: one review per person, asked for on the app's home page.
 * Not a company's data, so no tenant policy. A person sees and writes only their own review
 * (`app.user_id`, set by `withUser()`), and only as "new": publishing is the support desk's
 * (`withSupportDesk()`), and only for reviews the person allowed to be shown. bookalyze.com reads
 * published ones through `published_product_reviews()`, which returns only what the site shows.
 */

export const PRODUCT_REVIEW_STATUSES = ["new", "published", "hidden"] as const;
export type ProductReviewStatus = (typeof PRODUCT_REVIEW_STATUSES)[number];

const currentUserId = sql`nullif(current_setting('app.user_id', true), '')::uuid`;
const supportDesk = sql`current_setting('app.support_desk', true) = 'on'`;

export const productReviews = pgTable(
  "product_reviews",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The company they were in when they wrote it, for context on the admin page. */
    organizationId: uuid("organization_id").references(() => organization.id, {
      onDelete: "set null",
    }),
    rating: integer("rating").notNull(),
    comment: text("comment"),
    /** How they'd like to be named if it's shown: "Sara K." */
    displayName: text("display_name").notNull(),
    /** Optional line under the name: "Amazon seller, Canada". */
    displayDetail: text("display_detail"),
    /** They allowed bookalyze.com to show it with that name. */
    mayPublish: boolean("may_publish").notNull().default(false),
    status: text("status").notNull().default("new"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => {
    const own: SQL = sql`${t.userId} = ${currentUserId}`;
    return [
      index("product_reviews_status_idx").on(t.status, t.createdAt),
      check("product_reviews_rating_valid", sql`${t.rating} between 1 and 5`),
      check("product_reviews_status_valid", sql`${t.status} in ('new', 'published', 'hidden')`),
      check("product_reviews_comment_length", sql`length(${t.comment}) <= 1500`),
      check("product_reviews_name_length", sql`length(trim(${t.displayName})) between 1 and 80`),
      check("product_reviews_detail_length", sql`length(${t.displayDetail}) <= 120`),
      check("product_reviews_publish_allowed", sql`${t.status} <> 'published' or ${t.mayPublish}`),
      pgPolicy("product_reviews_own", {
        as: "permissive",
        for: "all",
        using: own,
        withCheck: sql`${own} and ${t.status} = 'new'`,
      }),
      pgPolicy("product_reviews_support_desk", {
        as: "permissive",
        for: "all",
        using: supportDesk,
        withCheck: supportDesk,
      }),
    ];
  },
);
