"use client";

import { track } from "@vercel/analytics";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { AuthHeading } from "@/components/auth/auth-heading";
import { GoogleButton, OrDivider } from "@/components/auth/google-button";
import { PasswordRules, passwordReady } from "@/components/auth/password-rules";
import { Turnstile } from "@/components/auth/turnstile";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Spinner } from "@/components/ui/spinner";
import { authClient } from "@/lib/auth-client";

const NOT_CONFIRMED =
  "We couldn't confirm you're a person, not a bot. Wait a moment and try again; if it keeps happening, email info@bookalyze.com.";

export function SignUpForm({
  redirectTo,
  googleEnabled,
  inviteOnly,
  initialEmail,
  plan = null,
  planNames = [],
  carry = "",
  turnstileSiteKey,
}: {
  redirectTo: string;
  googleEnabled: boolean;
  inviteOnly: boolean;
  initialEmail?: string | undefined;
  /**
   * The plan a link asked for (`?plan=`): "invoicing" is the free invoicing sign-up, with no
   * card; anything else ("reviews", "marketplaces,stock") is ticked in the plan picker later.
   */
  plan?: string | null;
  /** The ticked parts by name, to say what they're starting with. */
  planNames?: readonly string[];
  /** The query that carries the plan on (`plan=…&billing=…`). */
  carry?: string;
  /** Set when the bot check (Cloudflare Turnstile) is on. */
  turnstileSiteKey?: string | undefined;
}) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState(initialEmail ?? "");
  // The bot check's one-time token, and a counter that asks the widget for a new one.
  const botToken = useRef<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const invoicing = plan === "invoicing";
  const afterSignUp =
    redirectTo === "/" ? (carry ? `/onboarding?${carry}` : "/onboarding") : redirectTo;

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email"));
    if (!passwordReady(password, { email, name })) {
      setError("Choose a password that meets every rule under it.");
      return;
    }
    setPending(true);
    setError(undefined);
    let token: string | null = null;
    if (turnstileSiteKey) {
      // The check usually finishes before anyone has typed a password; give it a moment if not.
      for (let waited = 0; !botToken.current && waited < 10_000; waited += 200) {
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      token = botToken.current;
      if (!token) {
        setPending(false);
        setError(NOT_CONFIRMED);
        return;
      }
    }
    const { error } = await authClient.signUp.email({
      name: String(form.get("name")),
      email,
      password: String(form.get("password")),
      callbackURL: afterSignUp,
      ...(token ? { fetchOptions: { headers: { "x-captcha-response": token } } } : {}),
    });
    if (error) {
      setPending(false);
      // A token works once, so every failed attempt needs a new one.
      setAttempt((n) => n + 1);
      setError(
        error.status === 429
          ? "Too many attempts. Please wait a few seconds and try again."
          : error.code === "VERIFICATION_FAILED" || error.code === "MISSING_RESPONSE"
            ? NOT_CONFIRMED
            : (error.message ?? "We couldn't create your account. Please try again."),
      );
      return;
    }
    track("Sign up", { with: "email", ...(plan ? { plan } : {}) });
    router.push(`/check-email?email=${encodeURIComponent(email)}`);
  }

  return (
    <>
      <AuthHeading
        title={invoicing ? "Start invoicing free" : "Create your account"}
        description={
          inviteOnly
            ? "Bookalyze is invite-only for now. Use the email address your invitation was sent to."
            : invoicing
              ? "Send invoices and quotes, and get paid online. Free forever, no card needed."
              : "Set up your books in a few minutes. 30 days free; cancel any time."
        }
      />
      {planNames.length && !invoicing ? (
        <p className="-mt-4 mb-6 flex flex-wrap items-center gap-1.5 text-muted-foreground text-sm">
          You're starting with
          {planNames.map((name) => (
            <span
              key={name}
              className="rounded-full bg-primary/10 px-2.5 py-0.5 font-medium text-primary text-xs"
            >
              {name}
            </span>
          ))}
          <span>· change it any time</span>
        </p>
      ) : null}
      <div className="grid gap-5">
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {googleEnabled ? (
          <>
            <GoogleButton redirectTo={afterSignUp} label="Sign up with Google" />
            <OrDivider />
          </>
        ) : null}
        <form onSubmit={onSubmit} className="grid gap-4">
          <Field label="Your name" htmlFor="name">
            <Input
              id="name"
              name="name"
              autoComplete="name"
              placeholder="Jane Doe"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label="Email address" htmlFor="email">
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Field
            label="Password"
            htmlFor="password"
            hint={
              <PasswordRules id="password-rules" password={password} email={email} name={name} />
            }
          >
            <PasswordInput
              id="password"
              name="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              required
              aria-describedby="password-rules"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          {turnstileSiteKey ? (
            <Turnstile
              siteKey={turnstileSiteKey}
              action="sign-up"
              resetOn={attempt}
              onToken={(token) => {
                botToken.current = token;
              }}
            />
          ) : null}
          <Button type="submit" size="lg" disabled={pending} className="mt-1 w-full">
            {pending ? <Spinner /> : null}
            {pending ? "Creating your account…" : "Create account"}
          </Button>
        </form>
        <p className="text-center text-muted-foreground text-xs leading-5">
          By creating an account you agree to the{" "}
          <Link href="/terms" className="underline underline-offset-4 hover:text-foreground">
            Terms of service
          </Link>{" "}
          and{" "}
          <Link
            href="/privacy-policy"
            className="underline underline-offset-4 hover:text-foreground"
          >
            Privacy policy
          </Link>
          .
        </p>
        <p className="text-center text-muted-foreground text-sm">
          Already have an account?{" "}
          <Link
            href={`/sign-in${redirectTo !== "/" || plan ? `?redirect=${encodeURIComponent(redirectTo !== "/" ? redirectTo : carry ? `/?${carry}` : afterSignUp)}` : ""}`}
            className="font-medium text-foreground underline-offset-4 hover:underline"
          >
            Sign in
          </Link>
        </p>
      </div>
    </>
  );
}
