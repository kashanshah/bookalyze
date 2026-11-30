"use client";

import { Mail } from "lucide-react";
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
import { sendStatementAction } from "../actions";
import { splitEmails } from "./send-dialog";

/** Emails the statement on screen to the customer, as a PDF. */
export function StatementSend({
  slug,
  input,
  defaultTo,
}: {
  slug: string;
  input: { contactId: string; from: string; to: string; currency: string };
  defaultTo: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState(defaultTo ?? "");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Mail />
        Email statement
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Email this statement</DialogTitle>
            <DialogDescription>The statement goes as a PDF with a short message.</DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                const result = await sendStatementAction(slug, input, {
                  to: splitEmails(to),
                  message,
                });
                if (!result.ok) {
                  setErrors(result.errors ?? {});
                  if (!result.errors) toast.error(result.message);
                  return;
                }
                setErrors({});
                toast.success(`Statement sent to ${result.to.join(", ")}`);
                setOpen(false);
              });
            }}
          >
            <Field
              label="To"
              htmlFor="statement-to"
              error={errors.to ?? Object.entries(errors).find(([k]) => k.startsWith("to."))?.[1]}
              hint="Separate more than one address with commas."
            >
              <Input
                id="statement-to"
                inputMode="email"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                placeholder="name@company.com"
              />
            </Field>
            <Field
              label="Message"
              htmlFor="statement-message"
              error={errors.message}
              hint="Leave blank for the standard words."
            >
              <Textarea
                id="statement-message"
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Sending…" : "Send"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
