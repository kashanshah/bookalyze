import { BUILTIN_TEMPLATE_NAMES } from "@bookalyze/core";
import { z } from "zod";

/** Size limits the database also enforces (invoice_templates checks). */
export const TEMPLATE_LIMITS = {
  name: 120,
  html: 200_000,
  css: 100_000,
  /** Uploaded template images, in bytes. */
  asset: 1024 * 1024,
} as const;

/** Images a template may use, by content type, with the extension they're stored under. */
export const TEMPLATE_ASSET_TYPES = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
} as const;
export type TemplateAssetType = keyof typeof TEMPLATE_ASSET_TYPES;

/**
 * A template saved from the designer, the HTML editor or an agent. The design itself is checked
 * by core's `parseDesign` on the server, which also reports what it changed.
 */
export const templateInputSchema = z
  .object({
    id: z.uuid().optional().nullable(),
    name: z
      .string()
      .trim()
      .min(1, "Give the template a name.")
      .max(TEMPLATE_LIMITS.name, `Use at most ${TEMPLATE_LIMITS.name} characters.`),
    engine: z.enum(["design", "html"]),
    design: z.record(z.string(), z.unknown()).optional().nullable(),
    html: z
      .string()
      .max(TEMPLATE_LIMITS.html, "The HTML is too long (200,000 characters at most).")
      .optional()
      .nullable(),
    css: z
      .string()
      .max(TEMPLATE_LIMITS.css, "The CSS is too long (100,000 characters at most).")
      .optional()
      .nullable(),
    basedOn: z.enum(BUILTIN_TEMPLATE_NAMES).optional().nullable(),
  })
  .superRefine((value, ctx) => {
    if (value.engine === "design" && !value.design) {
      ctx.addIssue({ code: "custom", path: ["design"], message: "The design is missing." });
    }
    if (value.engine === "html" && !value.html?.trim()) {
      ctx.addIssue({ code: "custom", path: ["html"], message: "Add the template's HTML." });
    }
  });

export type TemplateInput = z.input<typeof templateInputSchema>;
