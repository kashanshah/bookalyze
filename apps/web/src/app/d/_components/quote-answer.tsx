"use client";

import { Check, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { answerQuoteFromLinkAction } from "../[token]/actions";

/** Accept or decline a quote: the customer types their name, and may add a note. */
export function QuoteAnswer({ token, disabled = false }: { token: string; disabled?: boolean }) {
  const router = useRouter();
  const [answer, setAnswer] = useState<"accepted" | "declined" | null>(null);
  const [name, setName] = useState("");
  const [comment, setComment] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();

  const submit = () =>
    start(async () => {
      if (!answer) return;
      const result = await answerQuoteFromLinkAction(token, { answer, name, comment });
      if (!result.ok) {
        setErrors("errors" in result && result.errors ? result.errors : {});
        toast.error(result.message);
        return;
      }
      setAnswer(null);
      toast.success(
        result.answer === "accepted" ? "Quote accepted. Thank you!" : "Quote declined.",
      );
      router.refresh();
    });

  return (
    <div className="grid gap-2">
      <Button
        size="lg"
        className="w-full"
        disabled={disabled}
        onClick={() => setAnswer("accepted")}
      >
        <Check />
        Accept quote
      </Button>
      <Button
        variant="ghost"
        className="w-full text-muted-foreground"
        disabled={disabled}
        onClick={() => setAnswer("declined")}
      >
        <X />
        Decline
      </Button>
      <Dialog open={answer !== null} onOpenChange={(o) => !o && setAnswer(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {answer === "accepted" ? "Accept this quote?" : "Decline this quote?"}
            </DialogTitle>
            <DialogDescription>
              {answer === "accepted"
                ? "Type your name to accept. The sender is told right away."
                : "Type your name, and tell them why if you like. The sender is told right away."}
            </DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <Field label="Your name" htmlFor="answer-name" error={errors.name}>
              <Input
                id="answer-name"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                minLength={2}
                maxLength={120}
              />
            </Field>
            <Field label="Note (optional)" htmlFor="answer-comment" error={errors.comment}>
              <Textarea
                id="answer-comment"
                rows={3}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                maxLength={1000}
                placeholder={
                  answer === "accepted" ? "When can you start?" : "What would change your mind?"
                }
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAnswer(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant={answer === "declined" ? "destructive" : "default"}
                disabled={pending || name.trim().length < 2}
              >
                {answer === "accepted" ? "Accept quote" : "Decline quote"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
