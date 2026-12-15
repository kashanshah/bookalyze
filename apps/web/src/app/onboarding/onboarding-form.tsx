"use client";

import { entityWording, isIndividual } from "@bookalyze/core";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarRange,
  Check,
  ClipboardCheck,
  MapPin,
} from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";
import {
  ENTITY_CHOICES,
  EntityTypePicker,
  FiscalYearFields,
  LocationFields,
  MONTHS,
} from "@/components/org/profile-fields";
import {
  type CountryOption,
  type CurrencyOption,
  useProfileState,
} from "@/components/org/profile-state";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { localeLabel, timezoneLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import { type CreateOrgState, createOrganizationAction } from "./actions";

type StepKey = "company" | "location" | "year" | "review";

const ALL_STEPS = [
  {
    key: "company",
    title: "Your company",
    description: "Name and legal structure",
    icon: Building2,
  },
  {
    key: "location",
    title: "Where you operate",
    description: "Location, currency and time zone",
    icon: MapPin,
  },
  {
    key: "year",
    title: "Financial year",
    description: "When your year starts and ends",
    icon: CalendarRange,
  },
  {
    key: "review",
    title: "Review",
    description: "Check everything and create",
    icon: ClipboardCheck,
  },
] as const;

/**
 * Free invoicing asks less: no financial year (31 December is kept, and can be
 * changed in Settings), and no marketplaces or other features.
 */
const INVOICING_STEPS = ALL_STEPS.filter((s) => s.key !== "year");

/** Which step holds each field, so server-side errors can send the user to the right place. */
const FIELD_STEP: Record<string, StepKey> = {
  name: "company",
  legalName: "company",
  tradeName: "company",
  entityType: "company",
  incorporationDate: "company",
  countryCode: "location",
  subdivisionCode: "location",
  baseCurrency: "location",
  timezone: "location",
  locale: "location",
  fiscalYearEndMonth: "year",
  fiscalYearEndDay: "year",
  firstFiscalYearStart: "year",
};

export function OnboardingForm({
  countries,
  currencies,
  plan = null,
  carry = "",
}: {
  countries: CountryOption[];
  currencies: CurrencyOption[];
  /** "invoicing": the free invoicing sign-up, with fewer questions. */
  plan?: "invoicing" | null;
  /** The plan from the website (`plan=…&billing=…`), for the plan picker after this. */
  carry?: string;
}) {
  const STEPS: readonly (typeof ALL_STEPS)[number][] = plan ? INVOICING_STEPS : ALL_STEPS;
  /** The step a field is on; a field on a skipped step (the financial year) goes to the first. */
  const stepOf = (field: string) => {
    const at = STEPS.findIndex((s) => s.key === FIELD_STEP[field]);
    return at < 0 ? 0 : at;
  };
  const [state, action, pending] = useActionState<CreateOrgState, FormData>(
    createOrganizationAction,
    {},
  );
  const profile = useProfileState({}, countries);
  const [name, setName] = useState("");
  const [legalTouched, setLegalTouched] = useState(false);
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const headingRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const errors = { ...state.errors, ...localErrors };

  // Jump to the first step with a server-side error.
  // biome-ignore lint/correctness/useExhaustiveDependencies: stepOf depends only on the plan, fixed for the page
  useEffect(() => {
    const keys = Object.keys(state.errors ?? {});
    if (keys.length) setStep(Math.min(...keys.map(stepOf)));
  }, [state.errors]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: move focus to the heading whenever the step changes
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  /**
   * Fields the browser can't read, like a half-typed date: its value comes through empty, so it
   * would be dropped without a word. The form doesn't use the browser's own checks (they can't
   * point at a field on a hidden step), so this catches them.
   */
  function unreadable(from: number, to: number): Record<string, string> {
    const errs: Record<string, string> = {};
    for (const input of formRef.current?.querySelectorAll("input") ?? []) {
      if (FIELD_STEP[input.name] === undefined) continue;
      const at = stepOf(input.name);
      if (at < from || at > to || !input.validity.badInput) continue;
      errs[input.name] =
        input.type === "date" ? "Enter a full date, or clear it." : "This doesn't look right.";
    }
    return errs;
  }

  function go(to: number) {
    if (to > step) {
      const errs = unreadable(step, step);
      if (STEPS[step]?.key === "company") {
        if (name.trim().length < 2)
          errs.name = individual ? "Give it a name." : "Give your company a name.";
        if (profile.legalName.trim().length < 2) errs.legalName = words.legalNameMissing;
      }
      setLocalErrors(errs);
      if (Object.keys(errs).length) return;
    }
    setDirection(to > step ? 1 : -1);
    setStep(to);
  }

  const country = countries.find((c) => c.code === profile.countryCode);
  const region = profile.subdivisions.find((s) => s.code === profile.subdivisionCode);
  const entity = ENTITY_CHOICES.find((c) => c.value === profile.entityType);
  // A person invoicing in their own name: their name, no registration, no "company".
  const individual = isIndividual(profile.entityType);
  const words = entityWording(profile.entityType);
  const titleOf = (s: (typeof ALL_STEPS)[number]) =>
    s.key === "company" && individual
      ? { title: "About you", description: "Your name and how you work" }
      : s;
  const current = STEPS[step] ?? ALL_STEPS[0];
  const indexOf = (key: StepKey) => STEPS.findIndex((s) => s.key === key);

  return (
    <form
      ref={formRef}
      action={action}
      noValidate
      onSubmit={(e) => {
        const errs = unreadable(0, STEPS.length - 1);
        if (!Object.keys(errs).length) return;
        e.preventDefault();
        setLocalErrors(errs);
        setDirection(-1);
        setStep(Math.min(...Object.keys(errs).map(stepOf)));
      }}
      onKeyDown={(e) => {
        // Enter in a field moves on a step. Keys from a dropdown's list (rendered outside the
        // form, but React still bubbles them here) are the dropdown's own.
        if (
          e.key === "Enter" &&
          step < STEPS.length - 1 &&
          (e.target as HTMLElement).tagName === "INPUT" &&
          e.currentTarget.contains(e.target as Node)
        ) {
          e.preventDefault();
          go(step + 1);
        }
      }}
      className="grid gap-8 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-12"
    >
      {/* Progress */}
      <ol className="flex gap-2 lg:flex-col lg:gap-1" aria-label="Setup steps">
        {STEPS.map((s, i) => {
          const done = i < step;
          const active = i === step;
          return (
            <li key={s.title} className="flex-1 lg:flex-none">
              <button
                type="button"
                onClick={() => (i < step ? go(i) : undefined)}
                disabled={i > step}
                aria-current={active ? "step" : undefined}
                className={cn(
                  "group flex w-full flex-col gap-2 rounded-xl text-start transition-colors lg:flex-row lg:items-center lg:gap-3 lg:p-2.5",
                  active && "lg:bg-card lg:shadow-xs lg:ring-1 lg:ring-border",
                  i < step && "cursor-pointer lg:hover:bg-card/70",
                )}
              >
                <span
                  className={cn(
                    "h-1 w-full rounded-full bg-border transition-colors duration-500 lg:hidden",
                    (done || active) && "bg-primary",
                  )}
                />
                <span
                  className={cn(
                    "hidden size-8 shrink-0 items-center justify-center rounded-full border font-medium text-xs transition-all duration-300 lg:flex",
                    done && "border-primary bg-primary text-primary-foreground",
                    active && "border-primary text-primary ring-4 ring-primary/10",
                    !done && !active && "text-muted-foreground",
                  )}
                >
                  {done ? <Check className="size-4" strokeWidth={2.5} /> : i + 1}
                </span>
                <span className="hidden min-w-0 lg:block">
                  <span
                    className={cn(
                      "block font-medium text-sm",
                      !active && !done && "text-muted-foreground",
                    )}
                  >
                    {titleOf(s).title}
                  </span>
                  <span className="block truncate text-muted-foreground text-xs">
                    {titleOf(s).description}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="min-w-0">
        {plan ? <input type="hidden" name="plan" value={plan} /> : null}
        {carry ? <input type="hidden" name="carry" value={carry} /> : null}
        <div className="mb-6 flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <current.icon className="size-5" />
          </span>
          <div>
            <p className="text-muted-foreground text-xs">
              Step {step + 1} of {STEPS.length}
            </p>
            <h2
              ref={headingRef}
              tabIndex={-1}
              className="font-semibold text-xl tracking-tight outline-none"
            >
              {titleOf(current).title}
            </h2>
          </div>
        </div>

        {state.message ? (
          <Alert variant="destructive" className="mb-6">
            {state.message}
          </Alert>
        ) : null}

        <div className="relative">
          {/* All steps stay mounted (hidden) so every field is submitted with the form. */}
          <section
            hidden={current.key !== "company"}
            className={cn(
              "grid gap-6",
              current.key === "company" &&
                (direction === 1 ? "slide-in-from-right-4" : "slide-in-from-left-4"),
              "fade-in-0 animate-in duration-300",
            )}
          >
            <div className="grid gap-3">
              <p className="font-medium text-sm">Is it a business, or just you?</p>
              <EntityTypePicker state={profile} />
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field
                label={individual ? "What should we call it?" : "What do you call this company?"}
                htmlFor="name"
                hint={
                  individual
                    ? "Shown across Bookalyze, e.g. your name or Freelance design."
                    : "Shown across Bookalyze, e.g. Kazomo Inc."
                }
                error={errors.name}
              >
                <Input
                  id="name"
                  name="name"
                  autoFocus
                  value={name}
                  aria-invalid={Boolean(errors.name)}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!legalTouched) profile.setLegalName(e.target.value);
                  }}
                />
              </Field>
              <Field
                label={words.legalNameField}
                htmlFor="legalName"
                hint={words.legalNameHint}
                error={errors.legalName}
              >
                <Input
                  id="legalName"
                  name="legalName"
                  value={profile.legalName}
                  aria-invalid={Boolean(errors.legalName)}
                  onChange={(e) => {
                    setLegalTouched(true);
                    profile.setLegalName(e.target.value);
                  }}
                />
              </Field>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              {individual ? null : (
                <Field
                  label="Registration date (optional)"
                  htmlFor="incorporationDate"
                  hint="Used to work out your first financial year."
                  error={errors.incorporationDate}
                >
                  <Input
                    id="incorporationDate"
                    name="incorporationDate"
                    type="date"
                    value={profile.incorporationDate}
                    aria-invalid={Boolean(errors.incorporationDate)}
                    onChange={(e) => profile.setIncorporationDate(e.target.value)}
                  />
                </Field>
              )}
              <Field
                label={`${words.tradeName} (optional)`}
                htmlFor="tradeName"
                hint={words.tradeNameHint}
                error={errors.tradeName}
              >
                <Input
                  id="tradeName"
                  name="tradeName"
                  value={profile.tradeName}
                  onChange={(e) => profile.setTradeName(e.target.value)}
                />
              </Field>
            </div>
          </section>

          <section
            hidden={current.key !== "location"}
            className={cn(
              "grid gap-6",
              current.key === "location" &&
                (direction === 1 ? "slide-in-from-right-4" : "slide-in-from-left-4"),
              "fade-in-0 animate-in duration-300",
            )}
          >
            <p className="text-muted-foreground text-sm">
              We'll suggest sensible defaults for your country. Tax rates for your region come
              later, when you set up accounting.
            </p>
            <LocationFields
              state={profile}
              countries={countries}
              currencies={currencies}
              errors={errors}
            />
          </section>

          <section
            hidden={current.key !== "year"}
            className={cn(
              "grid gap-6",
              current.key === "year" &&
                (direction === 1 ? "slide-in-from-right-4" : "slide-in-from-left-4"),
              "fade-in-0 animate-in duration-300",
            )}
          >
            <p className="text-muted-foreground text-sm">
              Your financial (fiscal) year is the 12-month period your reports and taxes are based
              on.
            </p>
            <FiscalYearFields state={profile} errors={errors} />
          </section>

          <section
            hidden={current.key !== "review"}
            className={cn(
              "grid gap-4",
              current.key === "review" && "slide-in-from-right-4 fade-in-0 animate-in duration-300",
            )}
          >
            <ReviewRow title={individual ? "You" : "Company"} onEdit={() => go(indexOf("company"))}>
              <p className="font-medium">{name || "—"}</p>
              <p className="text-muted-foreground">
                {profile.legalName}
                {entity ? ` · ${entity.label}` : ""}
                {profile.incorporationDate && !individual
                  ? ` · registered ${profile.incorporationDate}`
                  : ""}
              </p>
            </ReviewRow>
            <ReviewRow title="Location & currency" onEdit={() => go(indexOf("location"))}>
              <p className="font-medium">
                {[region?.name, country?.name].filter(Boolean).join(", ")}
              </p>
              <p className="text-muted-foreground">
                {profile.baseCurrency} · {timezoneLabel(profile.timezone)} ·{" "}
                {localeLabel(profile.locale)}
              </p>
            </ReviewRow>
            {plan ? null : (
              <ReviewRow title="Financial year" onEdit={() => go(indexOf("year"))}>
                <p className="font-medium">
                  Ends {profile.fiscalYearEndDay} {MONTHS[profile.fiscalYearEndMonth - 1]} each year
                </p>
                {profile.firstFiscalYearStart || (!individual && profile.incorporationDate) ? (
                  <p className="text-muted-foreground">
                    First year starts{" "}
                    {profile.firstFiscalYearStart || (!individual && profile.incorporationDate)}
                  </p>
                ) : null}
              </ReviewRow>
            )}
            <p className="text-muted-foreground text-xs">
              {plan
                ? `Your financial year ends ${profile.fiscalYearEndDay} ${MONTHS[profile.fiscalYearEndMonth - 1]}. You can change any of this later in Settings.`
                : "You can change any of this later in Settings."}
            </p>
          </section>
        </div>

        <div className="mt-8 flex items-center justify-between gap-3 border-t pt-6">
          <Button
            type="button"
            variant="ghost"
            onClick={() => go(step - 1)}
            className={cn(step === 0 && "invisible")}
          >
            <ArrowLeft className="rtl:rotate-180" />
            Back
          </Button>
          {step < STEPS.length - 1 ? (
            // Distinct keys stop React from reusing this element as the submit button mid-click,
            // which would submit the form when advancing to the review step.
            <Button
              key="continue"
              type="button"
              size="lg"
              onClick={(e) => {
                e.preventDefault();
                go(step + 1);
              }}
            >
              Continue
              <ArrowRight className="rtl:rotate-180" />
            </Button>
          ) : (
            <Button key="submit" type="submit" size="lg" disabled={pending}>
              {pending ? <Spinner /> : <Check />}
              {pending
                ? "Creating…"
                : plan
                  ? "Create and start invoicing"
                  : individual
                    ? "Create"
                    : "Create company"}
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}

function ReviewRow({
  title,
  onEdit,
  children,
}: {
  title: string;
  onEdit: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-4 rounded-xl border bg-card p-4 text-sm shadow-xs">
      <div className="min-w-0 flex-1">
        <p className="mb-1 text-muted-foreground text-xs">{title}</p>
        {children}
      </div>
      <Button type="button" variant="ghost" size="sm" onClick={onEdit}>
        Edit
      </Button>
    </div>
  );
}
