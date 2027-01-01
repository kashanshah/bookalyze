import { readFile } from "node:fs/promises";
import { expect, type Locator, type Page } from "@playwright/test";
import pg from "pg";

const MAIL_LOG = ".dev-mail.log";

/** Latest link in the dev mail log sent to `email` whose URL contains `fragment`. */
export async function latestLink(email: string, fragment: string): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const log = await readFile(MAIL_LOG, "utf8").catch(() => "");
    const entries = log.split("--- ").filter((e) => e.includes(`To: ${email}`));
    const urls = entries
      .flatMap((e) => e.match(/https?:\/\/\S+/g) ?? [])
      .filter((u) => u.includes(fragment));
    const url = urls.at(-1);
    if (url) return url;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No email to ${email} containing ${fragment}`);
}

export async function signUp(page: Page, name: string, email: string, password: string) {
  await page.goto("/sign-up");
  await page.locator("#name").fill(name);
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
}

export async function verifyEmail(page: Page, email: string) {
  await page.goto(await latestLink(email, "verify-email"));
}

/**
 * Signs in. Sign-in is rate limited (a few attempts per 10 seconds), and the suite signs in
 * often, so when the app says "Too many attempts" this waits for the window to pass and retries.
 */
export async function signIn(page: Page, email: string, password: string) {
  const tooMany = page.getByText("Too many attempts");
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.goto("/sign-in");
    await page.locator("#email").fill(email);
    await page.locator("#password").fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    const limited = await tooMany
      .waitFor({ timeout: 2_000 })
      .then(() => true)
      .catch(() => false);
    if (!limited) return;
    await page.waitForTimeout(11_000);
  }
}

export async function signOut(page: Page) {
  await page.context().clearCookies();
  await page.goto("/sign-in");
  await expect(
    page.getByRole("heading", { name: "Sign in" }).or(page.getByText("Sign in").first()),
  ).toBeVisible();
}

/** Direct DB access (owner role) for test setup that has no UI, e.g. simulating a Google-only user. */
export async function withOwnerDb<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({
    connectionString:
      process.env.DATABASE_URL_MIGRATOR ??
      "postgres://bookalyze_owner:bookalyze_owner@localhost:5432/bookalyze",
  });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/**
 * Opens a transaction from the list through its row menu. On wide screens clicking a value on
 * the row changes that value instead of opening the transaction.
 */
export async function openTransaction(page: Page, text: string) {
  // The row whose own text says it (another row's duplicate or transfer note can mention it).
  await page
    .locator("li")
    .filter({ has: page.getByText(text, { exact: true }) })
    .filter({ has: page.getByRole("checkbox", { name: /^Select JE-/ }) })
    .first()
    .getByRole("button", { name: /^More for / })
    .click();
  await page.getByRole("menuitem", { name: /^(Edit|View) details$/ }).click();
}

/**
 * Picks an option in a searchable dropdown (`Combobox`): opens it, types to filter when it has a
 * search box, and clicks the option with this exact label.
 */
export async function choose(trigger: Locator, option: string | RegExp) {
  const page = trigger.page();
  // The trigger button itself: once open, its list carries the same label, so a label locator
  // would match both.
  const button = trigger.and(page.locator('button[role="combobox"]'));
  await button.click();
  // The list this trigger opened (by its aria-controls): another list can still be closing,
  // e.g. right after picking with the keyboard, so "the" listbox on the page isn't enough.
  await expect(button).toHaveAttribute("aria-expanded", "true");
  const listId = await button.getAttribute("aria-controls");
  const list = listId ? page.locator(`[id="${listId}"]`) : page.getByRole("listbox");
  await expect(list).toBeVisible();
  const search = page.locator(
    `input[role="combobox"][aria-autocomplete="list"][aria-controls="${listId}"]`,
  );
  if (typeof option === "string" && (await search.count()) > 0) {
    await search.fill(option.replace(/ \(.*\)$/, ""));
  }
  await list.getByRole("option", { name: option, exact: typeof option === "string" }).click();
  await expect(list).toHaveCount(0);
}

/**
 * Sets a multi-select filter (`MultiCombobox`) to exactly these options: opens it, clears what's
 * ticked, ticks each one and closes it. No options: back to "all".
 */
export async function filterTo(trigger: Locator, options: (string | RegExp)[]) {
  const page = trigger.page();
  const button = trigger.and(page.locator('button[role="combobox"]'));
  await button.click();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  const listId = await button.getAttribute("aria-controls");
  const list = page.locator(`[id="${listId}"]`);
  await expect(list).toBeVisible();
  const clear = page.getByRole("button", { name: "Clear", exact: true });
  if (await clear.isVisible()) {
    await clear.click();
    await expect(list.locator('[role="option"][aria-selected="true"]')).toHaveCount(0);
  }
  for (const option of options) {
    const item = list.getByRole("option", { name: option, exact: typeof option === "string" });
    await item.click();
    await expect(item).toHaveAttribute("aria-selected", "true");
  }
  await page.keyboard.press("Escape");
  await expect(list).toHaveCount(0);
}

/**
 * The day `offset` calendar days from today in Toronto (the e2e company's time zone), as
 * YYYY-MM-DD. Counts days, not 24-hour steps, so it stays right across a clock change.
 */
export function torontoDay(offset = 0): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(
    new Date(),
  );
  const day = new Date(`${today}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + offset);
  return day.toISOString().slice(0, 10);
}

/**
 * The name of the financial year today is in, for a year ending with the last day of `endMonth`
 * (1–12): "FY2026" for a calendar year, "FY2026-27" for one across two.
 */
export function financialYear(endMonth: number): string {
  const [year = 0, month = 0] = torontoDay().split("-").map(Number);
  const endYear = month > endMonth ? year + 1 : year;
  return endMonth === 12
    ? `FY${endYear}`
    : `FY${endYear - 1}-${String(endYear % 100).padStart(2, "0")}`;
}

/**
 * Waits for every toast to close. Sonner keeps toasts open while the pointer is over them, and
 * they stack over the bottom of the page, so the pointer is moved away first.
 */
export async function toastsGone(page: Page) {
  await page.mouse.move(0, 0);
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 15_000 });
}
