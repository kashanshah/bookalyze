import "server-only";
import { appendFile } from "node:fs/promises";
import { render } from "@react-email/render";
import type { ReactElement } from "react";
import { Resend } from "resend";
import { env } from "./env";
import { logError } from "./log";

export type EmailAttachment = {
  filename: string;
  content: Uint8Array;
  contentType?: string;
  /** Set for an image shown inside the email (`<img src="cid:…">`) rather than attached. */
  contentId?: string;
};

export type Email = {
  /** One address, or several (a document sent to a customer's accounts team). */
  to: string | string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  react: ReactElement;
  /** Where a reply goes (a support ticket's reply address, a company's billing email). */
  replyTo?: string;
  /**
   * The sender's display name, in front of our own address ("Acme Ltd via Bookalyze"). The
   * address is always EMAIL_FROM's, so mail is never sent as a domain we can't sign for.
   */
  fromName?: string;
  attachments?: EmailAttachment[];
};

/** "Bookalyze <hello@bookalyze.com>" → "hello@bookalyze.com". */
function addressOf(from: string): string {
  const match = /<([^>]+)>/.exec(from);
  return (match?.[1] ?? from).trim();
}

/** A display name safe inside a From header: no quotes, angle brackets or line breaks. */
function displayName(name: string): string {
  return name
    .replace(/[\r\n"<>\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

const list = (value: string | string[] | undefined) =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

/**
 * Renders a React Email template to HTML and plain text and sends it through Resend.
 * In development without RESEND_API_KEY, or whenever EMAIL_DEV_LOG=true, the plain-text
 * version is printed and appended to .dev-mail.log so links can be followed.
 */
export async function sendEmail(email: Email): Promise<void> {
  const { to, cc, bcc, subject, react, replyTo, fromName, attachments } = email;
  const { RESEND_API_KEY, EMAIL_FROM, NODE_ENV, EMAIL_DEV_LOG } = env();
  const [html, text] = await Promise.all([render(react), render(react, { plainText: true })]);
  const recipients = list(to);
  const from = fromName ? `${displayName(fromName)} <${addressOf(EMAIL_FROM)}>` : EMAIL_FROM;

  if (!RESEND_API_KEY || EMAIL_DEV_LOG) {
    if (NODE_ENV === "production" && !EMAIL_DEV_LOG) {
      logError("email.not_configured", new Error("RESEND_API_KEY is not set"), {
        subject,
        to: recipients.join(", "),
      });
      return;
    }
    // One "To:" line per address keeps the e2e helper (which looks for "To: <email>") working.
    const header = [
      ...recipients.map((r) => `To: ${r}`),
      ...(cc?.length ? [`Cc: ${cc.join(", ")}`] : []),
      ...(bcc?.length ? [`Bcc: ${bcc.join(", ")}`] : []),
      ...(fromName ? [`From: ${from}`] : []),
      ...(replyTo ? [`Reply-To: ${replyTo}`] : []),
      `Subject: ${subject}`,
      ...(attachments ?? [])
        .filter((a) => !a.contentId)
        .map((a) => `Attachment: ${a.filename} (${a.content.byteLength} bytes)`),
    ].join("\n");
    const entry = `--- ${new Date().toISOString()}\n${header}\n\n${text}\n`;
    console.info(`[dev email]\n${entry}`);
    await appendFile(".dev-mail.log", entry);
    return;
  }

  const resend = new Resend(RESEND_API_KEY);
  const { error } = await resend.emails.send({
    from,
    to: recipients,
    subject,
    html,
    text,
    ...(cc?.length ? { cc } : {}),
    ...(bcc?.length ? { bcc } : {}),
    ...(replyTo ? { replyTo } : {}),
    ...(attachments?.length
      ? {
          attachments: attachments.map((a) => ({
            filename: a.filename,
            content: Buffer.from(a.content),
            ...(a.contentType ? { contentType: a.contentType } : {}),
            ...(a.contentId ? { contentId: a.contentId } : {}),
          })),
        }
      : {}),
  });
  if (error) {
    // Resend's error name says why (validation_error, rate_limit_exceeded…). The address is
    // masked in the log.
    logError("email.send_failed", error, {
      subject,
      to: recipients.join(", "),
      resendError: error.name,
    });
    throw new Error(`Failed to send email: ${error.message}`);
  }
}
