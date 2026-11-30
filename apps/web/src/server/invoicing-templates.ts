import "server-only";
import { randomUUID } from "node:crypto";
import {
  checkHtmlTemplate,
  INVOICING_PRO_FEATURES,
  parseDesign,
  type RenderTemplate,
} from "@bookalyze/core";
import {
  getInvoicingSettings,
  getTemplate,
  InvoicingError,
  listTemplates,
  saveInvoicingSettings,
  saveTemplate,
  setTemplateArchived,
  type TemplateRow,
  type Transaction,
} from "@bookalyze/db";
import {
  TEMPLATE_ASSET_TYPES,
  TEMPLATE_LIMITS,
  type TemplateAssetType,
  templateInputSchema,
} from "@/lib/validation/invoicing-templates";
import { inOrg } from "./accounting";
import { audit } from "./audit";
import { env } from "./env";
import {
  fail,
  friendly,
  hasInvoicingPro,
  type InvoicingContext,
  type InvoicingFail,
  type InvoicingResult,
  invalid,
  needsPro,
  validId,
} from "./invoicing";
import { isOrgAdmin } from "./org";
import { putStoredFile, readStoredFile, storageDriver } from "./storage";

/**
 * Custom templates (Invoicing Pro, `invoicing.custom_templates`): designs from the template
 * designer and uploaded HTML templates, and the images those templates use. Every write is for
 * owners and admins, needs Invoicing Pro, and is audited. Documents already issued with a
 * template keep printing with it after Pro ends (server/invoicing-render.ts).
 */

const ADMINS_ONLY = "Only the company's owners and admins can change templates.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Who may change templates, as a failure to show, or null. */
function writeProblem(
  ctx: InvoicingContext,
  field = "template",
  options: { pro?: boolean } = {},
): InvoicingFail | null {
  if (!isOrgAdmin(ctx)) return fail(ADMINS_ONLY);
  if (options.pro !== false && !hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customTemplates)) {
    return needsPro(ctx, "Your own templates", field);
  }
  return null;
}

async function logged(
  tx: Transaction,
  ctx: InvoicingContext,
  action: string,
  entityId: string,
  after: Record<string, unknown>,
) {
  await audit(tx, {
    orgId: ctx.org.id,
    actorUserId: ctx.session.user.id,
    action,
    entityType: "invoicing_template",
    entityId,
    after,
  });
}

// ---------------------------------------------------------------------------------------------
// Assets

/** Where uploaded template images are served from (absolute, as templates store them). */
export function templateAssetPrefix(): string {
  return new URL("/invoice-assets/", env().BETTER_AUTH_URL).href;
}

/** The storage key of a template image: `invoice-assets/<orgId>/<uuid>.<ext>`. */
export function templateAssetKey(orgId: string, file: string): string | null {
  if (!UUID.test(orgId) || !TEMPLATE_ASSET_FILE.test(file)) return null;
  return `invoice-assets/${orgId.toLowerCase()}/${file.toLowerCase()}`;
}

export const TEMPLATE_ASSET_FILE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|gif|webp)$/i;

export const TEMPLATE_ASSET_CONTENT_TYPES: Record<string, TemplateAssetType> = {
  png: "image/png",
  jpg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};

/** The image type from the file's first bytes, so a renamed file can't pass as an image. */
export function sniffImageType(bytes: Uint8Array): TemplateAssetType | null {
  const b = (i: number) => bytes[i] ?? -1;
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (b(0) === 0x89 && ascii(1, 4) === "PNG") return "image/png";
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return "image/jpeg";
  if (ascii(0, 4) === "GIF8") return "image/gif";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  return null;
}

/**
 * Stores an image for a template and returns the URL to put in it. PNG, JPEG, GIF or WebP, up
 * to 1 MB. The URL is long and unguessable; the PDF printer gets the image inlined.
 */
export async function uploadTemplateAsset(
  ctx: InvoicingContext,
  file: File | null,
): Promise<InvoicingResult<{ url: string }>> {
  const problem = writeProblem(ctx, "file");
  if (problem) return problem;
  if (!file || typeof file === "string" || file.size === 0) {
    return fail("Choose an image to upload.", "file");
  }
  if (file.size > TEMPLATE_LIMITS.asset) {
    return fail("Images can be up to 1 MB. Make it smaller and try again.", "file");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(bytes);
  if (!type) return fail("Use a PNG, JPEG, GIF or WebP image.", "file");
  if (storageDriver() === "none") {
    return fail("File uploads aren't set up on this server yet.", "file");
  }
  const name = `${randomUUID()}.${TEMPLATE_ASSET_TYPES[type]}`;
  const key = templateAssetKey(ctx.org.id, name);
  if (!key) return fail("The image wasn't saved. Try again.", "file");
  await putStoredFile({ key, bytes, contentType: type });
  await inOrg(ctx, (tx) =>
    logged(tx, ctx, "invoicing.template_asset_uploaded", ctx.org.id, {
      key,
      contentType: type,
      size: file.size,
    }),
  );
  return { ok: true, url: `${templateAssetPrefix()}${ctx.org.id.toLowerCase()}/${name}` };
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Replaces the company's own template image URLs in rendered HTML with data: URIs, for the PDF
 * printer (which loads nothing from the network). Other URLs are left alone; the printer
 * blocks them.
 */
export async function inlineTemplateAssets(html: string, orgId: string): Promise<string> {
  if (!UUID.test(orgId)) return html;
  const pattern = new RegExp(
    `${escapeRegExp(templateAssetPrefix())}${escapeRegExp(orgId.toLowerCase())}/([0-9a-f-]{36}\\.(?:png|jpg|gif|webp))`,
    "gi",
  );
  const files = new Set<string>();
  for (const match of html.matchAll(pattern)) if (match[1]) files.add(match[1].toLowerCase());
  if (files.size === 0) return html;
  const inlined = new Map<string, string>();
  await Promise.all(
    [...files].map(async (file) => {
      const key = templateAssetKey(orgId, file);
      const type = TEMPLATE_ASSET_CONTENT_TYPES[file.split(".").pop() ?? ""];
      if (!key || !type) return;
      try {
        const bytes = await readStoredFile(key);
        inlined.set(file, `data:${type};base64,${Buffer.from(bytes).toString("base64")}`);
      } catch {
        // A missing image prints as nothing rather than failing the PDF.
      }
    }),
  );
  return html.replace(pattern, (whole, file: string) => inlined.get(file.toLowerCase()) ?? whole);
}

// ---------------------------------------------------------------------------------------------
// Templates

export type SaveTemplateInput = {
  id?: string | null;
  name: string;
  engine: "design" | "html";
  design?: unknown;
  html?: string | null;
  css?: string | null;
  basedOn?: string | null;
};

/**
 * Creates a template, or saves changes to one (`id`). A design is checked and tidied by core's
 * `parseDesign`; an HTML template must parse, and what the sanitizer will remove is reported.
 * `problems` lists those notes in plain words: the template is saved anyway.
 */
export async function saveInvoiceTemplate(
  ctx: InvoicingContext,
  input: unknown,
): Promise<InvoicingResult<{ id: string; problems: string[] }>> {
  const problem = writeProblem(ctx);
  if (problem) return problem;
  const parsed = templateInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const values = parsed.data;
  let design: Record<string, unknown> | null = null;
  let problems: string[] = [];
  if (values.engine === "design") {
    const result = parseDesign(values.design);
    if (!result.ok) {
      return fail(result.problems[0] ?? "The design couldn't be read.", "design");
    }
    design = result.design as unknown as Record<string, unknown>;
    problems = result.problems;
  } else {
    const check = checkHtmlTemplate(values.html ?? "", values.css, {
      assetPrefixes: [templateAssetPrefix()],
    });
    if (check.error) {
      return fail(`The template has a problem: ${check.error.message}`, check.error.field);
    }
    problems = check.removed.map((r) => `Removed when printing: ${r}`);
  }
  try {
    const row = await inOrg(ctx, async (tx) => {
      if (values.id) {
        const existing = await getTemplate(tx, values.id);
        if (!existing) throw new InvoicingError("That template wasn't found.", "id");
        if (existing.engine !== values.engine) {
          throw new InvoicingError("A template can't change between designer and HTML.", "engine");
        }
      }
      const saved = await saveTemplate(tx, {
        orgId: ctx.org.id,
        userId: ctx.session.user.id,
        id: values.id ?? null,
        name: values.name,
        engine: values.engine,
        basedOn: values.basedOn ?? null,
        design,
        html: values.engine === "html" ? (values.html ?? null) : null,
        css: values.engine === "html" ? values.css?.trim() || null : null,
      });
      await logged(
        tx,
        ctx,
        values.id ? "invoicing.template_updated" : "invoicing.template_created",
        saved.id,
        { name: saved.name, engine: saved.engine, basedOn: saved.basedOn },
      );
      return saved;
    });
    return { ok: true, id: row.id, problems };
  } catch (error) {
    return friendly(error);
  }
}

/** A copy of a template, named "… (copy)". */
export async function duplicateInvoiceTemplate(
  ctx: InvoicingContext,
  id: string,
): Promise<InvoicingResult<{ id: string }>> {
  const problem = writeProblem(ctx);
  if (problem) return problem;
  if (!validId(id)) return fail("That template wasn't found.");
  try {
    const row = await inOrg(ctx, async (tx) => {
      const source = await getTemplate(tx, id);
      if (!source) throw new InvoicingError("That template wasn't found.");
      const suffix = " (copy)";
      const copy = await saveTemplate(tx, {
        orgId: ctx.org.id,
        userId: ctx.session.user.id,
        name: `${source.name.slice(0, TEMPLATE_LIMITS.name - suffix.length)}${suffix}`,
        engine: source.engine === "html" ? "html" : "design",
        basedOn: source.basedOn,
        design: source.design as Record<string, unknown> | null,
        html: source.html,
        css: source.css,
      });
      await logged(tx, ctx, "invoicing.template_duplicated", copy.id, { from: id });
      return copy;
    });
    return { ok: true, id: row.id };
  } catch (error) {
    return friendly(error);
  }
}

/**
 * Archives a template (hidden from pickers; documents that use it keep their look) or restores
 * it. Archiving also stops it being the default for any kind of document, which falls back to
 * Classic.
 */
export async function setInvoiceTemplateArchived(
  ctx: InvoicingContext,
  id: string,
  archived: boolean,
): Promise<InvoicingResult> {
  // Putting a template away needs no Pro (it's tidying up after Pro ends); bringing one back does.
  const problem = writeProblem(ctx, "template", { pro: archived ? false : undefined });
  if (problem) return problem;
  if (!validId(id)) return fail("That template wasn't found.");
  try {
    await inOrg(ctx, async (tx) => {
      const row = await getTemplate(tx, id);
      if (!row) throw new InvoicingError("That template wasn't found.");
      await setTemplateArchived(tx, id, archived);
      if (archived) {
        const settings = await getInvoicingSettings(tx);
        const defaults = { ...(settings?.defaultTemplates ?? {}) };
        const kinds = Object.keys(defaults).filter((k) => defaults[k] === id);
        if (kinds.length > 0) {
          for (const k of kinds) delete defaults[k];
          await saveInvoicingSettings(tx, {
            orgId: ctx.org.id,
            userId: ctx.session.user.id,
            patch: { defaultTemplates: defaults },
          });
        }
      }
      await logged(
        tx,
        ctx,
        archived ? "invoicing.template_archived" : "invoicing.template_restored",
        id,
        { name: row.name },
      );
    });
    return { ok: true };
  } catch (error) {
    return friendly(error);
  }
}

/** One template for the designer or HTML editor, or null when it isn't this company's. */
export async function loadInvoiceTemplate(
  ctx: InvoicingContext,
  id: string,
): Promise<TemplateRow | null> {
  if (!validId(id)) return null;
  return inOrg(ctx, (tx) => getTemplate(tx, id));
}

/**
 * Every template the company has made, archived ones too. Listed whatever the plan, so a
 * company that stopped Pro still sees what it kept.
 */
export async function listInvoiceTemplates(ctx: InvoicingContext): Promise<TemplateRow[]> {
  return inOrg(ctx, (tx) => listTemplates(tx, { includeArchived: true }));
}

/** A saved template as the renderer takes it, or null when it can't be read. */
export function renderTemplateOf(row: TemplateRow): RenderTemplate | null {
  if (row.engine === "html") {
    return row.html ? { engine: "html", html: row.html, css: row.css } : null;
  }
  const parsed = parseDesign(row.design);
  return parsed.ok ? { engine: "design", design: parsed.design } : null;
}
