"use client";

import { G2_REVIEW_URL, wouldRecommend } from "@bookalyze/core";
import { Copy, ExternalLink, Heart, Star } from "lucide-react";
import Link from "next/link";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { saveReviewAction, snoozeReviewAction } from "./review-actions";

const WORDS = ["", "Poor", "Not great", "OK", "Good", "Excellent"] as const;

/** "Sara Khan" → "Sara K.": recognisable without the full name. */
function shortName(name: string): string {
  const [first, ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0]?.toUpperCase()}.` : (first ?? "");
}

/**
 * On the home page a week after sign-up, until the person reviews or says "not now": a star
 * rating, a few words, and whether bookalyze.com may show it. Happy reviewers are then asked to
 * say it on G2 too.
 */
export function ReviewAsk({
  slug,
  name,
  helpHref,
}: {
  slug: string;
  name: string;
  helpHref: string;
}) {
  const id = useId();
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState("");
  const [displayName, setDisplayName] = useState(() => shortName(name));
  const [displayDetail, setDisplayDetail] = useState("");
  const [mayPublish, setMayPublish] = useState(true);
  const [step, setStep] = useState<"ask" | "done" | "gone">("ask");
  const [pending, startTransition] = useTransition();

  if (step === "gone") return null;

  const shown = hover || rating;

  const send = () =>
    startTransition(async () => {
      const result = await saveReviewAction(slug, {
        rating,
        comment,
        displayName,
        displayDetail,
        mayPublish,
      });
      if (result.ok) setStep("done");
      else toast.error(result.message);
    });

  const notNow = () =>
    startTransition(async () => {
      await snoozeReviewAction();
      setStep("gone");
    });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(comment);
      toast.success("Copied. Paste it into G2's form.");
    } catch {
      toast.error("Couldn't copy. Select the text and copy it yourself.");
    }
  };

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="fade-in-0 relative animate-in overflow-hidden rounded-2xl border bg-card shadow-xs duration-500"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -end-16 -top-20 size-56 rounded-full bg-primary/10 blur-3xl"
      />
      {step === "done" ? (
        <div className="relative grid gap-4 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Heart className="size-4.5" />
            </span>
            <div className="min-w-0">
              <h2 id={`${id}-title`} className="font-semibold">
                Thank you for the review
              </h2>
              <p className="text-muted-foreground text-sm">
                {wouldRecommend(rating)
                  ? "Would you post it on G2 as well? People check G2 before they choose software, and it takes about three minutes."
                  : "We read every review. If there's something we can fix, tell us and we'll get back to you."}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:ps-13">
            {wouldRecommend(rating) ? (
              <>
                <Button asChild>
                  <a href={G2_REVIEW_URL} target="_blank" rel="noopener noreferrer">
                    Review Bookalyze on G2
                    <ExternalLink />
                  </a>
                </Button>
                {comment.trim() ? (
                  <Button variant="outline" onClick={copy}>
                    <Copy />
                    Copy what I wrote
                  </Button>
                ) : null}
              </>
            ) : (
              <Button asChild variant="outline">
                <Link href={helpHref}>Tell us what to fix</Link>
              </Button>
            )}
            <Button variant="ghost" onClick={() => setStep("gone")}>
              Done
            </Button>
          </div>
        </div>
      ) : (
        <div className="relative grid gap-5 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <div className="min-w-0 flex-1 basis-64">
              <h2 id={`${id}-title`} className="font-semibold">
                How is Bookalyze working for you?
              </h2>
              <p className="text-muted-foreground text-sm">
                A quick rating tells us what to improve, and helps others decide.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div
                role="radiogroup"
                aria-label="Your rating"
                className="flex items-center"
                onMouseLeave={() => setHover(0)}
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  // biome-ignore lint/a11y/useSemanticElements: see the group above
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={rating === n}
                    aria-label={`${n} ${n === 1 ? "star" : "stars"}: ${WORDS[n]}`}
                    onMouseEnter={() => setHover(n)}
                    onFocus={() => setHover(n)}
                    onBlur={() => setHover(0)}
                    onClick={() => setRating(n)}
                    className="rounded-md p-1 outline-none transition-transform duration-150 hover:scale-110 focus-visible:ring-[3px] focus-visible:ring-ring/40"
                  >
                    <Star
                      className={cn(
                        "size-7 transition-colors",
                        n <= shown ? "fill-warning text-warning" : "text-muted-foreground/40",
                      )}
                    />
                  </button>
                ))}
              </div>
              <span className="w-16 text-muted-foreground text-sm" aria-live="polite">
                {WORDS[shown]}
              </span>
            </div>
          </div>

          {rating ? (
            <div className="fade-in-0 slide-in-from-top-1 grid animate-in gap-4 duration-300">
              <Field
                label="What would you tell someone thinking of using it?"
                htmlFor={`${id}-comment`}
                hint="Optional. What it does well, what's missing, what it replaced."
              >
                <Textarea
                  id={`${id}-comment`}
                  value={comment}
                  maxLength={1500}
                  rows={3}
                  onChange={(e) => setComment(e.target.value)}
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Name to show" htmlFor={`${id}-name`}>
                  <Input
                    id={`${id}-name`}
                    value={displayName}
                    maxLength={80}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </Field>
                <Field
                  label="Under your name"
                  htmlFor={`${id}-detail`}
                  hint="Optional, like “Amazon seller, Canada”."
                >
                  <Input
                    id={`${id}-detail`}
                    value={displayDetail}
                    maxLength={120}
                    onChange={(e) => setDisplayDetail(e.target.value)}
                  />
                </Field>
              </div>
              <div className="flex items-start gap-3">
                <Checkbox
                  checked={mayPublish}
                  label="Bookalyze may show this review on bookalyze.com"
                  onChange={() => setMayPublish((v) => !v)}
                  className="mt-0.5"
                />
                <p className="text-sm">
                  Bookalyze may show this review on bookalyze.com with this name.
                  <span className="block text-muted-foreground text-xs">
                    We read each one before it's shown, and never show your email or company.
                  </span>
                </p>
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            {rating ? (
              <Button onClick={send} disabled={pending || !displayName.trim()}>
                {pending ? <Spinner className="size-4" /> : null}
                Send review
              </Button>
            ) : null}
            <Button variant="ghost" onClick={notNow} disabled={pending}>
              Not now
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
