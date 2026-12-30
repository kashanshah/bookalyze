import "server-only";
import { randomBytes } from "node:crypto";
import {
  addDaysToDate,
  BUILTIN_TEMPLATE_NAMES,
  CUSTOM_FIELD_LIMITS,
  type CustomFieldDef,
  can,
  canConvert,
  checkCustomFieldValues,
  checkEarlyDiscount,
  conversionDefaults,
  DEFAULT_QUOTE_VALID_DAYS,
  type DocumentStatus,
  documentKindInfo,
  dueDateFor,
  effectiveEarlyDiscount,
  FREE_PRESET_LIMIT,
  INVOICE_DOCUMENT_KINDS,
  INVOICING_PRO_FEATURES,
  type InvoiceDocumentKind,
  type InvoicingProFeature,
  isBuiltinTemplateName,
  isFirstInvoiceOnly,
  isMarketplaceSource,
  isPaymentTerms,
  LABEL_MAX_LENGTH,
  type LineType,
  lineNaColumns,
  matchTaxRate,
  mergeLabelOverrides,
  parseCustomFieldDefs,
  parseEarlyDiscount,
  parseLabelOverrides,
  payNowTurnedOff,
  printedCustomFields,
  readCustomFieldValues,
  readDocumentEarlyDiscount,
  readDocumentRepeat,
  readSchedule,
  resolveSchedule,
  type ScheduleMilestoneInput,
  statusAfterConversion,
} from "@bookalyze/core";
import {
  addCustomer,
  addDocumentEvent,
  archiveVoidDocuments,
  computeDocumentTotals,
  countPresets,
  createDocument,
  type DocumentLineWrite,
  type DocumentRow,
  type DocumentWrite,
  deleteDraftDocument,
  deletePreset,
  findCustomerByEmail,
  findInvoiceItemsByName,
  freezeDraftTemplate,
  getContact,
  getDocument,
  getDocumentRow,
  getInvoicingCustomer,
  getInvoicingSettings,
  getTemplate,
  InvoicingError,
  issueDocument,
  LedgerError,
  linesWithTotals,
  listDocumentLines,
  listPresets,
  listTaxRates,
  listTemplates,
  recordDocumentPayment,
  removeDocumentPayment,
  saveInvoiceItem,
  saveInvoicingSettings,
  savePreset,
  saveSeries,
  setDocumentArchived,
  setDocumentLineData,
  setDocumentStatus,
  setInvoiceItemArchived,
  setSeriesNextNumber,
  storedTotals,
  type Transaction,
  updateDraftDocument,
  voidDocument,
} from "@bookalyze/db";
import { notFound } from "next/navigation";
import { z } from "zod";
import { nowIn } from "@/lib/dates";
import {
  type DocumentValues,
  defaultTemplateSchema,
  documentInputSchema,
  fieldErrors,
  issueOptionsSchema,
  itemInputSchema,
  paymentInputSchema,
  presetInputSchema,
  quickCustomerSchema,
  seriesInputSchema,
  settingsInputSchema,
  voidInputSchema,
} from "@/lib/validation/invoicing";
import { inOrg } from "./accounting";
import { productEvent } from "./analytics";
import { audit } from "./audit";
import { guardWrites } from "./billing";
import { loadDocumentBrand } from "./brand";
import { env } from "./env";
import { suggestRate } from "./fx";
import { sellerOf } from "./order-invoices";
import { getOrgContext, isOrgAdmin, type OrgContext, type OrgProfile } from "./org";

export type InvoicingContext = OrgContext & { profile: OrgProfile };

/**
 * The context for Invoicing pages, routes and actions: the Invoicing module must be on and the
 * company profile (country, main currency) must exist. 404s otherwise.
 */
export async function getInvoicingContext(slug: string): Promise<InvoicingContext> {
  const ctx = await getOrgContext(slug);
  if (!can(ctx.plan, ctx.enabledModules, "invoicing.documents") || !ctx.profile) notFound();
  await guardWrites(ctx, "invoicing");
  return ctx as InvoicingContext;
}

/** Whether the company has an Invoicing Pro feature (custom templates, no badge…). */
export function hasInvoicingPro(
  ctx: Pick<OrgContext, "plan" | "enabledModules">,
  feature: InvoicingProFeature,
): boolean {
  return can(ctx.plan, ctx.enabledModules, feature);
}

/**
 * Whether "Made with Bookalyze" shows on the company's documents, pages and emails: always
 * without Invoicing Pro; with it, only when the company turned it on (`show_badge`).
 */
export function showsBadge(
  ctx: Pick<OrgContext, "plan" | "enabledModules">,
  settings: { showBadge?: boolean | null } | null | undefined,
): boolean {
  return !hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.noBadge) || settings?.showBadge === true;
}

// ---------------------------------------------------------------------------------------------
// Results

/**
 * Every Invoicing write answers with this: done (with what the screen needs next), or the
 * message to show and the field it's about ("lines.2.unitPrice"), so the editor, the API and the
 * agents can all point at what to fix.
 */
export type InvoicingFail = {
  ok: false;
  message: string;
  errors?: Record<string, string>;
  /** Set when the fix is upgrading to Invoicing Pro. */
  upgradeUrl?: string;
};
export type InvoicingResult<T extends object = object> = ({ ok: true } & T) | InvoicingFail;

/** Where a company upgrades to Invoicing Pro (absolute, so agents can pass it on). */
export function invoicingUpgradeUrl(slug: string): string {
  return new URL(`/o/${slug}/settings/billing?upgrade=invoicing_pro`, env().BETTER_AUTH_URL).href;
}

export function fail(message: string, field?: string): InvoicingFail {
  return { ok: false, message, ...(field ? { errors: { [field]: message } } : {}) };
}

export function invalid(error: z.ZodError): InvoicingFail {
  const errors = fieldErrors(error);
  const first = Object.values(errors)[0];
  return {
    ok: false,
    message: Object.keys(errors).length === 1 && first ? first : "Check the highlighted fields.",
    errors,
  };
}

export function needsPro(ctx: InvoicingContext, what: string, field: string): InvoicingFail {
  const message = `${what} needs Invoicing Pro. Upgrade at ${invoicingUpgradeUrl(ctx.org.slug)}`;
  return {
    ok: false,
    message,
    errors: { [field]: `${what} needs Invoicing Pro.` },
    upgradeUrl: invoicingUpgradeUrl(ctx.org.slug),
  };
}

/** Errors the books and Invoicing raise on purpose become messages; anything else is a bug. */
export function friendly(error: unknown): InvoicingFail {
  if (error instanceof InvoicingError) return fail(error.message, error.field);
  if (error instanceof LedgerError) {
    if (error.code === "period_locked") {
      return fail(
        "The books are closed for that date. Choose a later date, or reopen the period in Settings.",
        "issueDate",
      );
    }
    return fail(error.message);
  }
  throw error;
}

export const gone: InvoicingFail = { ok: false, message: "This document no longer exists." };
export const validId = (id: string) => z.uuid().safeParse(id).success;
export const actor = (ctx: InvoicingContext) => ({
  orgId: ctx.org.id,
  userId: ctx.session.user.id,
  baseCurrency: ctx.profile.baseCurrency,
});
export const today = (ctx: InvoicingContext) => nowIn(ctx.profile.timezone).date;

export async function logged(
  tx: Transaction,
  ctx: InvoicingContext,
  action: string,
  entityId: string,
  after?: Record<string, unknown>,
  before?: Record<string, unknown>,
) {
  await audit(tx, {
    orgId: ctx.org.id,
    actorUserId: ctx.session.user.id,
    action,
    entityType: "invoicing_document",
    entityId,
    after: after ?? null,
    before: before ?? null,
  });
}

// ---------------------------------------------------------------------------------------------
// Drafts

/** Line data without the empty fields, as stored. */
function lineData(data: Record<string, string | null | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(data)) if (v) out[k] = v;
  return out;
}

/** A line's text extras without its N/A columns. */
function textOf(data: { na?: unknown; firstOnly?: unknown } & Record<string, unknown>) {
  const { na: _, firstOnly: _first, ...text } = data;
  return text as Record<string, string | null | undefined>;
}

/** Keeps a line's N/A columns (core `line-na.ts`) beside its text extras. */
function withNa<T extends Record<string, unknown>>(data: T, na: unknown): T & { na?: string[] } {
  const columns = lineNaColumns({ na });
  return columns.length ? { ...data, na: columns } : data;
}

/** Keeps a line's "first invoice only" mark (a repeating invoice's setup fee, say). */
function withFirstOnly<T extends Record<string, unknown>>(
  data: T,
  firstOnly: unknown,
): T & { firstOnly?: true } {
  return firstOnly === true ? { ...data, firstOnly: true } : data;
}

/** A stored line's text extras (SKU, HS code…), without the custom field maps. */
function lineTextData(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const key of ["sku", "hsCode", "origin", "weight"] as const) {
    const v = (raw as Record<string, unknown>)[key];
    if (typeof v === "string" && v) out[key] = v;
  }
  return out;
}

/** Dates the kind needs that the editor left out: the due date from terms, a quote's expiry. */
function fillDates(values: DocumentValues) {
  const info = documentKindInfo(values.kind);
  const terms = values.terms && isPaymentTerms(values.terms) ? values.terms : null;
  return {
    terms: info.hasDueDate ? terms : null,
    dueDate: info.hasDueDate
      ? (values.dueDate ??
        (terms && terms !== "custom" ? dueDateFor(values.issueDate, terms) : null))
      : null,
    expiryDate: info.hasExpiry
      ? (values.expiryDate ?? addDaysToDate(values.issueDate, DEFAULT_QUOTE_VALID_DAYS))
      : null,
  };
}

/** The draft as stored, with totals worked out again here from the lines and tax rates. */
async function draftWrite(
  tx: Transaction,
  values: DocumentValues,
  extra: {
    data?: Record<string, unknown>;
    source?: DocumentWrite["source"];
    relatedDocumentId?: string | null;
  } = {},
): Promise<DocumentWrite> {
  const lines: Omit<DocumentLineWrite, "amount" | "net">[] = values.lines.map((l) => ({
    type: l.type,
    itemId: l.itemId,
    description: l.description,
    quantity: l.quantity,
    unit: l.unit,
    unitPrice: l.unitPrice,
    discount: l.discount,
    taxRateIds: l.taxRateIds,
    accountId: l.accountId,
    data: withFirstOnly(withNa(lineData(textOf(l.data)), l.data.na), l.data.firstOnly),
  }));
  const totals = await computeDocumentTotals(tx, {
    currency: values.currency,
    taxMode: values.taxMode,
    discount: values.discount,
    shipping: values.shipping,
    shippingTaxRateIds: values.shippingTaxRateIds,
    lines: values.lines,
  });
  const exportDetails = values.exportDetails
    ? lineData(values.exportDetails as Record<string, string | null>)
    : null;
  return {
    kind: values.kind,
    contactId: values.contactId,
    currency: values.currency,
    issueDate: values.issueDate,
    ...fillDates(values),
    taxMode: values.taxMode,
    title: values.title,
    reference: values.reference,
    poNumber: values.poNumber,
    notes: values.notes,
    footer: values.footer,
    discount: values.discount,
    shipping: values.shipping,
    shippingTaxRateIds: values.shippingTaxRateIds,
    builtinTemplate: values.builtinTemplate,
    templateId: values.templateId,
    data: {
      ...(extra.data ?? {}),
      shipTo: values.shipTo,
      ...(exportDetails && Object.keys(exportDetails).length ? { export: exportDetails } : {}),
    },
    ...(extra.source ? { source: extra.source } : {}),
    ...(extra.relatedDocumentId !== undefined
      ? { relatedDocumentId: extra.relatedDocumentId }
      : {}),
    ...storedTotals(totals),
    lines: linesWithTotals(lines, totals),
  };
}

/** Two sets of custom field values match when what's filled in is the same. */
function sameFieldValues(a: Record<string, string>, b: Record<string, string>): boolean {
  const filled = (r: Record<string, string>) =>
    Object.entries(r)
      .map(([k, v]) => [k, v.trim()] as const)
      .filter(([, v]) => v)
      .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0));
  return JSON.stringify(filled(a)) === JSON.stringify(filled(b));
}

/** A decimal written the same way: "10.50" and "10.5" match. */
function sameDecimal(a: string, b: string): boolean {
  const norm = (v: string) => {
    const t = v.trim();
    return t.includes(".") ? t.replace(/0+$/, "").replace(/\.$/, "") : t;
  };
  return norm(a) === norm(b);
}

/** The schedule sent matches the one stored (the editor sends back what it loaded). */
function sameSchedule(
  wanted: readonly ScheduleMilestoneInput[],
  stored: readonly ScheduleMilestoneInput[],
): boolean {
  return (
    wanted.length === stored.length &&
    wanted.every((m, i) => {
      const s = stored[i];
      return (
        s !== undefined &&
        m.label.trim() === s.label.trim() &&
        m.kind === s.kind &&
        m.dueDate === s.dueDate &&
        sameDecimal(m.value, s.value)
      );
    })
  );
}

/**
 * The Invoicing Pro parts of a draft: custom field values (the document's and each line's) and a
 * payment schedule. With Pro they're checked against Settings and the total; without it, values
 * already on the draft are kept as they are (the independence rule) and new or changed ones are
 * refused. The editor sends back what it loaded, so a draft saved while on Pro can still be saved
 * after Pro ends.
 */
function applyProExtras(
  ctx: InvoicingContext,
  write: DocumentWrite,
  values: DocumentValues,
  current: Record<string, unknown> | null,
  defs: readonly CustomFieldDef[],
  currentLines: readonly { data: Record<string, unknown> | null }[] = [],
): InvoicingFail | null {
  const data: Record<string, unknown> = { ...(write.data ?? {}) };
  const fieldsPro = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customFields);
  const typedDoc = Object.values(values.customFields).some((v) => v.trim());
  if (fieldsPro) {
    const errors: Record<string, string> = {};
    const doc = checkCustomFieldValues(defs, "document", values.customFields);
    for (const [k, m] of Object.entries(doc.errors)) errors[`customFields.${k}`] = m;
    if (Object.keys(doc.values).length) data.customFieldValues = doc.values;
    else delete data.customFieldValues;
    write.lines.forEach((line, i) => {
      const checked = checkCustomFieldValues(defs, "line", values.lines[i]?.customFields ?? {});
      for (const [k, m] of Object.entries(checked.errors))
        errors[`lines.${i}.customFields.${k}`] = m;
      const lineData = { ...((line.data as Record<string, unknown> | undefined) ?? {}) };
      if (Object.keys(checked.values).length) lineData.customFieldValues = checked.values;
      line.data = lineData;
    });
    const first = Object.values(errors)[0];
    if (first) return { ok: false, message: first, errors };
  } else {
    const storedDoc = readCustomFieldValues(current?.customFieldValues);
    if (typedDoc && !sameFieldValues(values.customFields, storedDoc)) {
      return needsPro(ctx, "Custom fields", "customFields");
    }
    if (current?.customFieldValues) data.customFieldValues = current.customFieldValues;
    const storedLines = currentLines.map((l) => readCustomFieldValues(l.data?.customFieldValues));
    for (const [i, line] of write.lines.entries()) {
      const typed = values.lines[i]?.customFields ?? {};
      if (!Object.values(typed).some((v) => v.trim())) continue;
      const kept = storedLines.find((stored) => sameFieldValues(typed, stored));
      if (!kept) return needsPro(ctx, "Custom fields", "lines");
      line.data = {
        ...((line.data as Record<string, unknown> | undefined) ?? {}),
        customFieldValues: kept,
      };
    }
  }

  const info = documentKindInfo(values.kind);
  const schedulesPro = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.schedules);
  let wanted: ScheduleMilestoneInput[] = values.schedule;
  if (!schedulesPro) {
    const stored = readSchedule(current?.schedule);
    if (wanted.length && !sameSchedule(wanted, stored)) {
      return needsPro(ctx, "A payment schedule", "schedule");
    }
    wanted = stored;
  }
  if (wanted.length && !info.payable) {
    return fail("Only documents the customer pays can have a payment schedule.", "schedule");
  }
  if (wanted.length) {
    const resolved = resolveSchedule({
      total: String(write.total ?? "0"),
      currency: values.currency,
      milestones: wanted,
      issueDate: values.issueDate,
    });
    if (!resolved.ok) {
      if (!schedulesPro) delete data.schedule;
      else return fail(resolved.message, resolved.field ?? "schedule");
    } else data.schedule = resolved.milestones;
  } else delete data.schedule;
  const earlyProblem = applyEarlyDiscount(ctx, data, values, info.payable);
  if (earlyProblem) return earlyProblem;
  // Pay now is on unless turned off here (core `payNowTurnedOff`).
  if (info.payable && !values.payNow) data.payNow = false;
  else delete data.payNow;
  // "Repeat this invoice": kept on the draft, acted on when it's issued.
  if (values.kind === "invoice" && values.repeat) data.repeat = values.repeat;
  else delete data.repeat;
  write.data = data;
  return null;
}

/**
 * A draft's early-payment discount (`data.earlyDiscount`): its own terms, `{ off: true }`, or
 * nothing (the company's default applies when it's issued). Without Invoicing Pro, what's on the
 * draft stays as it is and new or changed terms are refused.
 */
function applyEarlyDiscount(
  ctx: InvoicingContext,
  data: Record<string, unknown>,
  values: DocumentValues,
  payable: boolean,
): InvoicingFail | null {
  const wanted = values.earlyDiscount;
  const pro = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.earlyDiscounts);
  if (!pro) {
    const stored = readDocumentEarlyDiscount(data);
    const unchanged =
      stored !== null &&
      stored !== "off" &&
      sameDecimal(wanted.percent, stored.percent) &&
      Number(wanted.days) === stored.days;
    if (wanted.mode === "custom" && !unchanged) {
      return needsPro(ctx, "An early-payment discount", "earlyDiscount");
    }
    return null;
  }
  if (!payable || wanted.mode === "default") {
    delete data.earlyDiscount;
    return null;
  }
  if (wanted.mode === "off") {
    data.earlyDiscount = { off: true };
    return null;
  }
  const checked = checkEarlyDiscount({ percent: wanted.percent, days: wanted.days });
  if (!checked.ok) {
    return {
      ok: false,
      message: checked.message,
      errors: { [`earlyDiscount.${checked.field}`]: checked.message },
    };
  }
  data.earlyDiscount = checked.terms;
  return null;
}

/**
 * A draft made by Bookalyze rather than typed (a recurring run, a copy) without the Pro parts the
 * company no longer has: a custom template, custom field values, a payment schedule and its own
 * early-payment terms. Saving them would be refused, and the run would fail every time.
 */
export function withoutLapsedPro(ctx: InvoicingContext, values: DocumentValues): DocumentValues {
  const has = (f: InvoicingProFeature) => hasInvoicingPro(ctx, f);
  const fields = has(INVOICING_PRO_FEATURES.customFields);
  return {
    ...values,
    templateId: has(INVOICING_PRO_FEATURES.customTemplates) ? values.templateId : null,
    customFields: fields ? values.customFields : {},
    schedule: has(INVOICING_PRO_FEATURES.schedules) ? values.schedule : [],
    earlyDiscount:
      has(INVOICING_PRO_FEATURES.earlyDiscounts) || values.earlyDiscount.mode !== "custom"
        ? values.earlyDiscount
        : { mode: "default", percent: "", days: "" },
    lines: values.lines.map((l) => (fields ? l : { ...l, customFields: {} })),
  };
}

/**
 * A copy's Pro parts (Duplicate, Convert): custom field values carried over (those Settings still
 * accepts) and Pay now as the source had it, or dropped when Pro has ended.
 */
async function applyCopiedExtras(
  tx: Transaction,
  ctx: InvoicingContext,
  write: DocumentWrite,
  values: DocumentValues,
): Promise<void> {
  const settings = await getInvoicingSettings(tx);
  const defs = parseCustomFieldDefs(settings?.customFields);
  const kept = withoutLapsedPro(ctx, values);
  const clean: DocumentValues = {
    ...kept,
    customFields: checkCustomFieldValues(defs, "document", kept.customFields).values,
    lines: kept.lines.map((l) => ({
      ...l,
      customFields: checkCustomFieldValues(defs, "line", l.customFields).values,
    })),
  };
  const problem = applyProExtras(ctx, write, clean, null, defs);
  if (problem) throw new ProblemError(problem);
}

/** A custom template on free invoicing is refused, with the upgrade link. */
function templateProblem(ctx: InvoicingContext, templateId: string | null): InvoicingFail | null {
  if (templateId && !hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customTemplates)) {
    return needsPro(ctx, "A custom template", "templateId");
  }
  return null;
}

/**
 * Creates a draft, or saves changes to one (`id`). Totals are worked out again from the lines;
 * the editor's figures are only a preview.
 */
export async function saveDocumentDraft(
  ctx: InvoicingContext,
  input: unknown,
  id?: string,
  options: {
    source?: DocumentWrite["source"];
    recurringProfileId?: string | null;
    relatedDocumentId?: string | null;
    data?: Record<string, unknown>;
  } = {},
): Promise<InvoicingResult<{ id: string }>> {
  if (id !== undefined && !validId(id)) return gone;
  const parsed = documentInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const values = parsed.data;
  try {
    const row = await inOrg(ctx, async (tx) => {
      if (values.contactId && !(await getContact(tx, values.contactId))) {
        throw new InvoicingError("That customer wasn't found. Choose another.", "contactId");
      }
      if (values.templateId && !(await getTemplate(tx, values.templateId))) {
        throw new InvoicingError("That template wasn't found.", "templateId");
      }
      const current = id ? await getDocumentRow(tx, id) : null;
      if (id && !current) throw new InvoicingError("This document no longer exists.");
      // A custom template already on the draft stays after Pro ends (it prints a built-in one
      // until Pro is back); choosing one needs Pro.
      const proProblem =
        values.templateId && values.templateId === current?.templateId
          ? null
          : templateProblem(ctx, values.templateId);
      if (proProblem) throw new ProblemError(proProblem);
      const settings = await getInvoicingSettings(tx);
      const currentLines =
        id && !hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customFields)
          ? await listDocumentLines(tx, id)
          : [];
      const write = await draftWrite(tx, values, {
        data: { ...(current?.data ?? {}), ...(options.data ?? {}) },
        ...(options.source ? { source: options.source } : {}),
        ...(options.relatedDocumentId !== undefined
          ? { relatedDocumentId: options.relatedDocumentId }
          : {}),
      });
      if (options.recurringProfileId !== undefined) {
        write.recurringProfileId = options.recurringProfileId;
      }
      const extrasProblem = applyProExtras(
        ctx,
        write,
        values,
        current?.data ?? null,
        parseCustomFieldDefs(settings?.customFields),
        currentLines,
      );
      if (extrasProblem) throw new ProblemError(extrasProblem);
      const saved = id
        ? await updateDraftDocument(tx, { ...actor(ctx), id, document: write })
        : await createDocument(tx, { ...actor(ctx), document: write });
      await logged(
        tx,
        ctx,
        id ? "invoicing.document_updated" : "invoicing.document_created",
        saved.id,
        {
          kind: saved.kind,
          contactId: saved.contactId,
          currency: saved.currency,
          total: saved.total,
          lines: write.lines.length,
        },
      );
      return saved;
    });
    if (!id) productEvent(ctx, "document_created", { kind: row.kind, source: row.source });
    return { ok: true, id: row.id };
  } catch (error) {
    if (error instanceof ProblemError) return error.problem;
    return friendly(error);
  }
}

/** Carries a ready-made answer out of a transaction (and rolls it back). */
class ProblemError extends Error {
  constructor(readonly problem: InvoicingFail) {
    super(problem.message);
  }
}

/** Deletes a draft (issued documents are voided instead). */
export async function deleteDocumentDraft(
  ctx: InvoicingContext,
  id: string,
): Promise<InvoicingResult> {
  if (!validId(id)) return gone;
  try {
    await inOrg(ctx, async (tx) => {
      const doc = await getDocumentRow(tx, id);
      if (!doc) throw new InvoicingError("This document no longer exists.");
      await deleteDraftDocument(tx, id);
      await logged(tx, ctx, "invoicing.document_deleted", id, undefined, {
        kind: doc.kind,
        contactId: doc.contactId,
        total: doc.total,
      });
    });
    return { ok: true };
  } catch (error) {
    return friendly(error);
  }
}

// ---------------------------------------------------------------------------------------------
// Issuing

/**
 * Freezes each line's printed custom fields at issue (`data.customFields`), so later changes to
 * the field definitions don't change an issued document.
 */
async function freezeLineCustomFields(
  tx: Transaction,
  documentId: string,
  defs: readonly CustomFieldDef[],
): Promise<void> {
  if (!defs.some((d) => d.on === "line")) return;
  const lines = await listDocumentLines(tx, documentId);
  for (const line of lines) {
    const printed = printedCustomFields(
      defs,
      "line",
      readCustomFieldValues(line.data?.customFieldValues),
    );
    if (printed.length) {
      await setDocumentLineData(tx, line.id, { ...(line.data ?? {}), customFields: printed });
    }
  }
}

/** The template a draft prints with: its own, the customer's, the kind's default, or Classic. */
function frozenTemplate(
  doc: Pick<DocumentRow, "kind" | "builtinTemplate" | "templateId">,
  defaults: Record<string, string> | null | undefined,
  pro: boolean,
  customer?: { builtinTemplate: string | null; templateId: string | null } | null,
): { builtinTemplate: string | null; templateId: string | null } {
  // Without Pro a custom template on the draft is passed over, as the preview does.
  if (doc.templateId && pro) return { builtinTemplate: null, templateId: doc.templateId };
  if (doc.builtinTemplate) return { builtinTemplate: doc.builtinTemplate, templateId: null };
  // The customer's own template (Invoicing Pro) comes before the company's default for the kind.
  if (customer?.templateId && pro)
    return { builtinTemplate: null, templateId: customer.templateId };
  if (pro && customer?.builtinTemplate && isBuiltinTemplateName(customer.builtinTemplate)) {
    return { builtinTemplate: customer.builtinTemplate, templateId: null };
  }
  const preferred = defaults?.[doc.kind] ?? null;
  if (preferred && isBuiltinTemplateName(preferred)) {
    return { builtinTemplate: preferred, templateId: null };
  }
  if (preferred && pro && validId(preferred))
    return { builtinTemplate: null, templateId: preferred };
  return { builtinTemplate: "classic", templateId: null };
}

/** The exchange rate on a date: the one given, else the day's published rate. */
async function rateFor(
  ctx: InvoicingContext,
  currency: string,
  date: string,
  given: string | null,
  field = "fxRate",
): Promise<InvoicingResult<{ rate: string }>> {
  if (currency === ctx.profile.baseCurrency) return { ok: true, rate: "1" };
  if (given) return { ok: true, rate: given };
  const suggested = await suggestRate(ctx.profile.baseCurrency, currency, date);
  if (!suggested) {
    return fail(
      `There's no published ${currency} rate for ${date}. Enter how many ${ctx.profile.baseCurrency} one ${currency} was worth.`,
      field,
    );
  }
  return { ok: true, rate: suggested.rate };
}

/**
 * The early-payment discount a document is issued with: its own terms, else the company's
 * default (with Invoicing Pro), frozen so later changes to Settings don't touch it. Only for
 * kinds the customer pays.
 */
function frozenEarlyDiscount(
  ctx: InvoicingContext,
  head: { kind: string; data: Record<string, unknown> },
  companyDefault: unknown,
): { earlyDiscount?: unknown } {
  if (!documentKindInfo(head.kind as InvoiceDocumentKind).payable) return {};
  const own = readDocumentEarlyDiscount(head.data);
  const pro = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.earlyDiscounts);
  const terms = effectiveEarlyDiscount(own, pro ? parseEarlyDiscount(companyDefault) : null);
  return { earlyDiscount: terms ?? { off: true } };
}

/** What issuing did with the invoice's "Repeat this invoice". */
export type RepeatOutcome =
  | { ok: true; id: string; collection: "invoice" | "subscription"; nextOn: string | null }
  | { ok: false; message: string };

/**
 * Issues a draft: numbers it, freezes what it prints (the company, the customer, the brand, the
 * template), posts it to the books when its kind does, and records it. A sales receipt is paid at
 * once into `paidInto`. The PDF is printed and stored the first time someone opens it.
 */
export async function issueDocumentNow(
  ctx: InvoicingContext,
  id: string,
  input: unknown = {},
): Promise<
  InvoicingResult<{
    numberText: string;
    journalEntryId: string | null;
    /** The schedule its "Repeat this invoice" made (or why it couldn't). */
    repeat?: RepeatOutcome | null;
  }>
> {
  if (!validId(id)) return gone;
  const parsed = issueOptionsSchema.safeParse(input ?? {});
  if (!parsed.success) return invalid(parsed.error);
  const head = await inOrg(ctx, (tx) => getDocumentRow(tx, id));
  if (!head) return gone;
  if (head.status !== "draft") return fail("This document is already issued.");
  const rate = await rateFor(ctx, head.currency, head.issueDate, parsed.data.fxRate);
  if (!rate.ok) return rate;
  const pro = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customTemplates);
  const fieldsPro = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customFields);
  try {
    const result = await inOrg(ctx, async (tx) => {
      const [settings, sellerInfo, brand, contact] = await Promise.all([
        getInvoicingSettings(tx),
        sellerOf(tx, ctx.profile),
        loadDocumentBrand(tx),
        head.contactId ? getContact(tx, head.contactId) : Promise.resolve(null),
      ]);
      const customerTemplate = head.contactId
        ? await getInvoicingCustomer(tx, head.contactId)
        : null;
      await freezeDraftTemplate(
        tx,
        id,
        frozenTemplate(head, settings?.defaultTemplates, pro, customerTemplate),
      );
      // Without Pro nothing custom prints, as in the preview (the independence rule).
      const defs = fieldsPro ? parseCustomFieldDefs(settings?.customFields) : [];
      const customerRow = head.contactId ? await getInvoicingCustomer(tx, head.contactId) : null;
      const docValues = readCustomFieldValues(head.data.customFieldValues);
      const customerValues = readCustomFieldValues(customerRow?.customFields);
      const printedDoc = printedCustomFields(defs, "document", docValues);
      const printedCustomer = printedCustomFields(defs, "customer", customerValues);
      await freezeLineCustomFields(tx, id, defs);
      // "Repeat this invoice" is the draft's intent, acted on below; once issued, the invoice
      // prints its period only if the subscription really starts (`data.subscription`).
      const { repeat: _repeat, ...headData } = head.data as Record<string, unknown>;
      const data: Record<string, unknown> = {
        ...headData,
        ...(printedDoc.length ? { customFields: printedDoc } : {}),
        ...(printedCustomer.length ? { customerFields: printedCustomer } : {}),
        seller: {
          legalName: sellerInfo.seller.legalName,
          tradeName: sellerInfo.seller.tradeName,
          address: sellerInfo.seller.address,
          email: settings?.sellerEmail ?? null,
          phone: settings?.sellerPhone ?? null,
          website: settings?.sellerWebsite ?? null,
          taxNumber: sellerInfo.seller.taxNumber,
          tradeLicense: sellerInfo.seller.tradeLicense,
          countryCode: ctx.profile.countryCode,
          registered: sellerInfo.seller.registered,
        },
        customer: contact
          ? {
              name: contact.name,
              contactName: contact.contactName,
              email: contact.email,
              phone: contact.phone,
              taxNumber: contact.taxNumber,
              address: contact.address,
            }
          : null,
        brand: {
          accentColor: brand.accentColor,
          footer: brand.footer,
          nameArabic: brand.nameArabic,
        },
        ...frozenEarlyDiscount(ctx, head, settings?.earlyDiscount),
        // Renamed labels as they are now, so later changes (or Pro ending) don't reword it.
        labels: fieldsPro ? mergeLabelOverrides(settings?.labels, customerRow?.labels) : {},
      };
      const issued = await issueDocument(tx, {
        ...actor(ctx),
        documentId: id,
        data,
        fxRate: rate.rate,
        shareToken: randomBytes(24).toString("base64url"),
        paidInto: parsed.data.paidInto,
      });
      await logged(tx, ctx, "invoicing.document_issued", id, {
        kind: issued.document.kind,
        number: issued.document.numberText,
        total: issued.document.total,
        currency: issued.document.currency,
        fxRate: rate.rate,
        journalEntryId: issued.journalEntryId,
        creditApplied: issued.creditApplied,
      });
      return issued;
    });
    productEvent(ctx, "document_issued", {
      kind: result.document.kind,
      source: result.document.source,
      template: head.templateId ? "custom" : (head.builtinTemplate ?? "default"),
    });
    // "Repeat this invoice": the schedule starts now, with this invoice as its first, before
    // anything is emailed (so the email already asks the customer to subscribe).
    const repeat =
      result.document.kind === "invoice" && !head.recurringProfileId
        ? readDocumentRepeat(head.data)
        : null;
    const started = repeat
      ? await (await import("./invoicing-send")).startScheduleFromIssued(ctx, id, repeat)
      : null;
    return {
      ok: true,
      numberText: result.document.numberText ?? "",
      journalEntryId: result.journalEntryId,
      repeat: started,
    };
  } catch (error) {
    return friendly(error);
  }
}

// ---------------------------------------------------------------------------------------------
// After issuing

/** Records money received against an open document. */
export async function recordPayment(
  ctx: InvoicingContext,
  id: string,
  input: unknown,
): Promise<InvoicingResult<{ status: string }>> {
  if (!validId(id)) return gone;
  const parsed = paymentInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const head = await inOrg(ctx, (tx) => getDocumentRow(tx, id));
  if (!head) return gone;
  const rate = await rateFor(ctx, head.currency, parsed.data.paidOn, parsed.data.fxRate);
  if (!rate.ok) return rate;
  try {
    const status = await inOrg(ctx, async (tx) => {
      await recordDocumentPayment(tx, {
        ...actor(ctx),
        documentId: id,
        amount: parsed.data.amount,
        paidOn: parsed.data.paidOn,
        method: parsed.data.method,
        accountId: parsed.data.accountId,
        fxRate: rate.rate,
        reference: parsed.data.reference,
        notes: parsed.data.notes,
      });
      const after = await getDocumentRow(tx, id);
      await logged(tx, ctx, "invoicing.payment_recorded", id, {
        amount: parsed.data.amount,
        paidOn: parsed.data.paidOn,
        method: parsed.data.method,
        accountId: parsed.data.accountId,
        fxRate: rate.rate,
        status: after?.status,
      });
      return after?.status ?? head.status;
    });
    productEvent(ctx, "invoice_payment_recorded", {
      kind: head.kind,
      method: parsed.data.method,
      status,
    });
    return { ok: true, status };
  } catch (error) {
    if (error instanceof LedgerError && error.code === "period_locked") {
      return fail("The books are closed for that date. Choose a later payment date.", "paidOn");
    }
    return friendly(error);
  }
}

/** Removes a payment (its entry is reversed) and moves the document's status back. */
export async function removePayment(
  ctx: InvoicingContext,
  documentId: string,
  paymentId: string,
): Promise<InvoicingResult> {
  if (!validId(documentId) || !validId(paymentId)) return gone;
  try {
    await inOrg(ctx, async (tx) => {
      const doc = await getDocument(tx, documentId);
      const payment = doc?.payments.find((p) => p.id === paymentId);
      if (!payment) throw new InvoicingError("That payment wasn't found.");
      await removeDocumentPayment(tx, { ...actor(ctx), paymentId });
      await logged(tx, ctx, "invoicing.payment_removed", documentId, undefined, {
        paymentId,
        amount: payment.amount,
        paidOn: payment.paidOn,
      });
    });
    return { ok: true };
  } catch (error) {
    return friendly(error);
  }
}

/** Voids an issued document, reversing what it and its payments posted. */
export async function voidDocumentNow(
  ctx: InvoicingContext,
  id: string,
  input: unknown,
): Promise<InvoicingResult> {
  if (!validId(id)) return gone;
  const parsed = voidInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    await inOrg(ctx, async (tx) => {
      const doc = await voidDocument(tx, {
        ...actor(ctx),
        documentId: id,
        reason: parsed.data.reason,
      });
      await logged(tx, ctx, "invoicing.document_voided", id, {
        number: doc.numberText,
        reason: parsed.data.reason,
      });
    });
    return { ok: true };
  } catch (error) {
    return friendly(error);
  }
}

/**
 * Archives a void document (it leaves the lists; nothing else changes), or brings it back.
 */
export async function archiveDocumentNow(
  ctx: InvoicingContext,
  id: string,
  archived: boolean,
): Promise<InvoicingResult> {
  if (!validId(id)) return gone;
  if (typeof archived !== "boolean") return fail("Choose archive or restore.");
  try {
    await inOrg(ctx, async (tx) => {
      const changed = await setDocumentArchived(tx, { ...actor(ctx), id, archived });
      if (!changed) return;
      const doc = await getDocumentRow(tx, id);
      await logged(
        tx,
        ctx,
        archived ? "invoicing.document_archived" : "invoicing.document_unarchived",
        id,
        { number: doc?.numberText ?? null },
      );
    });
    return { ok: true };
  } catch (error) {
    return friendly(error);
  }
}

/** Archives every void document of these kinds still in the lists. */
export async function archiveAllVoidNow(
  ctx: InvoicingContext,
  kinds: InvoiceDocumentKind[],
): Promise<InvoicingResult<{ count: number }>> {
  const valid = kinds.filter((k) => (INVOICE_DOCUMENT_KINDS as readonly string[]).includes(k));
  if (valid.length === 0) return fail("Choose which documents to archive.");
  try {
    const ids = await inOrg(ctx, async (tx) => {
      const ids = await archiveVoidDocuments(tx, { ...actor(ctx), kinds: valid });
      if (ids.length) {
        await audit(tx, {
          orgId: ctx.org.id,
          actorUserId: actor(ctx).userId,
          action: "invoicing.void_documents_archived",
          entityType: "document",
          after: { kinds: valid, count: ids.length },
        });
      }
      return ids;
    });
    return { ok: true, count: ids.length };
  } catch (error) {
    return friendly(error);
  }
}

/** Marks an issued document as sent by hand (emailed from elsewhere, handed over, posted). */
export async function markDocumentSent(
  ctx: InvoicingContext,
  id: string,
): Promise<InvoicingResult> {
  if (!validId(id)) return gone;
  try {
    await inOrg(ctx, async (tx) => {
      const doc = await getDocumentRow(tx, id);
      if (!doc) throw new InvoicingError("This document no longer exists.");
      if (doc.status === "draft") throw new InvoicingError("Issue it first, then send it.");
      if (doc.status === "void") throw new InvoicingError("A void document can't be sent.");
      const now = new Date();
      await setDocumentStatus(tx, id, {
        sentAt: doc.sentAt ?? now,
        ...(doc.status === "issued" ? { status: "sent" } : {}),
        updatedBy: ctx.session.user.id,
      });
      await addDocumentEvent(tx, {
        orgId: ctx.org.id,
        documentId: id,
        type: "sent",
        userId: ctx.session.user.id,
        data: { how: "manual" },
      });
      await logged(tx, ctx, "invoicing.document_marked_sent", id, { number: doc.numberText });
    });
    return { ok: true };
  } catch (error) {
    return friendly(error);
  }
}

/** A quote the customer said yes or no to. */
export async function answerQuote(
  ctx: InvoicingContext,
  id: string,
  answer: "accepted" | "declined",
): Promise<InvoicingResult> {
  if (!validId(id)) return gone;
  try {
    await inOrg(ctx, async (tx) => {
      const doc = await getDocumentRow(tx, id);
      if (!doc) throw new InvoicingError("This document no longer exists.");
      if (doc.kind !== "quote")
        throw new InvoicingError("Only a quote can be accepted or declined.");
      if (!["issued", "sent", "viewed"].includes(doc.status)) {
        throw new InvoicingError("This quote has already been answered.");
      }
      await setDocumentStatus(tx, id, { status: answer, updatedBy: ctx.session.user.id });
      await addDocumentEvent(tx, {
        orgId: ctx.org.id,
        documentId: id,
        type: answer,
        userId: ctx.session.user.id,
      });
      await logged(tx, ctx, `invoicing.quote_${answer}`, id, { number: doc.numberText });
    });
    return { ok: true };
  } catch (error) {
    return friendly(error);
  }
}

/** The values of an existing document as a new draft of `kind`, dated today. */
export async function copyOf(
  tx: Transaction,
  ctx: InvoicingContext,
  sourceId: string,
  kind: InvoiceDocumentKind | null,
): Promise<{ values: DocumentValues; source: DocumentRow } | null> {
  const doc = await getDocument(tx, sourceId);
  if (!doc) return null;
  // A marketplace order's invoice has no lines of its own and must never lead to a posting
  // (a credit note on it would reverse a sale its settlement booked).
  if (isMarketplaceSource(doc.source)) {
    throw new InvoicingError(
      "This invoice is for a marketplace order. Correct it from the order instead.",
    );
  }
  const to = kind ?? (doc.kind as InvoiceDocumentKind);
  const settings = await getInvoicingSettings(tx);
  const dates = conversionDefaults({
    to,
    today: today(ctx),
    terms: doc.terms,
    defaultTerms: settings?.defaultTerms ?? "net_30",
  });
  const lines =
    dates.lineTypes === "all"
      ? doc.lines
      : doc.lines.filter((l) => (dates.lineTypes as readonly string[]).includes(l.type));
  const data = (doc.data ?? {}) as Record<string, unknown>;
  const values: DocumentValues = {
    kind: to,
    contactId: doc.contactId,
    currency: doc.currency,
    issueDate: dates.issueDate,
    terms: dates.terms && isPaymentTerms(dates.terms) ? dates.terms : null,
    dueDate: dates.dueDate,
    expiryDate: dates.expiryDate,
    taxMode: doc.taxMode === "inclusive" ? "inclusive" : "exclusive",
    title: null,
    reference: doc.reference,
    poNumber: doc.poNumber,
    notes: doc.notes,
    footer: doc.footer,
    discount: dates.keepMoneyExtras ? doc.discount : null,
    shipping: dates.keepMoneyExtras ? doc.shipping : null,
    shippingTaxRateIds: dates.keepMoneyExtras ? doc.shippingTaxRateIds : [],
    shipTo: (data.shipTo as DocumentValues["shipTo"]) ?? null,
    exportDetails: (data.export as DocumentValues["exportDetails"]) ?? null,
    builtinTemplate: kind ? null : (doc.builtinTemplate as DocumentValues["builtinTemplate"]),
    templateId: kind ? null : doc.templateId,
    customFields: readCustomFieldValues(data.customFieldValues),
    schedule: [],
    earlyDiscount: { mode: "default", percent: "", days: "" },
    // A copy keeps its source's choice about Pay now.
    payNow: !payNowTurnedOff(data),
    // A copy never repeats on its own.
    repeat: null,
    lines: lines.map((l) => ({
      type: l.type as LineType,
      itemId: l.itemId,
      description: l.description,
      quantity: String(l.quantity),
      unit: l.unit,
      unitPrice: String(l.unitPrice),
      discount: l.discount,
      taxRateIds: l.taxRateIds,
      accountId: l.accountId,
      customFields: readCustomFieldValues(
        (l.data as Record<string, unknown> | null)?.customFieldValues,
      ),
      data: {
        ...lineTextData(l.data),
        na: lineNaColumns(l.data),
        ...(isFirstInvoiceOnly(l.data) ? { firstOnly: true } : {}),
      },
    })),
  };
  return { values, source: doc };
}

/** A new draft copying a document (same kind, dated today). */
export async function duplicateDocument(
  ctx: InvoicingContext,
  id: string,
): Promise<InvoicingResult<{ id: string }>> {
  if (!validId(id)) return gone;
  try {
    const created = await inOrg(ctx, async (tx) => {
      const copy = await copyOf(tx, ctx, id, null);
      if (!copy) throw new InvoicingError("This document no longer exists.");
      copy.values = withoutLapsedPro(ctx, copy.values);
      const write = await draftWrite(tx, copy.values, { data: {} }).catch((error) => {
        // An archived tax rate on the old document: copy without it rather than fail.
        if (error instanceof InvoicingError) {
          throw new InvoicingError(
            "A tax rate on this document isn't available any more. Create the copy by hand.",
          );
        }
        throw error;
      });
      await applyCopiedExtras(tx, ctx, write, copy.values);
      const row = await createDocument(tx, { ...actor(ctx), document: write });
      await logged(tx, ctx, "invoicing.document_duplicated", row.id, {
        from: copy.source.numberText ?? copy.source.id,
        kind: row.kind,
      });
      return row;
    });
    return { ok: true, id: created.id };
  } catch (error) {
    if (error instanceof ProblemError) return error.problem;
    return friendly(error);
  }
}

/**
 * Turns a document into another kind (`canConvert`): a quote into an invoice, an invoice into a
 * credit note. The new one is a draft linked to the original; a quote becomes accepted.
 */
export async function convertDocument(
  ctx: InvoicingContext,
  id: string,
  to: string,
): Promise<InvoicingResult<{ id: string }>> {
  if (!validId(id)) return gone;
  const kind = z.enum(documentKinds()).safeParse(to);
  if (!kind.success) return fail("Choose what to turn it into.", "to");
  try {
    const created = await inOrg(ctx, async (tx) => {
      const head = await getDocumentRow(tx, id);
      if (!head) throw new InvoicingError("This document no longer exists.");
      const from = head.kind as InvoiceDocumentKind;
      if (!canConvert(from, kind.data)) {
        throw new InvoicingError(
          `A ${documentKindInfo(from).label.toLowerCase()} can't become a ${documentKindInfo(kind.data).label.toLowerCase()}.`,
          "to",
        );
      }
      if (head.status === "draft" || head.status === "void") {
        throw new InvoicingError("Issue it first; drafts and void documents can't be converted.");
      }
      const copy = await copyOf(tx, ctx, id, kind.data);
      if (!copy) throw new InvoicingError("This document no longer exists.");
      const write = await draftWrite(tx, copy.values, {
        data: {},
        source: "converted",
        relatedDocumentId: id,
      });
      await applyCopiedExtras(tx, ctx, write, copy.values);
      const row = await createDocument(tx, { ...actor(ctx), document: write });
      const next = statusAfterConversion(from, kind.data);
      const status = head.status as DocumentStatus;
      if (next && ["issued", "sent", "viewed", "accepted"].includes(status)) {
        await setDocumentStatus(tx, id, { status: next, updatedBy: ctx.session.user.id });
      }
      await addDocumentEvent(tx, {
        orgId: ctx.org.id,
        documentId: id,
        type: "converted",
        userId: ctx.session.user.id,
        data: { to: kind.data, documentId: row.id },
      });
      await logged(tx, ctx, "invoicing.document_converted", row.id, {
        from: head.numberText,
        to: kind.data,
      });
      return row;
    });
    return { ok: true, id: created.id };
  } catch (error) {
    if (error instanceof ProblemError) return error.problem;
    return friendly(error);
  }
}

function documentKinds() {
  return [
    "invoice",
    "quote",
    "proforma",
    "credit_note",
    "debit_note",
    "sales_receipt",
    "delivery_note",
    "commercial_invoice",
    "deposit_invoice",
  ] as const satisfies readonly InvoiceDocumentKind[];
}

// ---------------------------------------------------------------------------------------------
// Customers, items, presets

/** Adds a customer from the editor (or finds the one with that name). */
export async function quickAddCustomer(
  ctx: InvoicingContext,
  input: unknown,
): Promise<InvoicingResult<{ id: string; name: string; created: boolean }>> {
  const parsed = quickCustomerSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const row = await inOrg(ctx, async (tx) => {
      const saved = await addCustomer(tx, { ...actor(ctx), ...parsed.data });
      if (saved.created) {
        await audit(tx, {
          orgId: ctx.org.id,
          actorUserId: ctx.session.user.id,
          action: "contact.created",
          entityType: "contact",
          entityId: saved.id,
          after: { name: saved.name, type: "customer", from: "invoicing" },
        });
      }
      return saved;
    });
    return { ok: true, ...row };
  } catch (error) {
    return friendly(error);
  }
}

/** Saves an item to the catalog, or changes one (`id`). */
export async function saveItem(
  ctx: InvoicingContext,
  input: unknown,
  id?: string | null,
): Promise<InvoicingResult<{ id: string; name: string }>> {
  if (id && !validId(id)) return fail("That item wasn't found.");
  const parsed = itemInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const row = await inOrg(ctx, async (tx) => {
      const saved = await saveInvoiceItem(tx, { ...actor(ctx), id: id ?? null, item: parsed.data });
      await audit(tx, {
        orgId: ctx.org.id,
        actorUserId: ctx.session.user.id,
        action: id ? "invoicing.item_updated" : "invoicing.item_created",
        entityType: "invoice_item",
        entityId: saved.id,
        after: { name: saved.name, unitPrice: saved.unitPrice, kind: saved.kind },
      });
      return saved;
    });
    return { ok: true, id: row.id, name: row.name };
  } catch (error) {
    return friendly(error);
  }
}

export async function archiveItem(
  ctx: InvoicingContext,
  id: string,
  archived: boolean,
): Promise<InvoicingResult> {
  if (!validId(id)) return fail("That item wasn't found.");
  await inOrg(ctx, async (tx) => {
    await setInvoiceItemArchived(tx, id, archived);
    await audit(tx, {
      orgId: ctx.org.id,
      actorUserId: ctx.session.user.id,
      action: archived ? "invoicing.item_archived" : "invoicing.item_restored",
      entityType: "invoice_item",
      entityId: id,
    });
  });
  return { ok: true };
}

/** Saves the editor's current settings as a preset. Free invoicing keeps three. */
export async function savePresetFor(
  ctx: InvoicingContext,
  input: unknown,
  id?: string | null,
): Promise<InvoicingResult<{ id: string }>> {
  if (id && !validId(id)) return fail("That preset wasn't found.");
  const parsed = presetInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const unlimited = hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.unlimitedPresets);
  if (parsed.data.data.templateId) {
    const proProblem = templateProblem(ctx, parsed.data.data.templateId);
    if (proProblem) return proProblem;
  }
  try {
    const row = await inOrg(ctx, async (tx) => {
      if (!id && !unlimited && (await countPresets(tx)) >= FREE_PRESET_LIMIT) {
        return null;
      }
      const saved = await savePreset(tx, {
        ...actor(ctx),
        id: id ?? null,
        name: parsed.data.name,
        kind: parsed.data.kind,
        data: parsed.data.data as Record<string, unknown>,
      });
      await audit(tx, {
        orgId: ctx.org.id,
        actorUserId: ctx.session.user.id,
        action: id ? "invoicing.preset_updated" : "invoicing.preset_created",
        entityType: "document_preset",
        entityId: saved.id,
        after: { name: saved.name, kind: saved.kind },
      });
      return saved;
    });
    if (!row) {
      return needsPro(ctx, `Keeping more than ${FREE_PRESET_LIMIT} presets`, "name");
    }
    return { ok: true, id: row.id };
  } catch (error) {
    return friendly(error);
  }
}

export async function removePreset(ctx: InvoicingContext, id: string): Promise<InvoicingResult> {
  if (!validId(id)) return fail("That preset wasn't found.");
  await inOrg(ctx, async (tx) => {
    await deletePreset(tx, id);
    await audit(tx, {
      orgId: ctx.org.id,
      actorUserId: ctx.session.user.id,
      action: "invoicing.preset_deleted",
      entityType: "document_preset",
      entityId: id,
    });
  });
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// Settings (admins)

const adminsOnly: InvoicingFail = {
  ok: false,
  message: "Only the company's owners and admins can change invoicing settings.",
};

async function settingsWrite(
  ctx: InvoicingContext,
  action: string,
  after: Record<string, unknown>,
  write: (tx: Transaction) => Promise<void>,
): Promise<InvoicingResult> {
  if (!isOrgAdmin(ctx)) return adminsOnly;
  try {
    await inOrg(ctx, async (tx) => {
      await write(tx);
      await audit(tx, {
        orgId: ctx.org.id,
        actorUserId: ctx.session.user.id,
        action,
        entityType: "invoicing_settings",
        entityId: ctx.org.id,
        after,
      });
    });
    return { ok: true };
  } catch (error) {
    return friendly(error);
  }
}

export async function saveSettings(ctx: InvoicingContext, input: unknown) {
  const parsed = settingsInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return settingsWrite(ctx, "invoicing.settings_updated", parsed.data, async (tx) => {
    await saveInvoicingSettings(tx, {
      orgId: ctx.org.id,
      userId: ctx.session.user.id,
      patch: parsed.data,
    });
  });
}

/**
 * Saves the company's custom field definitions (Invoicing Pro). Values already typed on documents
 * and customers stay; a field that's removed simply stops showing and printing on drafts.
 */
export async function saveCustomFieldDefs(ctx: InvoicingContext, input: unknown) {
  if (!hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customFields)) {
    return needsPro(ctx, "Custom fields", "fields");
  }
  const raw = (input as { fields?: unknown } | null)?.fields;
  if (!Array.isArray(raw)) return fail("Send the list of fields.", "fields");
  const errors: Record<string, string> = {};
  raw.forEach((f, i) => {
    const item = (f ?? {}) as Record<string, unknown>;
    if (typeof item.label !== "string" || !item.label.trim()) {
      errors[`fields.${i}.label`] = "Give the field a name.";
    }
    if (
      item.type === "select" &&
      !(Array.isArray(item.options) && item.options.some((o) => String(o).trim()))
    ) {
      errors[`fields.${i}.options`] = "List at least one choice.";
    }
  });
  if (raw.length > CUSTOM_FIELD_LIMITS.fields) {
    errors.fields = `At most ${CUSTOM_FIELD_LIMITS.fields} fields.`;
  }
  const first = Object.values(errors)[0];
  if (first) return { ok: false as const, message: first, errors };
  const fields = parseCustomFieldDefs(raw);
  return settingsWrite(ctx, "invoicing.custom_fields_updated", { fields }, async (tx) => {
    await saveInvoicingSettings(tx, {
      orgId: ctx.org.id,
      userId: ctx.session.user.id,
      patch: { customFields: fields },
    });
  });
}

/**
 * Saves the company's renamed or translated labels (Invoicing Pro): keyed by the English text
 * ("Bill to"), or by kind and text ("quote:Bill to") for one kind only.
 */
export async function saveLabelOverrides(ctx: InvoicingContext, input: unknown) {
  if (!hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customTemplates)) {
    return needsPro(ctx, "Renamed labels", "labels");
  }
  const raw = (input as { labels?: unknown } | null)?.labels;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return fail("Send the labels.", "labels");
  }
  const errors: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string" && v.trim().length > LABEL_MAX_LENGTH) {
      errors[`labels.${k}`] = `Keep it under ${LABEL_MAX_LENGTH} characters.`;
    }
  }
  const first = Object.values(errors)[0];
  if (first) return { ok: false as const, message: first, errors };
  const labels = parseLabelOverrides(raw);
  return settingsWrite(
    ctx,
    "invoicing.labels_updated",
    { count: Object.keys(labels).length },
    async (tx) => {
      await saveInvoicingSettings(tx, {
        orgId: ctx.org.id,
        userId: ctx.session.user.id,
        patch: { labels },
      });
    },
  );
}

/** Turns "Made with Bookalyze" on or off (only Invoicing Pro can turn it off). */
export async function saveBadgeSetting(ctx: InvoicingContext, input: unknown) {
  const show = (input as { show?: unknown } | null)?.show;
  if (typeof show !== "boolean") return fail("Say whether to show it.", "show");
  if (!show && !hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.noBadge)) {
    return needsPro(ctx, "Hiding “Made with Bookalyze”", "show");
  }
  return settingsWrite(ctx, "invoicing.badge_updated", { show }, async (tx) => {
    await saveInvoicingSettings(tx, {
      orgId: ctx.org.id,
      userId: ctx.session.user.id,
      patch: { showBadge: show },
    });
  });
}

export async function saveSeriesFor(ctx: InvoicingContext, input: unknown) {
  const parsed = seriesInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { kind, prefix, suffix, nextNumber } = parsed.data;
  return settingsWrite(ctx, "invoicing.series_updated", parsed.data, async (tx) => {
    await saveSeries(tx, { orgId: ctx.org.id, kind, prefix, suffix });
    if (nextNumber) await setSeriesNextNumber(tx, { orgId: ctx.org.id, kind, nextNumber });
  });
}

export async function setDefaultTemplate(ctx: InvoicingContext, input: unknown) {
  const parsed = defaultTemplateSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { kind, template } = parsed.data;
  if (!isBuiltinTemplateName(template)) {
    const proProblem = templateProblem(ctx, template);
    if (proProblem) return proProblem;
  }
  return settingsWrite(ctx, "invoicing.default_template_set", parsed.data, async (tx) => {
    if (!isBuiltinTemplateName(template) && !(await getTemplate(tx, template))) {
      throw new InvoicingError("That template wasn't found.", "template");
    }
    const settings = await getInvoicingSettings(tx);
    await saveInvoicingSettings(tx, {
      orgId: ctx.org.id,
      userId: ctx.session.user.id,
      patch: { defaultTemplates: { ...(settings?.defaultTemplates ?? {}), [kind]: template } },
    });
  });
}

/** The day's published rate for a currency, for the editor's and payment dialog's hint. */
export async function suggestInvoicingRate(ctx: InvoicingContext, currency: string, date: string) {
  if (!/^[A-Z]{3}$/.test(currency) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (currency === ctx.profile.baseCurrency) return null;
  return suggestRate(ctx.profile.baseCurrency, currency, date);
}

// ---------------------------------------------------------------------------------------------
// Agents

const agentLineSchema = z.object({
  item: z.string().trim().max(200).optional(),
  description: z.string().max(4000).optional(),
  type: z.enum(["item", "service", "hours", "discount", "heading", "text", "subtotal"]).optional(),
  quantity: z.string().trim().optional(),
  unit: z.string().trim().max(40).optional(),
  unitPrice: z.string().trim().optional(),
  taxes: z.array(z.string().trim().min(1).max(100)).max(5).optional(),
  discountPercent: z.string().trim().optional(),
  /** On an invoice that repeats: only on its first invoice (a setup fee, say). */
  firstOnly: z.boolean().optional(),
});

export const agentInvoiceSchema = z.object({
  kind: z.enum(documentKinds()).default("invoice"),
  customer: z
    .object({
      name: z.string().trim().max(200).optional(),
      email: z.string().trim().max(200).optional(),
      address: z.string().trim().max(1000).optional(),
    })
    .refine((c) => Boolean(c.name || c.email), "Give the customer's name or email."),
  currency: z.string().trim().length(3).optional(),
  issueDate: z.string().optional(),
  terms: z.string().optional(),
  dueDate: z.string().optional(),
  expiryDate: z.string().optional(),
  taxMode: z.enum(["exclusive", "inclusive"]).optional(),
  reference: z.string().max(200).optional(),
  poNumber: z.string().max(100).optional(),
  notes: z.string().max(4000).optional(),
  footer: z.string().max(2000).optional(),
  shipping: z.string().trim().optional(),
  preset: z.string().trim().max(120).optional(),
  template: z.string().trim().max(120).optional(),
  lines: z.array(agentLineSchema).max(500).default([]),
  /** Invoices: repeat it once it's issued (as the editor's "Repeat this invoice"). */
  repeat: z
    .object({
      collection: z.enum(["invoice", "subscription"]).default("invoice"),
      frequency: z.enum(["week", "month", "quarter", "year"]),
      every: z.number().int().min(1).max(52).default(1),
      end: z.enum(["never", "after", "on"]).default("never"),
      count: z.number().int().min(1).max(500).optional(),
      endsOn: z.string().optional(),
      cancelPolicy: z.enum(["anytime", "end_of_term"]).default("anytime"),
    })
    .optional(),
  issue: z.boolean().default(false),
  fxRate: z.string().trim().optional(),
  paidIntoAccountId: z.uuid().optional(),
  /** Custom field values by key or label (Invoicing Pro). */
  customFields: z.record(z.string().max(80), z.string().max(500)).optional(),
});

export type AgentInvoiceInput = z.input<typeof agentInvoiceSchema>;

/** Agent custom fields by key or by label ("Project code"), as keys; unknown ones are refused. */
function agentCustomFields(
  given: Record<string, string> | undefined,
  defs: readonly CustomFieldDef[],
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(given ?? {})) {
    const def =
      defs.find((d) => d.on === "document" && d.key === name) ??
      defs.find((d) => d.on === "document" && d.label.toLowerCase() === name.toLowerCase());
    if (!def) {
      const known = defs.filter((d) => d.on === "document").map((d) => d.label);
      throw new InvoicingError(
        `There's no custom field called "${name}". ${known.length ? `Use one of: ${known.join(", ")}.` : "Add custom fields in Invoicing settings first."}`,
        "customFields",
      );
    }
    out[def.key] = value;
  }
  return out;
}

/**
 * Creates a document from what an agent knows: names instead of IDs. The customer is found by
 * name or email (and added when new); lines come from saved items by name or free text; tax rates,
 * the preset and the template are found by name. Saved as a draft, or issued at once (`issue`).
 */
export async function createDocumentForAgent(
  ctx: InvoicingContext,
  input: unknown,
  options: { source?: DocumentWrite["source"] } = {},
): Promise<InvoicingResult<{ id: string; status: string; numberText: string | null }>> {
  const parsed = agentInvoiceSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const a = parsed.data;
  let resolved: DocumentValues | InvoicingFail;
  try {
    resolved = await inOrg(ctx, async (tx): Promise<DocumentValues | InvoicingFail> => {
      const [settings, rates, presets, templates] = await Promise.all([
        getInvoicingSettings(tx),
        listTaxRates(tx),
        listPresets(tx),
        listTemplates(tx),
      ]);
      // "HST", "13%" or the full name: matched loosely, refused when it fits several.
      const taxIds = (names: string[] | undefined, field: string) =>
        (names ?? []).map((n) => {
          const match = matchTaxRate(rates, n);
          if (match.kind === "found") return match.rate.id;
          if (match.kind === "ambiguous") {
            throw new InvoicingError(
              `"${n}" could be ${match.rates.map((r) => `"${r.name}"`).join(" or ")}. Say which.`,
              field,
            );
          }
          throw new InvoicingError(
            rates.length
              ? `There's no tax rate called "${n}". Use one of: ${rates.map((r) => r.name).join(", ")}, or add it with add_tax_rate.`
              : `No tax rates are set up yet, so "${n}" can't be charged. Add it first (assistants: add_tax_rate with its name and percentage), then try again.`,
            field,
          );
        });

      let preset: Record<string, unknown> = {};
      if (a.preset) {
        const p = presets.find((x) => x.name.toLowerCase() === a.preset?.toLowerCase());
        if (!p) {
          return fail(
            `There's no preset called "${a.preset}". Use list_invoice_presets to see them.`,
            "preset",
          );
        }
        preset = p.data;
      }

      let builtinTemplate: DocumentValues["builtinTemplate"] = null;
      let templateId: string | null = null;
      if (a.template) {
        const name = a.template.toLowerCase();
        const builtin = BUILTIN_TEMPLATE_NAMES.find((n) => n === name);
        if (builtin) builtinTemplate = builtin;
        else {
          const t = templates.find((x) => x.name.toLowerCase() === name);
          if (!t) {
            return fail(
              `There's no template called "${a.template}". Built-in ones: ${BUILTIN_TEMPLATE_NAMES.join(", ")}.`,
              "template",
            );
          }
          if (!hasInvoicingPro(ctx, INVOICING_PRO_FEATURES.customTemplates)) {
            return needsPro(ctx, "A custom template", "template");
          }
          templateId = t.id;
        }
      }

      // The email is the surer match ("Acme" and "Acme Inc." with one address are one
      // customer), so it's tried first; the name finds or adds the customer otherwise.
      let contactId: string | null = a.customer.email
        ? ((await findCustomerByEmail(tx, a.customer.email))?.id ?? null)
        : null;
      if (!contactId && !a.customer.name) {
        return fail(
          "No customer has that email. Give the customer's name too, and they'll be added.",
          "customer.name",
        );
      }
      if (!contactId && a.customer.name) {
        const saved = await addCustomer(tx, {
          ...actor(ctx),
          name: a.customer.name,
          email: a.customer.email || null,
          address: a.customer.address || null,
        });
        contactId = saved.id;
        if (saved.created) {
          await audit(tx, {
            orgId: ctx.org.id,
            actorUserId: ctx.session.user.id,
            action: "contact.created",
            entityType: "contact",
            entityId: saved.id,
            after: { name: saved.name, type: "customer", from: "api" },
          });
        }
      }

      const items = await findInvoiceItemsByName(
        tx,
        a.lines.map((l) => l.item).filter((n): n is string => Boolean(n)),
      );
      const lines = a.lines.map((l, i) => {
        const item = l.item ? items.get(l.item.toLowerCase()) : undefined;
        if (l.item && !item) {
          throw new InvoicingError(
            `There's no saved item called "${l.item}". Give a description and unitPrice instead, or save it first with save_invoice_item.`,
            `lines.${i}.item`,
          );
        }
        return {
          type: l.type ?? (item?.kind === "product" ? "item" : item ? "service" : "item"),
          itemId: item?.id ?? null,
          description: l.description ?? item?.description ?? item?.name ?? "",
          quantity: l.quantity ?? "1",
          unit: l.unit ?? item?.unit ?? null,
          unitPrice: l.unitPrice ?? (item ? String(item.unitPrice) : "0"),
          discount: l.discountPercent
            ? { kind: "percent" as const, value: l.discountPercent }
            : null,
          taxRateIds: l.taxes ? taxIds(l.taxes, `lines.${i}.taxes`) : (item?.taxRateIds ?? []),
          accountId: item?.incomeAccountId ?? null,
          data: {
            ...(item?.sku ? { sku: item.sku } : {}),
            ...(l.firstOnly ? { firstOnly: true } : {}),
          },
        };
      });

      const raw = {
        ...preset,
        kind: a.kind,
        contactId,
        currency: (
          a.currency ??
          (preset.currency as string | undefined) ??
          ctx.profile.baseCurrency
        ).toUpperCase(),
        issueDate: a.issueDate ?? today(ctx),
        terms:
          a.terms ?? (preset.terms as string | undefined) ?? settings?.defaultTerms ?? "net_30",
        dueDate: a.dueDate ?? null,
        expiryDate: a.expiryDate ?? null,
        taxMode:
          a.taxMode ?? (preset.taxMode as string | undefined) ?? settings?.taxMode ?? "exclusive",
        reference: a.reference ?? (preset.reference as string | undefined) ?? null,
        poNumber: a.poNumber ?? null,
        notes: a.notes ?? (preset.notes as string | undefined) ?? settings?.defaultNotes ?? null,
        footer:
          a.footer ?? (preset.footer as string | undefined) ?? settings?.defaultFooter ?? null,
        shipping: a.shipping ?? (preset.shipping as string | undefined) ?? null,
        builtinTemplate: builtinTemplate ?? (preset.builtinTemplate as string | undefined) ?? null,
        templateId: templateId ?? (preset.templateId as string | undefined) ?? null,
        customFields: agentCustomFields(
          a.customFields,
          parseCustomFieldDefs(settings?.customFields),
        ),
        lines: lines.length ? lines : ((preset.lines as unknown[]) ?? []),
        repeat:
          a.kind === "invoice" && a.repeat
            ? {
                ...a.repeat,
                count: a.repeat.end === "after" ? (a.repeat.count ?? null) : null,
                endsOn: a.repeat.end === "on" ? (a.repeat.endsOn ?? null) : null,
              }
            : null,
      };
      const values = documentInputSchema.safeParse(raw);
      if (!values.success) return invalid(values.error);
      return values.data;
    });
  } catch (error) {
    return friendly(error);
  }
  if ("ok" in resolved) return resolved;

  const saved = await saveDocumentDraft(ctx, resolved, undefined, {
    source: options.source ?? "api",
  });
  if (!saved.ok) return saved;
  if (!a.issue) return { ok: true, id: saved.id, status: "draft", numberText: null };
  const issued = await issueDocumentNow(ctx, saved.id, {
    fxRate: a.fxRate ?? null,
    paidInto: a.paidIntoAccountId ? { accountId: a.paidIntoAccountId, method: "card" } : null,
  });
  if (!issued.ok) {
    return {
      ...issued,
      message: `Saved as a draft (id ${saved.id}) but not issued: ${issued.message}`,
    };
  }
  const after = await inOrg(ctx, (tx) => getDocumentRow(tx, saved.id));
  return {
    ok: true,
    id: saved.id,
    status: after?.status ?? "issued",
    numberText: issued.numberText,
  };
}
