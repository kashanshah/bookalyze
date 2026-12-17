"use client";

import { Mail, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { sendDigestPreviewAction, setDigestEmailAction } from "./actions";

/** The weekly analytics email, on or off for the person signed in, and a test send. */
export function DigestEmail({ slug, on, email }: { slug: string; on: boolean; email: string }) {
  const router = useRouter();
  const [checked, setChecked] = useState(on);
  const [saving, startSave] = useTransition();
  const [sending, startSend] = useTransition();

  const toggle = (next: boolean) => {
    setChecked(next);
    startSave(async () => {
      const result = await setDigestEmailAction(slug, { on: next });
      if (!result.ok) {
        setChecked(!next);
        toast.error(result.message);
        return;
      }
      toast.success(next ? "Weekly email on" : "Weekly email off", {
        description: next ? `Every Monday morning to ${email}.` : "You won't get it any more.",
      });
      router.refresh();
    });
  };

  const sendNow = () =>
    startSend(async () => {
      const result = await sendDigestPreviewAction(slug);
      if (!result.ok) toast.error(result.message);
      else if (result.sent) toast.success("Email sent", { description: result.message });
      else toast.info(result.message);
    });

  return (
    <section
      id="weekly-email"
      aria-label="Weekly email"
      className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Mail className="size-4" />
        </span>
        <div className="min-w-0">
          <label htmlFor="digest-email" className="font-medium text-sm">
            Email me every Monday
          </label>
          <p className="text-muted-foreground text-xs leading-relaxed">
            The week's sales and profit, products newly to discontinue or watch, and what to reorder
            now. Skipped when there's nothing new.
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2 sm:shrink-0">
        {checked ? (
          <Button size="sm" variant="ghost" onClick={sendNow} disabled={sending}>
            {sending ? <Spinner /> : <Send />}
            Send me one now
          </Button>
        ) : null}
        <Switch
          id="digest-email"
          checked={checked}
          onCheckedChange={toggle}
          disabled={saving}
          aria-label="Email me every Monday"
        />
      </div>
    </section>
  );
}
