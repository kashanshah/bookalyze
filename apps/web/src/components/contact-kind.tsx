"use client";

import { cn } from "@/lib/utils";

export type ContactKind = "person" | "business";

const KINDS: { key: ContactKind; label: string }[] = [
  { key: "person", label: "A person" },
  { key: "business", label: "A business" },
];

/** Person or business: a business gets a business name and an optional contact person. */
export function KindChoice({
  kind,
  onChange,
}: {
  kind: ContactKind | null;
  onChange: (kind: ContactKind) => void;
}) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 font-medium text-sm">Who is this?</legend>
      <div className="grid grid-cols-2 gap-1.5">
        {KINDS.map((k) => (
          <button
            key={k.key}
            type="button"
            aria-pressed={kind === k.key}
            onClick={() => onChange(k.key)}
            className={cn(
              "rounded-lg border px-3 py-2 text-start font-medium text-sm transition-all duration-150",
              kind === k.key
                ? "border-primary bg-primary/8 text-primary shadow-xs"
                : "hover:border-primary/30 hover:bg-accent",
            )}
          >
            {k.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
