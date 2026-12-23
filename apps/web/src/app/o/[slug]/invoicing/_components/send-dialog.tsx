"use client";

import { Paperclip } from "lucide-react";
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { sendDocumentAction, sendReminderAction } from "../actions";

export type SendDefaults = {
  to: string[];
  subject: string;
  message: string;
  attachPdf: boolean;
  copyMe: boolean;
  replyTo: string | null;
  /** Files on the document that can go with the email (none ticked to start with). */
  files?: { id: string; name: string }[];
};

/** "a@x.com, b@y.com; c@z.com" → three addresses. */
export function splitEmails(value: string): string[] {
  return value
    .split(/[\s,;]+/)
    .map((v) => v.trim())
    .filter(Boolean);
}

/** The first error for a field or any of its items ("to", "to.1"). */
function errorFor(errors: Record<string, string>, key: string): string | undefined {
  return errors[key] ?? Object.entries(errors).find(([k]) => k.startsWith(`${key}.`))?.[1];
}

/**
 * Emailing a document: who it goes to (and who's copied), the subject and message, the PDF, and
 * a copy for the sender. The customer gets a link to the document's page either way. With
 * `reminder`, the same form sends a payment reminder instead (the document stays as it is).
 */
export function SendDialog({
  slug,
  id,
  label,
  defaults,
  myEmail,
  open,
  onOpenChange,
  reminder = false,
}: {
  slug: string;
  id: string;
  label: string;
  defaults: SendDefaults;
  myEmail: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reminder?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [values, setValues] = useState({
    to: defaults.to.join(", "),
    cc: "",
    subject: defaults.subject,
    message: defaults.message,
    attachPdf: defaults.attachPdf,
    copyMe: defaults.copyMe,
    attachmentIds: [] as string[],
  });
  const [showCc, setShowCc] = useState(false);
  const set = <K extends keyof typeof values>(key: K, value: (typeof values)[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{reminder ? `Remind about ${label}` : `Send ${label}`}</DialogTitle>
          <DialogDescription>
            {reminder
              ? "A payment reminder with a link to view and pay it online"
              : "The email has a link to view it online"}
            {defaults.replyTo ? `, and replies go to ${defaults.replyTo}` : ""}.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const send = reminder ? sendReminderAction : sendDocumentAction;
              const result = await send(slug, id, {
                ...values,
                to: splitEmails(values.to),
                cc: splitEmails(values.cc),
              });
              if (!result.ok) {
                setErrors(result.errors ?? {});
                if (!result.errors) toast.error(result.message);
                return;
              }
              setErrors({});
              toast.success(
                reminder
                  ? `Reminder sent to ${result.to.join(", ")}`
                  : `${label} sent to ${result.to.join(", ")}`,
              );
              onOpenChange(false);
              router.refresh();
            });
          }}
        >
          <Field
            label="To"
            htmlFor="send-to"
            error={errorFor(errors, "to")}
            hint={
              defaults.to.length
                ? "Separate more than one address with commas."
                : "The customer has no email on file yet. Add it here, separated by commas for more than one."
            }
          >
            <Input
              id="send-to"
              type="text"
              inputMode="email"
              autoComplete="off"
              value={values.to}
              onChange={(e) => set("to", e.target.value)}
              placeholder="name@company.com"
              aria-invalid={Boolean(errorFor(errors, "to"))}
            />
          </Field>
          {showCc ? (
            <Field label="Cc" htmlFor="send-cc" error={errorFor(errors, "cc")}>
              <Input
                id="send-cc"
                type="text"
                inputMode="email"
                autoComplete="off"
                value={values.cc}
                onChange={(e) => set("cc", e.target.value)}
                placeholder="accounts@company.com"
                aria-invalid={Boolean(errorFor(errors, "cc"))}
              />
            </Field>
          ) : (
            <button
              type="button"
              onClick={() => setShowCc(true)}
              className="-mt-2 justify-self-start text-muted-foreground text-xs hover:text-foreground"
            >
              Add Cc
            </button>
          )}
          <Field label="Subject" htmlFor="send-subject" error={errors.subject}>
            <Input
              id="send-subject"
              value={values.subject}
              onChange={(e) => set("subject", e.target.value)}
              aria-invalid={Boolean(errors.subject)}
            />
          </Field>
          <Field label="Message" htmlFor="send-message" error={errors.message}>
            <Textarea
              id="send-message"
              rows={7}
              value={values.message}
              onChange={(e) => set("message", e.target.value)}
              aria-invalid={Boolean(errors.message)}
            />
          </Field>
          <div className="grid gap-3 rounded-xl border p-3">
            <Toggle
              id="send-pdf"
              checked={values.attachPdf}
              onChange={(v) => set("attachPdf", v)}
              label={
                <span className="inline-flex items-center gap-1.5">
                  <Paperclip className="size-3.5 text-muted-foreground" />
                  Attach the PDF
                </span>
              }
              hint={errors.attachPdf}
            />
            {(defaults.files ?? []).map((f) => (
              <Toggle
                key={f.id}
                id={`send-file-${f.id}`}
                checked={values.attachmentIds.includes(f.id)}
                onChange={(v) =>
                  set(
                    "attachmentIds",
                    v
                      ? [...values.attachmentIds, f.id]
                      : values.attachmentIds.filter((x) => x !== f.id),
                  )
                }
                label={
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <Paperclip className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate">Attach {f.name}</span>
                  </span>
                }
              />
            ))}
            {errors.attachmentIds ? (
              <p className="text-destructive text-xs">{errors.attachmentIds}</p>
            ) : null}
            {myEmail ? (
              <Toggle
                id="send-copy"
                checked={values.copyMe}
                onChange={(v) => set("copyMe", v)}
                label="Send me a copy"
                hint={`To ${myEmail}, as a hidden copy.`}
              />
            ) : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Sending…" : reminder ? "Send reminder" : "Send"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Toggle({
  id,
  checked,
  onChange,
  label,
  hint,
}: {
  id: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  label: React.ReactNode;
  hint?: string | undefined;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <label htmlFor={id} className="grid gap-0.5 text-sm">
        <span>{label}</span>
        {hint ? <span className="text-muted-foreground text-xs">{hint}</span> : null}
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}
