import { createHash, createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { alibabaReceiptPdf } from "./alibaba-receipt-pdf";
import {
  choose,
  filterTo,
  financialYear,
  latestLink,
  openTransaction,
  signIn,
  signOut,
  signUp,
  toastsGone,
  torontoDay,
  verifyEmail,
  withOwnerDb,
} from "./helpers";
import { statementPdf } from "./statement-pdf";

// Unique emails per run so the suite can run against a reused database.
const run = Date.now().toString(36);
const owner = {
  name: "Olivia Owner",
  email: "owner@example.com",
  password: "correct-horse-battery",
};
const teammate = {
  name: "Tariq Teammate",
  email: `teammate+${run}@example.com`,
  password: "another-strong-pass",
};
const googleOnly = {
  name: "Gina Google",
  email: `gina+${run}@example.com`,
  password: "temporary-password",
};

test.describe.configure({ mode: "serial" });

// The company starts out in a short first year, whatever today is: it began 20 days ago, in a
// calendar year, or in January (when that could be last year) in a year from April to March.
const firstYear = {
  start: torontoDay(-20),
  endMonth: torontoDay().slice(5, 7) === "01" ? 3 : 12,
};

/**
 * A row of the plan checklist. Its checkbox is visually hidden inside the row, so people (and
 * these tests) click the row, not the box.
 */
const planRow = (page: Page, name: RegExp) =>
  page.locator("label").filter({ has: page.getByRole("checkbox", { name }) });

test("owner signs up, verifies email and sets up a company with the wizard", async ({ page }) => {
  // The platform admin email may sign up even though sign-ups are invite-only.
  await withOwnerDb((db) => db.query(`delete from "user" where email = $1`, [owner.email]));
  await signUp(page, owner.name, owner.email, owner.password);
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await verifyEmail(page, owner.email);

  await expect(page).toHaveURL(/\/onboarding/);
  // The wrong account can leave before setting anything up.
  await expect(page.getByText(`Signed in as ${owner.email}`)).toBeVisible();
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in/);
  await signIn(page, owner.email, owner.password);
  await expect(page).toHaveURL(/\/onboarding/);
  // Step 1: company. Continuing without a name shows a friendly error.
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Give your company a name.")).toBeVisible();
  await page.locator("#name").fill(`Maple Goods ${run}`);
  await expect(page.locator("#legalName")).toHaveValue(`Maple Goods ${run}`);
  await page.locator("#legalName").fill("Maple Goods Inc.");
  await page.locator("#incorporationDate").fill("2026-06-23");
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 2: location, with currency suggested from the country.
  await expect(page.getByRole("heading", { name: "Where you operate" })).toBeVisible();
  await choose(page.locator("#countryCode"), "United Arab Emirates");
  await expect(page.locator("#baseCurrency")).toContainText("AED");
  // Choosing with the keyboard: Enter picks the option and stays on this step.
  await page.locator("#countryCode").click();
  await page.keyboard.type("Canada");
  await page.keyboard.press("Enter");
  await expect(page.locator("#countryCode")).toContainText("Canada");
  await expect(page.getByRole("heading", { name: "Where you operate" })).toBeVisible();
  await expect(page.locator("#baseCurrency")).toContainText("CAD");
  await choose(page.locator("#subdivisionCode"), "Ontario");
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 3: financial year with a live preview of the short first year.
  await expect(page.getByRole("heading", { name: "Financial year" })).toBeVisible();
  if (firstYear.endMonth === 3) await page.getByText("April to March").click();
  await page.locator("#firstFiscalYearStart").fill(firstYear.start);
  await expect(
    page.getByText(
      `Your current financial year is ${financialYear(firstYear.endMonth)} (a short first year)`,
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 4: review and create.
  await expect(page.getByText("Ontario, Canada")).toBeVisible();
  await page.getByRole("button", { name: "Create company" }).click();

  // Last step: a plan. With nothing ticked it's the free plan, invoicing and books, no card.
  await expect(page).toHaveURL(/\/start\/maple-goods-/);
  await expect(
    page.getByRole("heading", { name: `Choose a plan for Maple Goods ${run}` }),
  ).toBeVisible();
  await expect(page.getByText("Free forever", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start free, no card" })).toBeVisible();
  // Leaving for the app first just comes back here: the company opens once a plan is chosen.
  await page.goto(page.url().replace("/start/", "/o/"));
  await expect(page).toHaveURL(/\/start\/maple-goods-/);
  // A link can tick parts (`?plan=`, as the website's buttons do): Stock and Review requests
  // tick what they need, and together they're the bundle, with Invoicing Pro in it.
  await page.goto(`${page.url().split("?")[0]}?plan=stock,reviews`);
  await expect(
    page.getByText(/We've ticked Books Pro, Marketplaces, Stock and cost of goods/),
  ).toBeVisible();
  // A paid plan takes a card in Stripe Checkout; the first company is free for 30 days.
  await expect(page.getByText("30 days free", { exact: true })).toBeVisible();
  const summary = page.getByRole("complementary", { name: "Your plan" });
  await expect(summary.getByText("Bundle saving")).toBeVisible();
  await expect(summary).toContainText(/Total\s*\$29 \/ month/);
  await expect(summary.getByText("Cancel anytime")).toBeVisible();
  // Unticking Marketplaces takes Stock with it, and the bundle's Invoicing Pro; ticking Stock
  // again brings them back.
  await planRow(page, /^Marketplaces/).click();
  await expect(
    page.getByText(/Also removed Stock and cost of goods, which needs Marketplaces/),
  ).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /^Stock and cost of goods/ })).not.toBeChecked();
  await planRow(page, /^Stock and cost of goods/).click();
  await expect(
    page.getByText(
      /Also added Marketplaces, which Stock and cost of goods needs\. Invoicing Pro is now included/,
    ),
  ).toBeVisible();
  await expect(summary).toContainText(/Total\s*\$29 \/ month/);
  await summary.getByRole("button", { name: "Start 30 days free" }).click();
  await expect(page.getByRole("heading", { name: "Stripe test checkout" })).toBeVisible();
  await expect(page.getByText(/Card charged on \d{4}-\d{2}-\d{2}/)).toBeVisible();
  await page.getByRole("button", { name: "Pay" }).click();

  await expect(page).toHaveURL(/\/o\/maple-goods-/);
  await expect(page.getByText("Get started with Bookalyze")).toBeVisible();
  await expect(page.getByText("Ontario, Canada")).toBeVisible();
  await expect(page.getByText("CAD", { exact: true })).toBeVisible();
});

test("features respect dependencies and drive navigation", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await expect(page).toHaveURL(/\/o\//);
  await page.getByRole("link", { name: "Features", exact: true }).click();

  // Accounting can't be switched off while Banking depends on it.
  await page.locator("#module-accounting").click();
  await expect(page.getByText(/Turn off Banking first/)).toBeVisible();
  await expect(page.locator("#module-accounting")).toBeChecked();

  // Review requests need Commerce first.
  await page.locator("#module-reviews").click();
  await expect(page.getByText(/Review requests requires Commerce/)).toBeVisible();

  await page.locator("#module-commerce").click();
  await expect(page.getByText("Commerce switched on")).toBeVisible();
  await expect(page.getByRole("link", { name: "Commerce", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Commerce", exact: true }).click();
  await expect(page.getByText("Connect a marketplace first")).toBeVisible();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Add your first channel" })).toBeVisible();

  await page.getByRole("link", { name: "Features", exact: true }).click();
  await page.locator("#module-commerce").click();
  await expect(page.getByText("Commerce switched off")).toBeVisible();
  await expect(page.getByRole("link", { name: "Commerce", exact: true })).toHaveCount(0);
});

test("financial year follows settings, including a short first year", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await expect(page.getByText(financialYear(firstYear.endMonth), { exact: true })).toBeVisible();
  await expect(page.getByText("Short first year")).toBeVisible();

  await page.getByRole("link", { name: "Company settings", exact: true }).click();
  await page.getByText("July to June").click();
  // From here on the first year starts when the company was registered.
  await page.locator("#firstFiscalYearStart").fill("2026-06-23");
  await expect(page.getByText("You have unsaved changes")).toBeVisible();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Company settings saved")).toBeVisible();

  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.getByText(financialYear(6))).toBeVisible();
});

test("bookkeeping: chart of accounts, journal entries, reversal and reports", async ({ page }) => {
  await signIn(page, owner.email, owner.password);

  // New companies start with the standard chart of accounts.
  await page.getByRole("link", { name: "Chart of accounts", exact: true }).click();
  await expect(page.getByText("Cash on hand")).toBeVisible();
  await page.getByRole("button", { name: "Add account" }).click();
  await page.getByLabel("Name").fill("RBC Chequing");
  await page.getByLabel("Code (optional)").fill("1010");
  await page.getByRole("button", { name: "Add account" }).last().click();
  await expect(page.getByText("Account added")).toBeVisible();
  await expect(page.getByText("RBC Chequing")).toBeVisible();

  // Codes are unique per company.
  await page.getByRole("button", { name: "Add account" }).click();
  await page.getByLabel("Name").fill("Duplicate");
  await page.getByLabel("Code (optional)").fill("1010");
  await page.getByRole("button", { name: "Add account" }).last().click();
  await expect(page.getByText("Another account already uses this code.")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();

  // A balanced entry: the owner puts money in.
  const postEntry = async (memo: string, debit: string, credit: string, amount: string) => {
    await page.getByRole("link", { name: "Journal entries", exact: true }).click();
    await page
      .getByRole("link", { name: /New (journal )?entry/ })
      .first()
      .click();
    await page.getByLabel("Description", { exact: true }).fill(memo);
    await choose(page.getByLabel("Account for line 1"), debit);
    await page.getByLabel("Debit").nth(0).fill(amount);
    await choose(page.getByLabel("Account for line 2"), credit);
    await page.getByLabel("Credit").nth(1).fill("1");
    await expect(page.getByText(/Out by/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Post entry" })).toBeDisabled();
    await page.getByLabel("Credit").nth(1).fill(amount);
    await expect(page.getByText("Balanced", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(page).toHaveURL(/\/accounting\/journal\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name: memo })).toBeVisible();
  };
  await postEntry("Owner investment", "1010 · RBC Chequing", "3000 · Owner contributions", "5000");
  await expect(page.getByText("JE-0001", { exact: true })).toBeVisible();
  await postEntry("October rent", "6350 · Rent", "1010 · RBC Chequing", "1,200.00");

  // Reports reflect both entries.
  await page
    .getByRole("link", { name: "Reports", exact: true })
    .and(page.locator('[href$="/accounting/reports"]'))
    .click();
  await page.getByRole("link", { name: /Trial balance/ }).click();
  await expect(page.getByText("Debits equal credits.")).toBeVisible();
  await expect(page.getByText("$3,800.00")).toBeVisible();
  // Every report downloads as CSV, with the company, report and period on top.
  const downloadCsv = async () => {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("link", { name: "Download CSV" }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.csv$/);
    return readFile(await download.path(), "utf8");
  };
  const tbCsv = await downloadCsv();
  expect(tbCsv).toContain("Report,Trial balance");
  expect(tbCsv).toContain(",,Total,5000.00,5000.00");
  await page.getByRole("link", { name: "All reports" }).click();
  await page.getByRole("link", { name: /Profit and loss/ }).click();
  await expect(page.getByText("Net loss")).toBeVisible();
  await page.getByRole("link", { name: "All reports" }).click();
  await page.getByRole("link", { name: /Balance sheet/ }).click();
  await expect(page.getByText("Assets equal liabilities plus equity.")).toBeVisible();
  await expect(page.getByText("Profit for this financial year")).toBeVisible();

  // Any account on a report opens its lines in the general ledger, with a running balance.
  await page.getByRole("link", { name: /RBC Chequing/ }).click();
  await expect(page).toHaveURL(/\/reports\/general-ledger\?.*account=/);
  await expect(page.getByRole("heading", { name: /RBC Chequing/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Owner investment/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /October rent/ })).toBeVisible();
  await expect(page.getByText("Closing balance")).toBeVisible();
  await expect(page.getByText("$3,800.00").last()).toBeVisible();
  const ledgerCsv = await downloadCsv();
  expect(ledgerCsv).toContain("Account,1010 RBC Chequing");
  expect(ledgerCsv).toContain(",Owner investment,,5000.00,,5000.00,,");
  expect(ledgerCsv).toContain(",,,Closing balance,,,,3800.00,,");
  // "All accounts" shows each account's opening, debits, credits and closing.
  await choose(page.getByLabel("Account", { exact: true }), "All accounts");
  await expect(page.getByRole("link", { name: /Rent/ }).first()).toBeVisible();
  await expect(page.getByText("Total posted in the period")).toBeVisible();
  await page.getByRole("link", { name: /Owner contributions/ }).click();
  await expect(page.getByRole("heading", { name: /Owner contributions/ })).toBeVisible();

  // Posted entries are reversed, not edited.
  await page.getByRole("link", { name: "Journal entries", exact: true }).click();
  await page.getByRole("link", { name: /October rent/ }).click();
  await page.getByRole("button", { name: "Reverse" }).click();
  await page.getByRole("button", { name: "Reverse entry" }).click();
  await expect(page.getByText(/JE-0002 reversed by JE-0003/)).toBeVisible();
  await expect(page.getByText("This entry reverses")).toBeVisible();
  await page.getByRole("link", { name: "JE-0002" }).click();
  await expect(page.getByText(/This entry was reversed by/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Reverse" })).toHaveCount(0);

  await page
    .getByRole("link", { name: "Reports", exact: true })
    .and(page.locator('[href$="/accounting/reports"]'))
    .click();
  await page.getByRole("link", { name: /Profit and loss/ }).click();
  await expect(page.getByText("Net profit")).toBeVisible();
  // Compared with the previous period: each account shows what it was and the change.
  await choose(page.locator("#compare"), "Previous period");
  await expect(page).toHaveURL(/compare=previous/);
  await expect(page.getByText(/compared with/)).toBeVisible();
  // The rent entry was reversed, so neither period has income or expenses left.
  await expect(page.getByText("Nothing in either period.").first()).toBeVisible();
  const compareCsv = await downloadCsv();
  expect(compareCsv).toContain("Compared with,");
  expect(compareCsv).toMatch(/Section,Code,Account,[^,]+,[^,]+,Change/);

  // Once there are entries the main currency is locked, and finished periods can be closed.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(
    new Date(),
  );
  await page.getByRole("link", { name: "Company settings", exact: true }).click();
  await expect(page.locator("#baseCurrency")).toBeDisabled();
  await page.locator("#booksLockedThrough").fill(today);
  await page.getByRole("button", { name: "Close books through this date" }).click();
  await expect(page.getByText(/^Books closed through/)).toBeVisible();

  await page.getByRole("link", { name: "Journal entries", exact: true }).click();
  await page.getByRole("link", { name: /Owner investment/ }).click();
  await expect(page.getByText("Closed period", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "New entry" }).click();
  await expect(page.locator("#date")).not.toHaveValue(today);
  await page.locator("#date").fill(today);
  await expect(page.getByText(/Books are closed through .*Choose a later date/)).toBeVisible();

  await page.getByRole("link", { name: "Company settings", exact: true }).click();
  await page.getByRole("button", { name: "Reopen all periods" }).click();
  await page.getByRole("button", { name: "Click again to reopen" }).click();
  await expect(page.getByText("All periods reopened")).toBeVisible();
  await expect(page.getByText("All periods are open.")).toBeVisible();
});

test("api keys: make a key, use the REST API and MCP server with it, and revoke it", async ({
  page,
  request,
}) => {
  await signIn(page, owner.email, owner.password);

  // Keys are made from the account menu, and each is shown once.
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "API keys" }).click();
  await expect(page.getByRole("heading", { name: "API keys" })).toBeVisible();
  await expect(page.getByText("Nothing connected yet")).toBeVisible();
  const makeKey = async (name: string, access: "Read only" | "Read and write") => {
    await page.getByRole("button", { name: "New key" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill(name);
    await dialog.getByText(access, { exact: true }).click();
    await dialog.getByRole("button", { name: "Make key" }).click();
    await expect(dialog.getByText("Your new key")).toBeVisible();
    const text = (await dialog.textContent()) ?? "";
    const secret = text.match(/bka_[A-Za-z0-9_-]{43}/)?.[0] ?? "";
    expect(secret).not.toBe("");
    await expect(dialog.getByText(`claude mcp add --transport http bookalyze`)).toBeVisible();
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(page.locator("li", { hasText: name })).toContainText(secret.slice(0, 12));
    return secret;
  };
  const writer = await makeKey("Claude Code", "Read and write");
  const reader = await makeKey("Read-only script", "Read only");
  const as = (key: string) => ({ Authorization: `Bearer ${key}` });

  // No key, or a wrong one: refused, saying what to send.
  const anonymous = await request.get("/api/v1/companies");
  expect(anonymous.status()).toBe(401);
  expect(anonymous.headers()["www-authenticate"]).toMatch(
    /^Bearer realm="Bookalyze", resource_metadata="[^"]+\/\.well-known\/oauth-protected-resource\/api\/v1"$/,
  );
  expect((await anonymous.json()).error.code).toBe("missing_api_key");
  const forged = await request.get("/api/v1/companies", {
    headers: as(`bka_${"A".repeat(43)}`),
  });
  expect(forged.status()).toBe(401);
  expect(forged.headers()["www-authenticate"]).toContain('error="invalid_token"');

  // The key sees the owner's companies and their books.
  const companies = await request.get("/api/v1/companies", { headers: as(writer) });
  expect(companies.status()).toBe(200);
  expect(companies.headers()["cache-control"]).toBe("no-store");
  const [maple] = (await companies.json()).data;
  expect(maple).toMatchObject({ name: `Maple Goods ${run}`, role: "owner", baseCurrency: "CAD" });
  const books = `/api/v1/companies/${maple.slug}`;
  const accounts = (await (await request.get(`${books}/accounts`, { headers: as(reader) })).json())
    .data as { id: string; code: string; balance: string }[];
  expect(accounts.find((a) => a.code === "1010")?.balance).toBe("5000.0000");
  const tb = await request.get(`${books}/reports/trial-balance`, { headers: as(reader) });
  expect(JSON.stringify(await tb.json())).toContain("RBC Chequing");
  expect(
    (await request.get("/api/v1/companies/not-ours/accounts", { headers: as(writer) })).status(),
  ).toBe(404);

  // Writes go through the app's own validation and rules.
  const bad = await request.post(`${books}/accounts`, {
    headers: as(writer),
    data: { name: "", type: "asset", subtype: "cash_bank", currency: "CAD" },
  });
  expect(bad.status()).toBe(422);
  expect((await bad.json()).error.details.fields.name).toBe("Give the account a name.");
  const made = await request.post(`${books}/accounts`, {
    headers: as(writer),
    data: {
      name: "Agent float",
      code: "1095",
      type: "asset",
      subtype: "cash_bank",
      currency: "CAD",
    },
  });
  expect(made.status()).toBe(200);
  const floatId = (await made.json()).data.id as string;
  const archived = await request.patch(`${books}/accounts/${floatId}`, {
    headers: as(writer),
    data: { archived: true },
  });
  expect(archived.status()).toBe(200);
  // A read-only key can look but not change anything.
  const refused = await request.post(`${books}/accounts`, {
    headers: as(reader),
    data: { name: "Nope", type: "asset", subtype: "cash_bank", currency: "CAD" },
  });
  expect(refused.status()).toBe(403);
  expect((await refused.json()).error.code).toBe("insufficient_scope");

  // The MCP server offers the same operations as tools; a read-only key only sees reading ones.
  const mcp = (key: string, method: string, params: object = {}, headers = {}) =>
    request.post("/api/mcp", {
      headers: {
        ...as(key),
        Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-06-18",
        ...headers,
      },
      data: { jsonrpc: "2.0", id: 1, method, params },
    });
  const init = await mcp(writer, "initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "e2e", version: "1" },
  });
  expect((await init.json()).result.serverInfo.name).toBe("bookalyze");
  const toolNames = async (key: string) =>
    ((await (await mcp(key, "tools/list")).json()).result.tools as { name: string }[]).map(
      (t) => t.name,
    );
  const writerTools = await toolNames(writer);
  const readerTools = await toolNames(reader);
  expect(writerTools).toEqual(expect.arrayContaining(["create_transaction", "profit_and_loss"]));
  expect(readerTools).toContain("profit_and_loss");
  expect(readerTools).not.toContain("create_transaction");
  // App actions: reading and changing are separate tools (app directories require it).
  expect(readerTools).toContain("read_app_action");
  expect(readerTools).not.toContain("call_app_action");
  expect(writerTools).toEqual(expect.arrayContaining(["read_app_action", "call_app_action"]));
  const called = await mcp(writer, "tools/call", {
    name: "list_bank_accounts",
    arguments: { company: maple.slug },
  });
  expect((await called.json()).result.content[0].text).toContain("RBC Chequing");
  // Other websites can't drive it from someone's browser.
  expect((await mcp(writer, "tools/list", {}, { Origin: "https://evil.example" })).status()).toBe(
    403,
  );

  // What a key changed is in the audit log, marked with the key.
  const audited = await withOwnerDb((db) =>
    db.query(
      `select count(*)::int as n from audit_logs where api_key_id is not null and organization_id = $1`,
      [maple.id],
    ),
  );
  expect(audited.rows[0].n).toBeGreaterThan(0);

  // Revoked keys stop working at once.
  await page
    .locator("li", { hasText: "Read-only script" })
    .getByRole("button", { name: "Revoke" })
    .click();
  await page.getByRole("button", { name: "Revoke now" }).click();
  await expect(page.getByText(/revoked\. It stops working right away/)).toBeVisible();
  expect((await request.get("/api/v1/me", { headers: as(reader) })).status()).toBe(401);
  expect((await request.get("/api/v1/me", { headers: as(writer) })).status()).toBe(200);
});

test("ai assistants: connect Claude from settings, sign in with Bookalyze, refresh and disconnect", async ({
  page,
  request,
}) => {
  await signIn(page, owner.email, owner.password);

  // Home invites the person to connect an assistant; settings show how, for each one.
  await page.goto("/");
  await expect(page).toHaveURL(/\/o\/maple-goods-/);
  const home = page.url();
  await expect(
    page.getByRole("heading", { name: "Ask ChatGPT, Claude or Gemini about your books" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Connect an assistant" }).click();
  await expect(page.getByRole("heading", { name: "AI assistants", exact: true })).toBeVisible();
  for (const name of ["ChatGPT", "Claude", "Gemini"]) {
    await expect(page.getByRole("button", { name: `Connect ${name}`, exact: true })).toBeVisible();
  }
  await expect(page.getByRole("link", { name: "Add to Cursor" })).toHaveAttribute(
    "href",
    /^cursor:\/\/anysphere\.cursor-deeplink\/mcp\/install\?name=bookalyze&config=/,
  );
  await page.getByRole("button", { name: "Connect Claude", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Connect Claude to Bookalyze" })).toBeVisible();
  await expect(dialog.getByText("Add custom connector", { exact: false })).toBeVisible();
  await expect(dialog.locator("code")).toHaveText(/\/api\/mcp$/);
  await dialog.getByRole("button", { name: "Done" }).click();

  // The MCP server says where to sign in (RFC 9728), and the sign-in server describes itself.
  const challenge = await request.post("/api/mcp", { data: {} });
  expect(challenge.status()).toBe(401);
  expect(challenge.headers()["www-authenticate"]).toMatch(
    /resource_metadata="https?:\/\/[^"]+\/\.well-known\/oauth-protected-resource\/api\/mcp"/,
  );
  const prm = await (await request.get("/.well-known/oauth-protected-resource/api/mcp")).json();
  const meta = await (await request.get("/.well-known/oauth-authorization-server")).json();
  expect(prm.authorization_servers).toEqual([meta.issuer]);
  expect(meta.code_challenge_methods_supported).toEqual(["S256"]);
  expect(meta.token_endpoint_auth_methods_supported).toContain("client_secret_basic");

  // Claude (a hosted assistant) registers itself (RFC 7591) as a confidential client.
  const redirectUri = "https://claude.ai/api/mcp/auth_callback";
  const registered = await request.post("/oauth/register", {
    data: {
      client_name: "Claude",
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: "client_secret_basic",
      grant_types: ["authorization_code", "refresh_token"],
      scope: "read write",
    },
  });
  expect(registered.status()).toBe(201);
  const client = await registered.json();
  expect(client).toMatchObject({ token_endpoint_auth_method: "client_secret_basic" });
  expect(client.client_secret).toMatch(/^bks_/);
  const basic = (secret: string) => ({
    Authorization: `Basic ${Buffer.from(`${client.client_id}:${secret}`).toString("base64")}`,
  });

  // The person approves on Bookalyze's consent screen (PKCE; unknown scopes are ignored).
  const verifier = "e2e-verifier-".padEnd(64, "x");
  const authorize = new URL("/oauth/authorize", meta.issuer);
  authorize.search = new URLSearchParams({
    response_type: "code",
    client_id: client.client_id,
    redirect_uri: redirectUri,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    state: "e2e-state",
    scope: "read write openid",
    resource: prm.resource,
  }).toString();
  await page.route(`${redirectUri}**`, (route) => route.fulfill({ body: "back in Claude" }));
  await page.goto(authorize.toString());
  await expect(
    page.getByRole("heading", { name: "Connect “Claude” to your books?" }),
  ).toBeVisible();
  await expect(page.getByText("claude.ai", { exact: true })).toBeVisible();
  await page.getByText("Read only", { exact: true }).click();
  const [back] = await Promise.all([
    page.waitForRequest((r) => r.url().startsWith(redirectUri)),
    page.getByRole("button", { name: "Allow access" }).click(),
  ]);
  // Let the redirect finish: still under way, it would interrupt the next page.goto().
  await expect(page.getByText("back in Claude")).toBeVisible();
  const returned = new URL(back.url()).searchParams;
  expect(returned.get("state")).toBe("e2e-state");
  expect(returned.get("iss")).toBe(meta.issuer);
  const code = returned.get("code") ?? "";

  // The code becomes tokens once, only with the app's secret and the right verifier.
  const exchange = (secret: string) =>
    request.post("/oauth/token", {
      headers: basic(secret),
      form: {
        grant_type: "authorization_code",
        code,
        code_verifier: verifier,
        redirect_uri: redirectUri,
        resource: prm.resource,
      },
    });
  const wrongSecret = await exchange("bks_wrong");
  expect(wrongSecret.status()).toBe(401);
  expect((await wrongSecret.json()).error).toBe("invalid_client");
  const tokens = await (await exchange(client.client_secret)).json();
  expect(tokens).toMatchObject({ token_type: "Bearer", expires_in: 3600, scope: "read" });
  expect((await exchange(client.client_secret)).status()).toBe(400);

  // The token works like a read-only key on the MCP server.
  const tools = await request.post("/api/mcp", {
    headers: {
      Authorization: `Bearer ${tokens.access_token}`,
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2025-06-18",
    },
    data: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
  });
  const names = ((await tools.json()).result.tools as { name: string }[]).map((t) => t.name);
  expect(names).toContain("list_companies");
  expect(names).not.toContain("create_transaction");

  // Refreshing rotates both tokens; the old ones stop working.
  const refreshed = await (
    await request.post("/oauth/token", {
      headers: basic(client.client_secret),
      form: { grant_type: "refresh_token", refresh_token: tokens.refresh_token },
    })
  ).json();
  expect(refreshed.refresh_token).not.toBe(tokens.refresh_token);
  const me = (token: string) =>
    request.get("/api/v1/me", { headers: { Authorization: `Bearer ${token}` } });
  expect((await me(tokens.access_token)).status()).toBe(401);
  expect((await me(refreshed.access_token)).status()).toBe(200);

  // Settings show Claude as connected, home stops asking, and Disconnect stops it at once.
  await page.goto(home);
  await expect(
    page.getByRole("heading", { name: "Ask ChatGPT, Claude or Gemini about your books" }),
  ).toHaveCount(0);
  await page.goto(`${home}/settings/ai-assistants`);
  await expect(page.getByRole("button", { name: "Connect again Claude" })).toBeVisible();
  const row = page.locator("li", { hasText: "Read only · All your companies" });
  await expect(row).toContainText("Claude");
  await row.getByRole("button", { name: "Disconnect" }).click();
  await row.getByRole("button", { name: "Disconnect now" }).click();
  await expect(page.getByText(/“Claude” disconnected\. It stops working right away/)).toBeVisible();
  expect((await me(refreshed.access_token)).status()).toBe(401);
});

test("transactions: money in, split expense, review, edit and remove", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  await expect(page.getByText("Owner investment")).toBeVisible();
  // Reversed entries and their reversals are hidden.
  await expect(page.getByText("October rent")).toHaveCount(0);

  // Money in.
  await page.getByRole("button", { name: "Add income" }).click();
  await choose(page.locator("#tx-money"), "1010 · RBC Chequing");
  await page.locator("#tx-memo").fill("Client payment");
  await choose(page.getByLabel("Category 1", { exact: true }), "4000 · Sales");
  await page.getByLabel("Amount 1").fill("800");
  await page.getByRole("button", { name: "Add transaction" }).click();
  await expect(page.getByText("Transaction added")).toBeVisible();
  const payment = page.locator("li", { hasText: "Client payment" });
  await expect(payment.getByText("+$800.00")).toBeVisible();

  // Money out, split across two categories.
  await page.getByRole("button", { name: "Add expense" }).click();
  await choose(page.locator("#tx-money"), "1010 · RBC Chequing");
  await page.locator("#tx-memo").fill("Supplies and shipping");
  await choose(page.getByLabel("Category 1", { exact: true }), "6250 · Office supplies");
  await page.getByLabel("Amount 1").fill("40");
  await page.getByRole("button", { name: "Split into categories" }).click();
  await choose(page.getByLabel("Category 2", { exact: true }), "6400 · Shipping and postage");
  await page.getByLabel("Amount 2").fill("25.50");
  await expect(page.getByText("$65.50")).toBeVisible();
  await page.getByRole("button", { name: "Add transaction" }).click();
  const supplies = page.locator("li", { hasText: "Supplies and shipping" });
  await expect(supplies.getByText("Split (2)")).toBeVisible();
  await expect(supplies.getByText("−$65.50")).toBeVisible();

  // Review, and filter by status.
  await payment.getByRole("button", { name: /as reviewed/ }).click();
  await expect(payment.getByRole("button", { name: /as not reviewed/ })).toBeVisible();
  await filterTo(page.getByLabel("Status"), ["Not reviewed"]);
  await expect(page.getByText("Supplies and shipping")).toBeVisible();
  await expect(page.getByText("Client payment")).toHaveCount(0);
  await filterTo(page.getByLabel("Status"), ["Reviewed"]);
  await expect(page.getByText("Client payment")).toBeVisible();

  // Edit keeps the review tick and replaces the amount.
  await openTransaction(page, "Client payment");
  await expect(page.getByRole("heading", { name: "Edit transaction" })).toBeVisible();
  await page.getByLabel("Amount 1").fill("850");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Transaction updated")).toBeVisible();
  await expect(
    page.locator("li", { hasText: "Client payment" }).getByText("+$850.00"),
  ).toBeVisible();

  // Remove.
  await filterTo(page.getByLabel("Status"), []);
  await openTransaction(page, "Supplies and shipping");
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await page.getByRole("button", { name: "Click again to remove" }).click();
  await expect(page.getByText("Transaction removed")).toBeVisible();
  await expect(page.getByText("Supplies and shipping")).toHaveCount(0);

  // Remove several at once, and select everything on the page.
  for (const memo of ["Duplicate order A", "Duplicate order B"]) {
    await page.getByRole("button", { name: "Add expense" }).click();
    await choose(page.locator("#tx-money"), "1010 · RBC Chequing");
    await page.locator("#tx-memo").fill(memo);
    await choose(page.getByLabel("Category 1", { exact: true }), "6250 · Office supplies");
    await page.getByLabel("Amount 1").fill("12");
    await page.getByRole("button", { name: "Add transaction" }).click();
    await expect(page.locator("li", { hasText: memo })).toBeVisible();
  }
  await page
    .getByRole("checkbox", { name: "Select all on this page" })
    .first()
    .check({ force: true });
  await expect(page.getByText(/^\d+ selected$/)).toBeVisible();
  await page.getByRole("checkbox", { name: "Clear selection" }).first().uncheck({ force: true });
  await expect(page.getByText(/^\d+ selected$/)).toHaveCount(0);
  await page
    .locator("li", { hasText: "Duplicate order A" })
    .getByRole("checkbox")
    .check({ force: true });
  await page
    .locator("li", { hasText: "Duplicate order B" })
    .getByRole("checkbox")
    .check({ force: true });
  await page.getByRole("button", { name: "Remove 2 selected" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove 2" }).click();
  await expect(page.getByText("2 transactions removed")).toBeVisible();
  await expect(page.getByText("Duplicate order A")).toHaveCount(0);
  await expect(page.getByText("Duplicate order B")).toHaveCount(0);

  // Fewer per page.
  await choose(page.getByLabel("Transactions per page"), "25");
  await expect(page).toHaveURL(/per=25/);

  // One account at a time, with its balance: 5,000 + 850.
  await filterTo(page.getByLabel("Account", { exact: true }), ["1010 · RBC Chequing"]);
  await expect(page.getByText("RBC Chequing balance")).toBeVisible();
  await expect(page.getByText("$5,850.00")).toBeVisible();
});

test("transactions: add a category on the spot, change values on the list, remove from the menu", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Transactions", exact: true }).click();

  // A category that doesn't exist yet, added from the dropdown without leaving the form.
  await page.getByRole("button", { name: "Add expense" }).click();
  await choose(page.locator("#tx-money"), "1010 · RBC Chequing");
  await page.locator("#tx-memo").fill("Courier");
  await page.getByLabel("Category 1", { exact: true }).click();
  await page.locator('input[role="combobox"][aria-autocomplete="list"]').fill("Courier fees");
  await page.getByRole("button", { name: "Add “Courier fees” as a new category" }).click();
  const form = page.getByRole("dialog", { name: "Add a category" });
  await expect(form.getByLabel("Name")).toHaveValue("Courier fees");
  await form.getByRole("button", { name: "Add category" }).click();
  await expect(page.getByText("Courier fees added")).toBeVisible();
  await expect(page.getByLabel("Category 1", { exact: true })).toHaveText("Courier fees");
  await page.getByLabel("Amount 1").fill("18");
  await page.getByRole("button", { name: "Add transaction" }).click();
  // The transaction's row (not the toast or the dialog's category line, which also say it).
  const courier = page.locator("li", {
    hasText: "Courier",
    has: page.getByRole("checkbox", { name: /^Select JE-/ }),
  });
  await expect(courier).toContainText("−$18.00");
  const saved = () => expect(page.locator("li[aria-busy]")).toHaveCount(0);

  // Description, amount and date change in place; Enter saves.
  await courier.getByRole("button", { name: "Courier", exact: true }).click();
  await page.getByLabel("Description", { exact: true }).fill("Courier to Ottawa");
  await page.keyboard.press("Enter");
  await saved();
  await expect(courier).toContainText("Courier to Ottawa");

  await courier.getByRole("button", { name: "−$18.00" }).click();
  await page.getByLabel("Amount", { exact: true }).fill("21.50");
  await page.keyboard.press("Enter");
  await saved();
  await expect(courier).toContainText("−$21.50");

  // Escape keeps the old value.
  await courier.getByRole("button", { name: "−$21.50" }).click();
  await page.getByLabel("Amount", { exact: true }).fill("99");
  await page.keyboard.press("Escape");
  await expect(courier).toContainText("−$21.50");

  const yesterday = torontoDay(-1);
  await courier.getByTitle("Click to change the date").click();
  await page.getByLabel("Date", { exact: true }).fill(yesterday);
  await page.keyboard.press("Enter");
  await saved();

  // Category and account are dropdowns on the row.
  await choose(courier.getByRole("combobox", { name: "Category" }), "6400 · Shipping and postage");
  await saved();
  await expect(courier).toContainText("Shipping and postage");

  // Everything stuck: the details show the new values.
  await openTransaction(page, "Courier to Ottawa");
  await expect(page.locator("#tx-date")).toHaveValue(yesterday);
  await expect(page.getByLabel("Amount 1")).toHaveValue("21.50");
  await expect(page.getByLabel("Category 1", { exact: true })).toHaveText(
    "6400 · Shipping and postage",
  );
  await page.getByRole("button", { name: "Cancel" }).click();

  // Filter by category (the filter comes before the rows' own category dropdowns).
  await filterTo(page.getByRole("combobox", { name: "Category", exact: true }).first(), [
    "6400 · Shipping and postage",
  ]);
  await expect(page).toHaveURL(/category=/);
  await expect(courier).toBeVisible();
  await expect(page.locator("li", { hasText: "Client payment" })).toHaveCount(0);

  // Copy it as a new transaction: filled in from the original and dated today, saved only
  // once checked.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(
    new Date(),
  );
  await courier.getByRole("button", { name: /^More for / }).click();
  await page.getByRole("menuitem", { name: "Copy as a new transaction" }).click();
  const copy = page.getByRole("dialog");
  await expect(copy.getByRole("heading", { name: "Copy of a transaction" })).toBeVisible();
  await expect(copy.locator("#tx-date")).toHaveValue(today);
  await expect(copy.locator("#tx-memo")).toHaveValue("Courier to Ottawa");
  await expect(copy.getByLabel("Amount 1")).toHaveValue("21.50");
  await expect(copy.getByLabel("Category 1", { exact: true })).toHaveText(
    "6400 · Shipping and postage",
  );
  await copy.locator("#tx-memo").fill("Parcel to Montreal");
  await copy.getByRole("button", { name: "Add transaction" }).click();
  await expect(page.getByText("Transaction added")).toBeVisible();
  const montreal = page.locator("li", { hasText: "Parcel to Montreal" });
  await expect(montreal).toContainText("−$21.50");
  await expect(courier).toBeVisible();
  await montreal.getByRole("button", { name: /^More for / }).click();
  await page.getByRole("menuitem", { name: "Remove" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove transaction" }).click();
  await expect(montreal).toHaveCount(0);
  await expect(page.getByText("Transaction removed")).toHaveCount(0, { timeout: 10_000 });

  // The row menu removes it after a confirmation.
  await courier.getByRole("button", { name: /^More for / }).click();
  await page.getByRole("menuitem", { name: "Remove" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove transaction" }).click();
  await expect(page.getByText("Transaction removed")).toBeVisible();
  await expect(courier).toHaveCount(0);
});

test("receipts: inbox, attach to a transaction, and attach while adding one", async ({ page }) => {
  // A 1×1 PNG and a tiny PDF, both synthetic.
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
    "base64",
  );
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
  await signIn(page, owner.email, owner.password);

  // Upload to the inbox first, then attach it to its transaction.
  await page.getByRole("link", { name: "Receipts", exact: true }).click();
  await expect(page.getByText("Your inbox is empty")).toBeVisible();
  await page.getByLabel("Upload receipts").setInputFiles({
    name: "march-receipt.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await expect(page.getByText("march-receipt.pdf added to your inbox")).toBeVisible();
  await page.getByRole("button", { name: "Attach", exact: true }).click();
  await page.getByLabel("Search transactions").fill("Client");
  await page.getByRole("button", { name: /Client payment/ }).click();
  await expect(page.getByText("Attached to Client payment")).toBeVisible();
  await expect(page.getByText("Your inbox is empty")).toBeVisible();

  // The transaction shows it, and its dialog can add and remove more.
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  const payment = page.locator("li", { hasText: "Client payment" });
  await expect(payment.getByText("1 file attached")).toBeAttached();
  await openTransaction(page, "Client payment");
  await expect(page.getByRole("link", { name: /march-receipt\.pdf/ })).toBeVisible();
  const href = await page.getByRole("link", { name: /march-receipt\.pdf/ }).getAttribute("href");
  const file = await page.request.get(href ?? "");
  expect(file.status()).toBe(200);
  expect(file.headers()["content-type"]).toBe("application/pdf");

  await page
    .getByLabel("Upload receipts")
    .setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png });
  await expect(page.getByText("Receipt attached")).toBeVisible();
  await expect(page.getByRole("img", { name: "photo.png" })).toBeVisible();
  await page.getByRole("button", { name: "Remove photo.png" }).click();
  await expect(page.getByText("Removed. The file is back in your receipts inbox.")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();

  // Attach while adding a new transaction: saved together.
  await page.getByRole("button", { name: "Add expense" }).click();
  await choose(page.locator("#tx-money"), "1010 · RBC Chequing");
  await page.locator("#tx-memo").fill("Printer paper");
  await choose(page.getByLabel("Category 1", { exact: true }), "6250 · Office supplies");
  await page.getByLabel("Amount 1").fill("12.99");
  await page
    .getByLabel("Upload receipts")
    .setInputFiles({ name: "paper.png", mimeType: "image/png", buffer: png });
  await expect(page.getByRole("img", { name: "paper.png" })).toBeVisible();
  await page.getByRole("button", { name: "Add transaction" }).click();
  await expect(
    page.locator("li", { hasText: "Printer paper" }).getByText("1 file attached"),
  ).toBeAttached();

  // The removed photo waits in the inbox, and can be deleted there.
  await page.getByRole("link", { name: "Receipts", exact: true }).click();
  await expect(page.getByText("photo.png")).toBeVisible();
  await page.getByRole("button", { name: "Delete photo.png" }).click();
  await page.getByRole("button", { name: "Confirm delete photo.png" }).click();
  await expect(page.getByText("Receipt deleted")).toBeVisible();
  await expect(page.getByText("Your inbox is empty")).toBeVisible();

  // Several at once: tick "Select all" and delete them together.
  await page.getByLabel("Upload receipts").setInputFiles([
    { name: "one.png", mimeType: "image/png", buffer: png },
    { name: "two.png", mimeType: "image/png", buffer: png },
  ]);
  // Both uploads finished (their names also show while uploading).
  await expect(page.getByText("one.png added to your inbox")).toBeVisible();
  await expect(page.getByText("two.png added to your inbox")).toBeVisible();
  await expect(page.getByText("Select all (2)")).toBeVisible();
  await page.getByLabel("Select all receipts").check({ force: true });
  await expect(page.getByText("2 of 2 selected")).toBeVisible();
  await page.getByRole("button", { name: "Delete 2" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete 2" }).click();
  await expect(page.getByText("2 receipts deleted")).toBeVisible();
  await expect(page.getByText("Your inbox is empty")).toBeVisible();
});

test("customers and vendors: add, pick on transactions, totals and filter", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Customers & vendors", exact: true }).click();
  await expect(page.getByText("No customers or vendors yet")).toBeVisible();
  await page.getByRole("button", { name: "Add contact" }).click();
  await page.locator("#contact-name").fill("Northwind Traders");
  await page.locator("#contact-email").fill("billing@northwind.example");
  await page.getByRole("button", { name: "Add contact" }).last().click();
  await expect(page.getByRole("heading", { name: "Northwind Traders" })).toBeVisible();

  // Money in from the customer.
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  await page.getByRole("button", { name: "Add income" }).click();
  await choose(page.locator("#tx-money"), "1010 · RBC Chequing");
  await page.locator("#tx-memo").fill("Consulting invoice 101");
  await choose(page.locator("#tx-contact"), "Northwind Traders");
  await choose(page.getByLabel("Category 1", { exact: true }), "4000 · Sales");
  await page.getByLabel("Amount 1").fill("1500");
  await page.getByRole("button", { name: "Add transaction" }).click();
  await expect(page.locator("li", { hasText: "Consulting invoice 101" })).toContainText(
    "Consulting invoice 101 · Northwind Traders",
  );

  // Money out to a vendor created on the spot.
  await page.getByRole("button", { name: "Add expense" }).click();
  await choose(page.locator("#tx-money"), "1010 · RBC Chequing");
  await page.locator("#tx-memo").fill("Toner");
  await page.locator("#tx-contact").click();
  await page.getByRole("button", { name: "Add a new vendor" }).click();
  await page.locator("#tx-new-contact").fill("Office Depot");
  await page.locator("#tx-new-contact").press("Enter");
  await expect(page.getByText("Office Depot added")).toBeVisible();
  await expect(page.locator("#tx-contact")).toHaveText("Office Depot");
  await choose(page.getByLabel("Category 1", { exact: true }), "6250 · Office supplies");
  await page.getByLabel("Amount 1").fill("30");
  await page.getByRole("button", { name: "Add transaction" }).click();
  await expect(page.locator("li", { hasText: "Toner" })).toContainText("Toner · Office Depot");

  // Totals on the contact page, and its transactions in the list.
  await page.getByRole("link", { name: "Customers & vendors", exact: true }).click();
  await page.getByRole("link", { name: /Northwind Traders/ }).click();
  await expect(page.getByText("$1,500.00").first()).toBeVisible();
  await page.getByRole("link", { name: "Open in Transactions" }).click();
  await expect(page.getByText("Showing transactions with")).toBeVisible();
  await expect(page.getByText("Consulting invoice 101")).toBeVisible();
  await expect(page.getByText("Toner")).toHaveCount(0);
  await page.getByRole("button", { name: "Stop filtering by Northwind Traders" }).click();
  await expect(page.getByText("Toner")).toBeVisible();

  await page.getByRole("link", { name: "Customers & vendors", exact: true }).click();
  await page.getByRole("link", { name: "Vendors", exact: true }).click();
  await expect(page.getByText("Office Depot", { exact: true })).toBeVisible();
  await expect(page.getByText("Northwind Traders")).toHaveCount(0);
});

test("exchange rates: suggested rate, USD income and a USD → CAD transfer", async ({ page }) => {
  // Store today's Bank of Canada rate, as the daily job would (no network needed).
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(
    new Date(),
  );
  await withOwnerDb((db) =>
    db.query(
      `insert into fx_rates (date, base, quote, rate, source) values ($1, 'CAD', 'USD', 1.3650, 'Bank of Canada')
       on conflict (date, base, quote) do update set rate = excluded.rate`,
      [today],
    ),
  );
  await signIn(page, owner.email, owner.password);

  // A USD bank account.
  await page.getByRole("link", { name: "Chart of accounts", exact: true }).click();
  await page.getByRole("button", { name: "Add account" }).click();
  await page.getByLabel("Name").fill("Wise USD");
  await page.getByLabel("Code (optional)").fill("1020");
  await choose(page.locator("#currency"), /^USD · /);
  await page.getByRole("button", { name: "Add account" }).last().click();
  await expect(page.getByText("Account added")).toBeVisible();

  // Money in to the USD account: the rate is suggested.
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  await page.getByRole("button", { name: "Add income" }).click();
  await choose(page.locator("#tx-money"), "1020 · Wise USD (USD)");
  await expect(page.locator("#tx-rate")).toHaveValue("1.365");
  await expect(page.getByText(/Bank of Canada rate for/)).toBeVisible();
  await page.locator("#tx-memo").fill("US client payment");
  await choose(page.getByLabel("Category 1", { exact: true }), "4000 · Sales");
  await page.getByLabel("Amount 1").fill("1000");
  await page.getByRole("button", { name: "Add transaction" }).click();
  await expect(
    page.locator("li", { hasText: "US client payment" }).getByText("+US$1,000.00"),
  ).toBeVisible();

  // Move USD into the CAD account: what left and what arrived.
  await page.getByRole("button", { name: "Transfer" }).click();
  await choose(page.locator("#tx-from"), "1020 · Wise USD (USD)");
  await choose(page.locator("#tx-to"), "1010 · RBC Chequing");
  await page.locator("#tx-memo").fill("Convert to CAD");
  await page.locator("#tx-amount").fill("500");
  await page.locator("#tx-received").fill("680");
  await expect(page.getByText("Your bank's rate: 1 USD = 1.36 CAD.")).toBeVisible();
  await expect(page.locator("#tx-rate")).toHaveCount(0);
  await page.getByRole("button", { name: "Add transaction" }).click();
  const conversion = page.locator("li", { hasText: "Convert to CAD" });
  await expect(conversion).toContainText("US$500.00");
  await expect(conversion.getByText("→ $680.00")).toBeVisible();

  await filterTo(page.getByLabel("Account", { exact: true }), ["1010 · RBC Chequing"]);
  await expect(
    page.locator("li", { hasText: "Convert to CAD" }).getByText("+$680.00"),
  ).toBeVisible();

  // The chart of accounts shows the USD account's balance in USD (1,000 in, 500 out).
  await page.getByRole("link", { name: "Chart of accounts", exact: true }).click();
  await expect(page.locator("li", { hasText: "Wise USD" })).toContainText("US$500.00");
});

test("sales tax: Ontario setup, HST on transactions and the filing report", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Sales tax", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Set up Canada: GST/HST" })).toBeVisible();
  await page.getByRole("button", { name: "Add 3 rates" }).click();
  await expect(page.getByText("3 rates added")).toBeVisible();
  await expect(page.getByText("HST 13% (Ontario)")).toBeVisible();

  // The registration started by the setup: add the (synthetic) number and file monthly.
  await page.getByRole("button", { name: /Canada Revenue Agency \(GST\/HST\)/ }).click();
  await page.locator("#reg-number").fill("123456789 RT0001");
  await choose(page.locator("#reg-frequency"), "Monthly");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Registration saved")).toBeVisible();
  await expect(page.getByText(/123456789 RT0001 · Files monthly/)).toBeVisible();

  // A $113 sale with HST included, and a $56.50 purchase with HST to claim back.
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  await page.getByRole("button", { name: "Add income" }).click();
  await choose(page.locator("#tx-money"), "1010 · RBC Chequing");
  await page.locator("#tx-memo").fill("Website sale");
  await choose(page.getByLabel("Category 1", { exact: true }), "4000 · Sales");
  await choose(page.getByLabel("Sales tax 1"), "HST 13% (Ontario)");
  await page.getByLabel("Amount 1").fill("113");
  await expect(page.getByText("Includes $13.00 HST 13% (Ontario) you collected.")).toBeVisible();
  await page.getByRole("button", { name: "Add transaction" }).click();
  await expect(page.getByText("Transaction added")).toBeVisible();

  await page.getByRole("button", { name: "Add expense" }).click();
  await choose(page.locator("#tx-money"), "1010 · RBC Chequing");
  await page.locator("#tx-memo").fill("Printer ink");
  await choose(page.getByLabel("Category 1", { exact: true }), "6250 · Office supplies");
  await choose(page.getByLabel("Sales tax 1"), "HST 13% (Ontario)");
  await page.getByLabel("Amount 1").fill("56.50");
  await expect(
    page.getByText("Includes $6.50 HST 13% (Ontario) you can claim back."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Add transaction" }).click();
  const ink = page.locator("li", { hasText: "Printer ink" });
  await expect(ink).toContainText("−$56.50");

  // Reopening shows the amount with tax included and the rate picked.
  await openTransaction(page, "Website sale");
  await expect(page.getByLabel("Amount 1")).toHaveValue("113");
  await expect(page.getByLabel("Sales tax 1")).toHaveText("HST 13% (Ontario)");
  await page.getByRole("button", { name: "Cancel" }).click();

  // The report for today: $13 collected, $6.50 to claim back, $6.50 owing.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(
    new Date(),
  );
  const slug = new URL(page.url()).pathname.split("/")[2];
  await page.goto(`/o/${slug}/accounting/reports/sales-tax?from=${today}&to=${today}`);
  await expect(page.getByText("Tax you collected").locator("..")).toContainText("$13.00");
  await expect(page.getByText("Tax you can claim back").locator("..")).toContainText("$6.50");
  await expect(page.getByText("You owe").locator("..")).toContainText("$6.50");
  await expect(page.locator("li", { hasText: "HST 13% (Ontario)" })).toContainText("$100.00");

  // The accountant's export: Wave's columns, one row per line, sales tax split out.
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  await page.getByRole("link", { name: "Export for accountant" }).click();
  await expect(page.getByRole("heading", { name: "Accounting transactions" })).toBeVisible();
  await expect(page.getByText("The first lines of the file")).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Download CSV" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/accounting-transactions.*\.csv$/);
  const csv = await readFile(await download.path(), "utf8");
  expect(csv).toContain(
    "Transaction ID,Transaction Date,Account Name,Transaction Description,Transaction Line Description,Amount (One column),Debit Amount (Two Column Approach),Credit Amount (Two Column Approach),Other Accounts for this Transaction",
  );
  const saleLine = csv.split("\r\n").find((l) => l.includes(",Sales,Website sale,"));
  expect(saleLine).toMatch(/,-100\.00,,100\.00,/);
  expect(saleLine).toMatch(/,100\.00,13\.00,[^,]*HST[^,]*,/);
});

test("searchable dropdowns: type to filter and pick with the keyboard", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  await page.getByRole("button", { name: "Add expense" }).click();
  const category = page.getByLabel("Category 1", { exact: true });
  await category.focus();
  // Typing on the closed dropdown opens it and starts the search.
  await page.keyboard.press("o");
  const search = page.getByPlaceholder("Search categories or codes");
  await expect(search).toHaveValue("o");
  await search.pressSequentially("ffice");
  const options = page.getByRole("listbox").getByRole("option");
  await expect(options).toHaveCount(1);
  await expect(options.first()).toHaveAccessibleName("6250 · Office supplies");
  await page.keyboard.press("Enter");
  await expect(category).toHaveText("6250 · Office supplies");
  // Codes match too, and an empty search says so.
  await category.click();
  await search.fill("6400");
  await expect(options).toHaveCount(1);
  await search.fill("zzzz");
  await expect(page.getByText("No category matches.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Add a transaction" })).toBeVisible();
});

test("import: a Wave export with contacts and receipts, a safe re-run and undo", async ({
  page,
}) => {
  // Synthetic data in Wave's export layout: a sale with HST and a card purchase.
  const csv = [
    "Transaction ID,Transaction Date,Account Name,Transaction Description,Transaction Line Description,Amount (One column),Debit Amount (Two Column Approach),Credit Amount (Two Column Approach),Customer,Vendor,Account Group,Account Type",
    "W-1,2026-08-03,Old Chequing,Website order 1001,,226.00,226.00,,Lakeside Studio,,Assets,Cash and Bank",
    "W-1,2026-08-03,Sales,Website order 1001,,-200.00,,200.00,Lakeside Studio,,Income,Income",
    "W-1,2026-08-03,GST/HST Payable,Website order 1001,HST,-26.00,,26.00,Lakeside Studio,,Liabilities & Credit Cards,Sales Taxes",
    "W-2,2026-08-04,Office Supplies,Paper and toner,,84.75,84.75,,,Paper Co,Expenses,Operating Expense",
    "W-2,2026-08-04,Old Visa,Paper and toner,,-84.75,,84.75,,Paper Co,Liabilities & Credit Cards,Credit Card",
  ].join("\n");
  const file = { name: "wave-transactions.csv", mimeType: "text/csv", buffer: Buffer.from(csv) };

  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Import", exact: true }).click();
  await expect(page.getByText("Bring your books with you")).toBeVisible();
  await page.getByRole("link", { name: "Start an import" }).click();
  await expect(page.getByText("How to export from Wave")).toBeVisible();
  await page.getByLabel("CSV file to import").setInputFiles(file);

  // Columns were recognised from Wave's names.
  await expect(page.getByText("Match the columns")).toBeVisible();
  await expect(page.locator("#col-entryRef")).toHaveText("Transaction ID");
  await expect(page.locator("#col-debit")).toHaveText("Debit Amount (Two Column Approach)");
  await expect(page.getByText(/2 transactions from/)).toBeVisible();
  await page.getByRole("button", { name: "Next: accounts" }).click();

  // Existing accounts are matched by name; the rest are created by type.
  await expect(
    page.getByText(/5 accounts in the file: 3 match accounts you have, 2 will be added/),
  ).toBeVisible();
  await expect(page.getByLabel("Where Old Visa goes")).toHaveText("New account: Credit card");
  await expect(page.getByLabel("Where Sales goes")).toHaveText("4000 · Sales");
  // Each account can show its transactions from the file, to help decide where it goes.
  const visa = page.locator("li", { hasText: "Old Visa" }).first();
  await visa.getByRole("button", { name: "Show transactions" }).click();
  await expect(visa.getByText("Paper and toner")).toBeVisible();
  await expect(visa.getByText("To Office Supplies")).toBeVisible();
  await page.getByRole("button", { name: "Next: review" }).click();

  await expect(page.getByText("Ready to import")).toBeVisible();
  // A customer list in Wave's layout adds their details (synthetic).
  await page.getByLabel("Customer or vendor lists").setInputFiles({
    name: "customers.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "customer_name,email,phone,account_number,city,province/state,country\nLakeside Studio,hi@lakeside.example,416-555-0100,XX99,Toronto,Ontario,Canada\n",
    ),
  });
  await expect(page.getByText("customers.csv")).toBeVisible();
  await page.getByRole("button", { name: "Import 2 transactions" }).click();
  await expect(page.getByRole("heading", { name: "2 transactions imported" })).toBeVisible();

  // The customer came in with the details from the list.
  await page.getByRole("link", { name: "Customers & vendors", exact: true }).click();
  await page.getByRole("link", { name: /Lakeside Studio/ }).click();
  await expect(page.getByText("hi@lakeside.example")).toBeVisible();

  // Receipt files named by date and merchant: one matches a transaction, one goes to the inbox.
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
    "base64",
  );
  await page.getByRole("link", { name: "Import", exact: true }).click();
  await page.getByLabel("Receipt files to import").setInputFiles([
    { name: "2026-08-04-Paper_Co.png", mimeType: "image/png", buffer: png },
    { name: "2026-08-20-Nowhere_Cafe.png", mimeType: "image/png", buffer: png },
  ]);
  await expect(page.getByText("2026-08-04-Paper_Co.png")).toBeVisible();
  await page.getByRole("button", { name: "Upload 2 receipts" }).click();
  await expect(page.getByText("1 attached, 1 in your inbox.")).toBeVisible();
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  await expect(
    page.locator("li", { hasText: "Paper and toner" }).getByText("1 file attached"),
  ).toBeAttached();

  // The imported sale shows on Transactions with its customer.
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  await expect(page.getByText("Website order 1001")).toBeVisible();
  await expect(page.getByText(/Lakeside Studio/).first()).toBeVisible();

  // Importing the same file again changes nothing.
  await page.getByRole("link", { name: "Import", exact: true }).click();
  await page.getByRole("link", { name: "Import from a file" }).click();
  await page.getByLabel("CSV file to import").setInputFiles(file);
  await page.getByRole("button", { name: "Next: accounts" }).click();
  await page.getByRole("button", { name: "Next: review" }).click();
  await page.getByRole("button", { name: "Import 2 transactions" }).click();
  await expect(page.getByRole("heading", { name: "0 transactions imported" })).toBeVisible();
  await expect(page.getByText("2 were already in your books")).toBeVisible();

  // Undo the first import: its transactions and new accounts go.
  await page.getByRole("link", { name: "Back to imports" }).click();
  const first = page.locator("li", { hasText: "2 transactions from" });
  await first.getByRole("button", { name: "Undo import" }).click();
  await first.getByRole("button", { name: "Click again to remove everything it added" }).click();
  await expect(page.getByText("Import undone: 2 transactions removed")).toBeVisible();
  await expect(first.getByText("Undone")).toBeVisible();
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  await expect(page.getByText("Website order 1001")).toHaveCount(0);
});

test("reconcile: tick to the statement balance, lock, undo and cancel", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Reconcile", exact: true }).click();
  await page.getByRole("link", { name: /1010 · RBC Chequing/ }).click();
  await expect(page.getByText("Start with your bank statement")).toBeVisible();
  await page.locator("#statementBalance").fill("0");
  await page.getByRole("button", { name: "Start reconciling" }).click();

  // Tick everything, then set the statement balance to what's cleared.
  // Each line shows the balance after it, as a bank statement does.
  await expect(page.getByText("Balance", { exact: true })).toBeVisible();
  await page.getByLabel("Tick all shown").check({ force: true });
  const cleared = page.locator("dt", { hasText: "Cleared" }).locator("..").locator("dd");
  await expect(cleared).not.toHaveText("$0.00");
  const balance = (await cleared.innerText()).replace(/[^0-9.\-−]/g, "").replace("−", "-");
  await page.getByRole("button", { name: "Edit statement" }).click();
  await page.locator("#edit-balance").fill(balance);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Difference $0.00")).toBeVisible();
  await page.getByRole("button", { name: "Finish reconciling" }).click();
  await expect(page.getByText("Reconciled", { exact: true })).toBeVisible();
  await expect(page.getByText(/Past reconciliations/)).toBeVisible();

  // Reconciled transactions show a lock: what the statement shows (date, amount, account)
  // stays, while the description, category and vendor can still change.
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  await expect(page.getByText(/Reconciled to the statement of/).first()).toBeAttached();
  await openTransaction(page, "Website sale");
  await expect(page.getByText(/This transaction is reconciled to your statement/)).toBeVisible();
  await expect(page.locator("#tx-date")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Remove", exact: true })).toHaveCount(0);
  await page.locator("#tx-memo").fill("Website sale, shop");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Transaction updated")).toBeVisible();
  // Let the toast go, so it doesn't cover the reconciliation's buttons further on.
  await expect(page.getByText("Transaction updated")).toBeHidden({ timeout: 10_000 });
  await openTransaction(page, "Website sale, shop");
  await expect(page.getByText(/This transaction is reconciled to your statement/)).toBeVisible();
  await page.keyboard.press("Escape");
  // Its journal entry opens the transaction again.
  await page
    .locator("li")
    .filter({ has: page.getByText("Website sale, shop", { exact: true }) })
    .first()
    .getByRole("button", { name: /^More for / })
    .click();
  await page.getByRole("menuitem", { name: /^Journal entry / }).click();
  await page.getByRole("link", { name: "Open transaction" }).click();
  await expect(page.getByText("Showing one transaction")).toBeVisible();
  await expect(page.getByText(/This transaction is reconciled to your statement/)).toBeVisible();
  await page.keyboard.press("Escape");

  // Undo reopens it; cancelling discards it.
  await page.getByRole("link", { name: "Reconcile", exact: true }).click();
  await page.getByRole("link", { name: /1010 · RBC Chequing/ }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Click again to reopen it" }).click();
  await expect(page.getByText("Reconciliation reopened")).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("button", { name: "Click again to discard" }).click();
  await expect(page.getByText("Reconciliation cancelled")).toBeVisible();
  await expect(page.getByText("Start with your bank statement")).toBeVisible();
});

test("banking: connect Wise, flag and merge duplicates, merge by hand, transfers, disconnect", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  // Already in the books by hand: the same card payment Wise is about to send.
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  await page.getByRole("button", { name: "Add expense" }).click();
  await choose(page.locator("#tx-money"), "1010 · RBC Chequing");
  await page.locator("#tx-memo").fill("Coffee with a client");
  await choose(page.getByLabel("Category 1", { exact: true }), "6250 · Office supplies");
  await page.getByLabel("Amount 1").fill("7.76");
  await page.getByRole("button", { name: "Add transaction" }).click();
  await expect(page.getByText("Transaction added")).toBeVisible();

  await page.getByRole("link", { name: "Banking", exact: true }).click();
  await expect(page).toHaveURL(/\/banking\/accounts$/);
  await expect(page.getByRole("heading", { name: "Connect Wise" })).toBeVisible();
  await page.getByRole("button", { name: "Connect Wise" }).click();

  // A wrong token is refused with a plain explanation.
  await page.getByLabel("API token").fill("e2e-wrong-token-0000-1111-2222");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText(/Wise didn't accept this API token/)).toBeVisible();

  // The right one goes straight to the only profile's balances.
  await page.getByLabel("API token").fill("e2e-wise-token-0000-1111-2222");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Choose what to bring in" })).toBeVisible();
  await choose(page.getByLabel("Account for the CAD balance"), "1010 · RBC Chequing");
  await choose(page.getByLabel("Account for the USD balance"), "New account “Wise USD”");
  await page.getByRole("button", { name: "Connect 2 balances" }).click();
  await expect(page.getByText("Wise connected")).toBeVisible();
  await expect(page.getByText(/2 new transactions to sort/)).toBeVisible();
  await expect(page.getByText(/1 might be a duplicate of one already in your books/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Wise · Example Trading Inc." })).toBeVisible();
  await expect(page.getByText(/Synced just now/)).toBeVisible();

  // Everything came in; the card payment is flagged beside the one entered by hand.
  await page.getByRole("link", { name: /1 possible duplicate/ }).click();
  await expect(page).toHaveURL(/status=duplicates/);
  const flagged = page.locator("li", { hasText: "Card transaction at Example Cafe" });
  const flag = flagged.getByRole("button", { name: /Possible duplicate/ });
  await expect(flag).toContainText("Coffee with a client");
  await flag.click();
  const review = page.getByRole("dialog");
  await expect(review.getByText("Already in your books", { exact: true })).toBeVisible();
  await review.getByRole("button", { name: "Merge", exact: true }).click();
  await expect(page.getByText("Merged", { exact: true })).toBeVisible();
  await expect(page.getByText("Card transaction at Example Cafe")).toHaveCount(0);

  // Syncing again brings in nothing new.
  await page.getByRole("link", { name: "Banking", exact: true }).click();
  await expect(page.getByText(/possible duplicate/)).toHaveCount(0);
  await page.getByRole("button", { name: "Sync now" }).click();
  await expect(page.getByText("Up to date")).toBeVisible();

  // The account has the hand-entered payment once, and the conversion as one transfer.
  await page.getByRole("link", { name: /RBC Chequing/ }).click();
  await expect(page.locator("li", { hasText: "Coffee with a client" })).toContainText("−$7.76");
  await expect(page.getByText("Card transaction at Example Cafe")).toHaveCount(0);
  await expect(page.locator("li", { hasText: "Converted 136.50 CAD to 100.00 USD" })).toHaveCount(
    1,
  );

  // Merging by hand: two with the same amount, account and category.
  await page.getByRole("button", { name: "Add expense" }).click();
  await choose(page.locator("#tx-money"), "1010 · RBC Chequing");
  await page.locator("#tx-memo").fill("Coffee entered twice");
  await choose(page.getByLabel("Category 1", { exact: true }), "6250 · Office supplies");
  await page.getByLabel("Amount 1").fill("7.76");
  await page.getByRole("button", { name: "Add transaction" }).click();
  await expect(page.getByText("Transaction added")).toBeVisible();
  const coffee = page.locator("li", { hasText: "Coffee with a client" });
  const twice = page.locator("li", { hasText: "Coffee entered twice" });
  const transfer = page.locator("li", { hasText: "Converted 136.50 CAD" });
  await coffee.getByRole("checkbox").check({ force: true });
  await transfer.getByRole("checkbox").check({ force: true });
  await expect(
    page.getByText("They need to be the same amount, in the same direction."),
  ).toBeVisible();
  await transfer.getByRole("checkbox").uncheck({ force: true });
  await twice.getByRole("checkbox").check({ force: true });
  await expect(page.getByText(/these can be merged/)).toBeVisible();
  await page.getByRole("button", { name: "Merge", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Merge", exact: true }).click();
  await expect(page.getByText("Merged", { exact: true })).toBeVisible();
  await expect(page.getByText("Coffee entered twice")).toHaveCount(0);
  await expect(coffee).toHaveCount(1);

  // A statement file from any bank: columns matched once, flagged duplicates, nothing twice.
  // (The first "Transaction added" may still be up: wait, so the next one is the only one.)
  await toastsGone(page);
  await page.getByRole("button", { name: "Add expense" }).click();
  await choose(page.locator("#tx-money"), "1010 · RBC Chequing");
  await page.locator("#tx-memo").fill("Team lunch");
  await choose(page.getByLabel("Category 1", { exact: true }), "6200 · Meals and entertainment");
  await page.getByLabel("Amount 1").fill("23.45");
  await page.getByRole("button", { name: "Add transaction" }).click();
  await expect(page.getByText("Transaction added")).toBeVisible();
  const transactionsUrl = page.url();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(
    new Date(),
  );
  const statement = {
    name: "statement.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      `Date,Description,Withdrawals,Deposits\n${today},Restaurant downtown,23.45,\n${today},Customer payment,,310.00\n`,
    ),
  };
  await page.getByRole("link", { name: "Banking", exact: true }).click();
  await page.getByRole("button", { name: "Upload a statement" }).click();
  const upload = page.getByRole("dialog");
  await choose(upload.locator("#statement-account"), "1010 · RBC Chequing");
  await upload.getByLabel("Statement file").setInputFiles(statement);
  await expect(upload.getByText("Customer payment")).toBeVisible();
  await upload.getByRole("button", { name: "Bring in 2 transactions" }).click();
  await expect(page.getByText(/2 new transactions to sort/)).toBeVisible();
  await expect(page.getByText(/1 might be a duplicate/)).toBeVisible();
  await expect(page.getByRole("heading", { name: /RBC Chequing · Statements/ })).toBeVisible();
  // The second time, the columns are remembered and nothing is added again.
  await page.getByRole("button", { name: "Upload statement" }).click();
  await upload.getByLabel("Statement file").setInputFiles(statement);
  await expect(upload.getByText(/the way you matched this account's statements/)).toBeVisible();
  await upload.getByRole("button", { name: "Bring in 2 transactions" }).click();
  await expect(page.getByText("Already in your books", { exact: true })).toBeVisible();

  // Disconnecting deletes the token and keeps what was brought in.
  await page.getByRole("button", { name: "Disconnect" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByText("Disconnected")).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect Wise" })).toBeVisible();
  await page.goto(transactionsUrl);
  await expect(page.getByText("Converted 136.50 CAD to 100.00 USD")).toBeVisible();
});

test("rules: categorize what's uncategorized, then new bank transactions as they arrive", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Banking", exact: true }).click();
  await page.getByRole("link", { name: "Rules", exact: true }).click();
  await expect(page.getByText("Let the regulars sort themselves")).toBeVisible();
  await page.getByRole("button", { name: "New rule" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("When the description contains").fill("restaurant");
  await choose(dialog.locator("#rule-direction"), "Money out only");
  await choose(dialog.locator("#rule-category"), "6200 · Meals and entertainment");
  // The statement uploaded earlier has "Restaurant downtown", still uncategorized.
  await expect(dialog.getByText("1 uncategorized transaction matches it today.")).toBeVisible();
  await dialog.getByRole("button", { name: "Save and categorize 1" }).click();
  await expect(page.getByText("Rule added")).toBeVisible();
  await expect(page.getByText("Categorized 1 transaction")).toBeVisible();

  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  const restaurant = page.locator("li", { hasText: "Restaurant downtown" });
  await expect(restaurant).toContainText("Meals and entertainment");
  await expect(restaurant.getByLabel(/Categorized by your rule/)).toBeVisible();

  // New ones from the bank arrive already categorized.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(
    new Date(),
  );
  await page.getByRole("link", { name: "Banking", exact: true }).click();
  await page.getByRole("button", { name: "Upload statement" }).click();
  const upload = page.getByRole("dialog");
  await upload.getByLabel("Statement file").setInputFiles({
    name: "october.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      `Date,Description,Withdrawals,Deposits\n${today},Restaurant uptown,41.10,\n`,
    ),
  });
  await upload.getByRole("button", { name: "Bring in 1 transaction" }).click();
  await expect(page.getByText(/1 was categorized by your rules/)).toBeVisible();

  // Any categorized transaction can become a rule.
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  await openTransaction(page, "Team lunch");
  await page.getByRole("link", { name: "Make a rule" }).click();
  await expect(page).toHaveURL(/banking\/rules\?text=Team/);
  await expect(page.getByLabel("When the description contains")).toHaveValue("Team lunch");
});

test("no bank account: choose it on Transactions; delete a journal entry", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  const postEntry = async (memo: string, debit: string, credit: string, amount: string) => {
    await page.getByRole("link", { name: "Journal entries", exact: true }).click();
    await page
      .getByRole("link", { name: /New (journal )?entry/ })
      .first()
      .click();
    await page.getByLabel("Description", { exact: true }).fill(memo);
    await choose(page.getByLabel("Account for line 1"), debit);
    await page.getByLabel("Debit").nth(0).fill(amount);
    await choose(page.getByLabel("Account for line 2"), credit);
    await page.getByLabel("Credit").nth(1).fill(amount);
    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(page.getByRole("heading", { name: memo })).toBeVisible();
  };
  // Like a bill imported against Wave's "Unknown Account": no bank side, so it needs one.
  await postEntry("Insurance bill", "6150 · Insurance", "4990 · Uncategorized income", "75");
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  await expect(page.getByText(/(doesn't|don't) say which account paid/)).toBeVisible();
  await page.getByRole("button", { name: "Show only these" }).last().click();
  const bill = page.locator("li", { hasText: "Insurance bill" });
  await expect(bill).toContainText("Choose account");
  await bill.getByText("Insurance bill").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/never said which account the money went through/)).toBeVisible();
  await choose(dialog.locator("#tx-money"), "1010 · RBC Chequing");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Transaction updated")).toBeVisible();
  await filterTo(page.getByRole("combobox", { name: "Status" }), []);
  await expect(page.locator("li", { hasText: "Insurance bill" })).toContainText("RBC Chequing");
  await expect(page.locator("li", { hasText: "Insurance bill" })).not.toContainText(
    "Choose account",
  );

  // Journal entries delete like anything else.
  await postEntry("Posted by mistake", "6150 · Insurance", "1010 · RBC Chequing", "10");
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText(/deleted/).first()).toBeVisible();
  await expect(page).toHaveURL(/\/accounting\/journal$/);
});

test("transfers: match a suggested pair, unmatch it, match two by hand", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  const add = async (
    kind: "income" | "expense",
    account: string,
    memo: string,
    category: string,
  ) => {
    // The previous "Transaction added" toast must be gone, or the next check sees two.
    await expect(page.getByText("Transaction added")).toHaveCount(0, { timeout: 10_000 });
    await page.getByRole("button", { name: `Add ${kind}` }).click();
    await choose(page.locator("#tx-money"), account);
    await page.locator("#tx-memo").fill(memo);
    await choose(page.getByLabel("Category 1", { exact: true }), category);
    await page.getByLabel("Amount 1").fill("250.37");
    await page.getByRole("button", { name: "Add transaction" }).click();
    await expect(page.getByText("Transaction added")).toBeVisible();
  };
  // Cash taken out of the bank and put in the cash box: two uncategorized transactions.
  await add("expense", "1010 · RBC Chequing", "ATM withdrawal", "6990 · Uncategorized expense");
  await add("income", "1000 · Cash on hand", "Cash float", "4990 · Uncategorized income");

  await expect(page.getByText(/possible transfers? between your accounts/)).toBeVisible();
  const atm = page.locator("li", { hasText: "ATM withdrawal" });
  await expect(atm.getByText("Possible transfer to Cash on hand")).toBeVisible();
  await atm.getByText("Possible transfer to Cash on hand").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Possible transfer", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Match as transfer" }).click();
  await expect(page.getByText("Matched as a transfer", { exact: true })).toBeVisible();
  await expect(page.locator("li", { hasText: "ATM withdrawal" })).toContainText(
    "RBC Chequing → Cash on hand",
  );
  await expect(page.locator("li", { hasText: "Cash float" })).toHaveCount(0);

  // Unmatching brings both back, and they aren't suggested together again.
  await openTransaction(page, "ATM withdrawal");
  await page.getByRole("button", { name: "Unmatch" }).click();
  await expect(page.getByText("Unmatched", { exact: true })).toBeVisible();
  await expect(page.locator("li", { hasText: "Cash float" })).toBeVisible();
  await expect(page.locator("li", { hasText: "ATM withdrawal" })).not.toContainText(
    "Possible transfer",
  );

  // Picked by hand: tick both, then Match.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page
    .locator("li", { hasText: "ATM withdrawal" })
    .getByLabel(/^Select/)
    .check({ force: true });
  await page
    .locator("li", { hasText: "Cash float" })
    .getByLabel(/^Select/)
    .check({ force: true });
  await expect(page.getByText(/can be matched as a transfer/)).toBeVisible();
  await page.getByRole("button", { name: "Match as transfer" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Match as transfer" }).click();
  await expect(page.getByText("Matched as a transfer", { exact: true })).toBeVisible();
  await expect(page.locator("li", { hasText: "ATM withdrawal" })).toContainText(
    "RBC Chequing → Cash on hand",
  );
});

test("rule suggestions: a payee categorized three times by hand becomes a rule", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  for (const amount of ["15.99", "15.99", "17.99"]) {
    await page.getByRole("button", { name: "Add expense" }).click();
    await choose(page.locator("#tx-money"), "1010 · RBC Chequing");
    await page.locator("#tx-memo").fill("NETFLIX.COM 866-579");
    await choose(
      page.getByLabel("Category 1", { exact: true }),
      "6100 · Software and subscriptions",
    );
    await page.getByLabel("Amount 1").fill(amount);
    await page.getByRole("button", { name: "Add transaction" }).click();
    await expect(page.getByText("Transaction added").first()).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await page.reload();
  await expect(page.getByText(/rules? suggested/)).toBeVisible();
  // A click while the reloaded list is still hydrating can be dropped on slow CI machines.
  await expect(async () => {
    await page.getByRole("link", { name: "See suggestions" }).click();
    await expect(page).toHaveURL(/\/banking\/rules$/, { timeout: 2_000 });
  }).toPass();

  const card = page.getByRole("listitem").filter({ hasText: "“netflix.com”" });
  await expect(card).toContainText("Software and subscriptions");
  await expect(card).toContainText("You categorized 3 like this");
  await card.getByRole("button", { name: "Make this rule" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("When the description contains")).toHaveValue("netflix.com");
  await dialog.getByRole("button", { name: "Add rule" }).click();
  await expect(page.getByText("Rule added")).toBeVisible();
  await expect(
    page.getByRole("listitem").filter({ hasText: "Make this rule" }).filter({ hasText: "netflix" }),
  ).toHaveCount(0);
  await expect(page.getByText("“netflix.com”")).toBeVisible();
});

test("company: profile, registration numbers, people, documents and the compliance calendar", async ({
  page,
}) => {
  const inDays = (n: number) => torontoDay(n);
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Profile", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Profile" })).toBeVisible();

  // Where and when it was incorporated sets the annual return.
  await page.getByRole("button", { name: "Edit" }).click();
  let dialog = page.getByRole("dialog");
  await choose(dialog.locator("#jurisdiction"), "Ontario (OBCA)");
  await dialog.getByLabel("Registered address").fill("1 King St W\nToronto ON");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Company details saved")).toBeVisible();
  await expect(page.getByText("Ontario (OBCA)")).toBeVisible();

  await page.getByRole("button", { name: "Add number" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Number").fill("123456789");
  await dialog.getByRole("button", { name: "Add number" }).click();
  await expect(page.getByText("Number added")).toBeVisible();
  await expect(page.getByText("123456789")).toBeVisible();

  await page.getByRole("button", { name: "Add person" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill("Sam Director");
  await dialog.getByLabel("Ownership (optional)").fill("100");
  await dialog.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByText("Person added")).toBeVisible();
  await expect(page.getByText("100%")).toBeVisible();

  // A document with an expiry date goes on the calendar.
  await page.getByRole("link", { name: "Documents", exact: true }).click();
  await page.getByRole("button", { name: "Add a document" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Document file").setInputFiles({
    name: "insurance.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"),
  });
  await dialog.getByLabel("Name").fill("Insurance certificate");
  await dialog.getByLabel("Expires on (optional)").fill(inDays(20));
  await dialog.getByRole("button", { name: "Add document" }).click();
  await expect(page.getByText("Document added")).toBeVisible();
  await expect(page.getByText("Expires in 20 days")).toBeVisible();

  await page.getByRole("link", { name: "Compliance calendar", exact: true }).click();
  await expect(page.getByText("File the T2 corporate income tax return").first()).toBeVisible();
  await expect(page.getByText("File the annual return").first()).toBeVisible();
  await expect(page.getByText("Insurance certificate expires")).toBeVisible();

  await page.getByRole("button", { name: "Add an item" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("What's due?").fill("Renew business licence");
  await dialog.getByLabel("Due on", { exact: false }).fill(inDays(10));
  await choose(dialog.locator("#item-recurrence"), "Once");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Added to the calendar")).toBeVisible();
  const licence = page.getByRole("listitem").filter({ hasText: "Renew business licence" });
  await expect(licence).toContainText("In 10 days");
  await licence.getByRole("button", { name: /as done$/ }).click();
  await expect(page.getByText("Marked as done")).toBeVisible();

  // Home shows the next few open items (at most 5, overdue first), without the done one. Which
  // ones depends on today's date (filings due around now can fill it), so the insurance
  // certificate is checked on the calendar above.
  await page.getByRole("link", { name: "Home", exact: true }).click();
  const comingUp = page.locator("section", { hasText: "Coming up" }).getByRole("listitem");
  await expect(comingUp.first()).toBeVisible();
  expect(await comingUp.count()).toBeLessThanOrEqual(5);
  await expect(comingUp.filter({ hasText: "Renew business licence" })).toHaveCount(0);
});

test("commerce: connect Amazon Seller Central, choose marketplaces, test and disconnect", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Features", exact: true }).click();
  await page.locator("#module-commerce").click();
  await expect(page.getByText("Commerce switched on")).toBeVisible();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  // No channel yet: choose where you sell.
  await page.getByRole("button", { name: /^Amazon/ }).click();

  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("LWA client ID")
    .fill("amzn1.application-oa2-client.e2e0000000000000000000000000000");
  await dialog.getByLabel("LWA client secret").fill("e2e-client-secret-000000");
  // A token that looks right but Amazon refuses.
  await dialog.getByLabel("Refresh token").fill("Atzr|wrong-token");
  await dialog.getByRole("button", { name: "Check and connect" }).click();
  await expect(page.getByText(/didn't accept the refresh token/)).toBeVisible();
  await dialog.getByLabel("Refresh token").fill("Atzr|e2e-refresh-token-0000");
  await dialog.getByRole("button", { name: "Check and connect" }).click();
  await expect(page.getByText("Amazon connected")).toBeVisible();
  await expect(page.getByText("Selling in 1 marketplace")).toBeVisible();

  // Each marketplace is a channel with its own page; the account's credentials are on it.
  await expect(page.getByRole("link", { name: /^Amazon\.com/ })).toContainText("Switched off");
  await page.getByRole("link", { name: /^Amazon\.ca/ }).click();
  await expect(page.getByRole("heading", { name: "Amazon.ca" })).toBeVisible();

  // Where the seller sells starts switched on; elsewhere starts off.
  await expect(page.getByText("Maple Goods Store", { exact: false })).toBeVisible();
  await expect(page.getByLabel("Bring in orders from Amazon.ca")).toBeChecked();
  await expect(page.getByLabel("Bring in orders from Amazon.com")).not.toBeChecked();
  await page.getByLabel("Bring in orders from Amazon.com").click();
  await expect(page.getByLabel("Bring in orders from Amazon.com")).toBeChecked();

  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByText("Amazon answered")).toBeVisible();

  // It isn't a bank: Bank accounts doesn't list it.
  await page.getByRole("link", { name: "Bank accounts", exact: true }).click();
  await expect(page.getByText("Amazon Seller Central")).toHaveCount(0);

  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await page.getByRole("link", { name: /^Amazon\.ca/ }).click();
  await page.getByRole("button", { name: "Disconnect" }).click();
  await page.getByRole("button", { name: "Click again to disconnect" }).click();
  await expect(page.getByText("Disconnected", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Add your first channel" })).toBeVisible();
});

test("commerce: remove an Amazon account connected by mistake", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await page.getByRole("button", { name: /^Amazon/ }).click();
  const connect = page.getByRole("dialog");
  await connect
    .getByLabel("LWA client ID")
    .fill("amzn1.application-oa2-client.e2e0000000000000000000000000000");
  await connect.getByLabel("LWA client secret").fill("e2e-client-secret-000000");
  await connect.getByLabel("Refresh token").fill("Atzr|e2e-refresh-token-0000");
  await connect.getByRole("button", { name: "Check and connect" }).click();
  await expect(page.getByText("Amazon connected")).toBeVisible();
  await page.getByRole("link", { name: /^Amazon\.ca/ }).click();

  // It says what goes and what stays, then every marketplace on the account is gone.
  await page.getByRole("button", { name: "Remove account" }).click();
  const confirm = page.getByRole("dialog");
  await expect(confirm.getByText(/issued invoices don't change/)).toBeVisible();
  await confirm.getByRole("button", { name: "Remove account" }).click();
  await expect(page.getByText("Amazon account removed")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Add your first channel" })).toBeVisible();
});

test("commerce: bring in Amazon orders, find one by SKU and open it", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  // Connect again (the test before removed it): the marketplaces start as Amazon has them.
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await page.getByRole("button", { name: /^Amazon/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("LWA client ID")
    .fill("amzn1.application-oa2-client.e2e0000000000000000000000000000");
  await dialog.getByLabel("LWA client secret").fill("e2e-client-secret-000000");
  await dialog.getByLabel("Refresh token").fill("Atzr|e2e-refresh-token-0000");
  await dialog.getByRole("button", { name: "Check and connect" }).click();
  await expect(page.getByText("Amazon connected")).toBeVisible();
  await page.getByRole("link", { name: /^Amazon\.ca/ }).click();
  await expect(page.getByLabel("Bring in orders from Amazon.ca")).toBeChecked();

  // First time: choose the start date, then the orders come in (two pages, then their items).
  await page.getByRole("link", { name: "Orders", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Bring in your orders" })).toBeVisible();
  const start = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  await page.getByLabel("Bring in orders placed from").fill(start);
  await page.getByRole("button", { name: /^Bring in orders from/ }).click();
  await expect(page.getByText("4 orders brought in")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Maple leaf ceramic mug")).toBeVisible();
  await expect(page.getByText("Pine forest candle")).toBeVisible();
  await expect(page.getByText("To ship", { exact: true })).toBeVisible();
  await expect(page.getByText("Cancelled", { exact: true }).last()).toBeVisible();
  // Sales leave out the cancelled order.
  await expect(page.getByText("$91.68")).toBeVisible();

  // The refund Amazon posted shows in red, and the Refunded tab finds the order.
  await expect(page.getByText("Partly refunded", { exact: true })).toHaveCount(1);
  await page.getByRole("link", { name: "Refunded", exact: true }).click();
  await expect(page.getByText("Maple leaf ceramic mug")).toBeVisible();
  await expect(page.getByText("Pine forest candle")).toHaveCount(0);

  // Wait for each page before the next step: typing into the Refunded page's search while
  // "All orders" is still loading would search the refunded orders.
  await page.getByRole("link", { name: "All orders", exact: true }).click();
  await expect(page).not.toHaveURL(/status=/);
  await page.getByLabel("Search orders").fill("PINE-CANDLE");
  await page.getByLabel("Search orders").press("Enter");
  await expect(page).toHaveURL(/q=PINE-CANDLE/);
  await expect(page.getByText("Maple leaf ceramic mug")).toHaveCount(0);
  await expect(page.getByText("Pine forest candle")).toBeVisible();

  await page.getByRole("link", { name: "Orders", exact: true }).click();
  await page.getByText("Maple leaf ceramic mug").click();
  await expect(page.getByRole("heading", { name: "Order 702-1000001-0000001" })).toBeVisible();
  await expect(page.getByText("SKU MAPLE-MUG · ASIN B0E2E00001")).toBeVisible();
  await expect(page.getByText("Prime", { exact: true })).toBeVisible();
  await expect(page.getByText("Partly refunded", { exact: true })).toBeVisible();
  await expect(page.getByText("SKU MAPLE-MUG · 1 unit")).toBeVisible();
  await expect(page.getByText("($22.59)").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Open in Seller Central" })).toHaveAttribute(
    "href",
    "https://sellercentral.amazon.ca/orders-v3/order/702-1000001-0000001",
  );

  // Running it again finds nothing new.
  await page.getByRole("link", { name: "Orders", exact: true }).first().click();
  await page.getByRole("button", { name: "Bring in new orders" }).click();
  await expect(page.getByText("Your orders are up to date")).toBeVisible({ timeout: 30_000 });
});

test("inventory: products from the SKUs on orders, and a 2-pack linked by hand", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Features", exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/modules/);
  await page.locator("#module-inventory").click();
  await expect(page.getByText("Inventory switched on")).toBeVisible();
  // The sidebar shows a module's pages once you're in it: Inventory opens on Products.
  await page.getByRole("link", { name: "Inventory", exact: true }).click();
  await expect(page).toHaveURL(/\/inventory\/products/);
  await expect(page.getByRole("heading", { name: "Products", exact: true })).toBeVisible();

  // The SKUs on the orders brought in earlier wait to be linked.
  const unlinked = page.getByRole("region", {
    name: "SKUs that aren't linked to a product yet",
  });
  const sku = (name: string) => unlinked.getByRole("listitem", { name, exact: true });
  await expect(sku("MAPLE-MUG")).toBeVisible();
  await expect(sku("PINE-CANDLE")).toBeVisible();
  await expect(sku("BIRCH-COASTER")).toBeVisible();

  // Amazon's stock brings in a variation that has never been ordered.
  await unlinked.getByRole("button", { name: "Check Amazon for all SKUs" }).click();
  await expect(page.getByText("2 SKUs checked with Amazon")).toBeVisible();
  await expect(sku("MAPLE-MUG-XL")).toContainText("No orders yet · 12 at Amazon");
  await expect(sku("MAPLE-MUG")).toContainText("40 at Amazon");

  // One click makes a product named after the listing, with the SKU linked.
  await sku("MAPLE-MUG").getByRole("button", { name: "Create product" }).click();
  await expect(page.getByText("Maple leaf ceramic mug added")).toBeVisible();
  await expect(sku("MAPLE-MUG")).toHaveCount(0);
  const mug = page.getByRole("listitem", { name: "Maple leaf ceramic mug", exact: true });
  await expect(mug.getByText("MAPLE-MUG", { exact: true }).first()).toBeVisible();

  // Link the candle listing to it by hand, as a 2-pack.
  await mug.getByRole("button", { name: "Edit Maple leaf ceramic mug" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Marketplace SKU", { exact: true }).fill("PINE-CANDLE");
  await dialog.getByLabel("Units in one listing", { exact: true }).fill("2");
  await dialog.getByRole("button", { name: "Link SKU" }).click();
  await expect(page.getByText("PINE-CANDLE linked")).toBeVisible();
  await expect(dialog.getByText("2 units per listing")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // 2 mugs + one 2-pack sold = 4 units. Both SKUs show on the product (the pack as ×2); when
  // the row is full, the second waits behind "+1 more", which shows them all.
  await expect(mug.getByText("4", { exact: true })).toBeVisible();
  const all = mug.getByRole("button", {
    name: "Show all 2 marketplace SKUs for Maple leaf ceramic mug",
  });
  const behindMore = await all.isVisible();
  if (behindMore) await all.click();
  const skus = behindMore ? page.getByRole("dialog") : mug;
  await expect(skus.getByText("×2")).toBeVisible();
  await expect(skus.getByText(/PINE-CANDLE/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sku("PINE-CANDLE")).toHaveCount(0);
  await expect(sku("BIRCH-COASTER")).toBeVisible();
});

test("purchase orders: draft, send, a partial delivery, then the rest", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Inventory", exact: true }).click();
  await expect(page).toHaveURL(/\/inventory\/products/);
  await page.getByRole("link", { name: "Purchase orders", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Purchase orders", exact: true })).toBeVisible();
  await expect(page.getByText("No purchase orders yet")).toBeVisible();

  // A draft: 120 mugs at 2.45 from the vendor added earlier, with a supplier reference.
  await page.getByRole("link", { name: "New purchase order" }).click();
  await expect(page).toHaveURL(/\/purchase-orders\/new/);
  await choose(page.getByLabel("Supplier", { exact: true }), "Office Depot");
  await page.getByLabel("Supplier's reference (optional)").fill("PI-2026-118");
  await choose(page.getByLabel("Product 1", { exact: true }), "Maple leaf ceramic mug");
  await page.getByLabel("Quantity 1", { exact: true }).fill("120");
  await page.getByLabel("Cost of one 1", { exact: true }).fill("2.45");
  await expect(page.getByLabel("Line total 1", { exact: true })).toHaveValue("294.00");
  await expect(page.getByLabel("Order total")).toHaveValue("294.00");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("PO-0001 created")).toBeVisible();
  await expect(page).toHaveURL(/\/purchase-orders\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "PO-0001 · Office Depot" })).toBeVisible();

  // Sent to the supplier, then 50 arrive.
  await page.getByRole("button", { name: "Mark as sent" }).click();
  await expect(page.getByText("PO-0001 marked as sent")).toBeVisible();
  await page.getByRole("button", { name: "Record a delivery" }).click();
  const delivery = page.getByRole("dialog");
  await expect(delivery.getByText("120 still to come")).toBeVisible();
  await delivery.getByLabel("Arrived: Maple leaf ceramic mug").fill("50");
  await delivery.getByRole("button", { name: "Record delivery" }).click();
  await expect(page.getByText("Delivery recorded")).toBeVisible();
  await expect(page.getByText("50 of 120 units have arrived.")).toBeVisible();

  // More than is still to come is refused; the rest arrives.
  await page.getByRole("button", { name: "Record a delivery" }).click();
  await expect(delivery.getByText("70 still to come")).toBeVisible();
  await delivery.getByLabel("Arrived: Maple leaf ceramic mug").fill("71");
  await delivery.getByRole("button", { name: "Record delivery" }).click();
  await expect(delivery.getByText("Only 70 still to come.")).toBeVisible();
  await delivery.getByLabel("Arrived: Maple leaf ceramic mug").fill("70");
  await delivery.getByRole("button", { name: "Record delivery" }).click();
  await expect(page.getByText("Everything on this order has arrived.").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Record a delivery" })).toHaveCount(0);

  // All orders by default; it's in the Received tab, not Open.
  await page.getByRole("link", { name: "Purchase orders", exact: true }).first().click();
  await expect(page).toHaveURL(/\/purchase-orders$/);
  await expect(page.getByRole("link", { name: "PO-0001, Office Depot" })).toBeVisible();
  await page.getByRole("link", { name: "Open", exact: true }).click();
  await expect(page).toHaveURL(/status=open/);
  await expect(page.getByText("Nothing on order")).toBeVisible();
  await page.getByRole("link", { name: "Received", exact: true }).click();
  await expect(page).toHaveURL(/status=received/);
  await expect(page.getByRole("link", { name: "PO-0001, Office Depot" })).toBeVisible();
});

test("landed cost: freight on a delivery, then the stock lots", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Inventory", exact: true }).click();
  await page.getByRole("link", { name: "Purchase orders", exact: true }).click();
  await page.getByRole("link", { name: "Received", exact: true }).click();
  await page.getByRole("link", { name: "PO-0001, Office Depot" }).click();

  // Both deliveries were costed at the order price when they arrived.
  const costLinks = page.getByRole("link", { name: /^Landed cost of the delivery on/ });
  await expect(costLinks).toHaveCount(2);
  await expect(page.getByText("$171.50")).toBeVisible();
  await costLinks.first().click();
  await expect(
    page.getByRole("heading", { name: /^Landed cost of the .* delivery$/ }),
  ).toBeVisible();
  await expect(page.getByText("No extra costs yet.")).toBeVisible();

  // The arrival date can be fixed later, but never to before the order was placed.
  await page.getByRole("button", { name: "Change arrival date" }).click();
  const when = page.getByRole("dialog");
  await when.getByLabel("Arrived on", { exact: true }).fill("2020-01-01");
  await when.getByRole("button", { name: "Change date" }).click();
  await expect(when.getByText("A delivery can't arrive before the order date.")).toBeVisible();
  await when.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // $35 of freight on the 70 mugs: split by units (the mug has no weight yet).
  await page.getByRole("button", { name: "Add a cost" }).click();
  await page.getByLabel("Amount 1", { exact: true }).fill("35");
  const lot = page.getByRole("listitem", { name: "Lot: Maple leaf ceramic mug" });
  await expect(lot.getByText("$2.95")).toBeVisible();
  await page.getByRole("button", { name: "Save landed cost" }).click();
  await expect(page.getByText("Landed cost saved")).toBeVisible();
  await expect(page).toHaveURL(/\/purchase-orders\/[0-9a-f-]{36}$/);
  await expect(page.getByText("$206.50")).toBeVisible();

  // The stock lots: 50 at $2.45, then 70 at $2.95, oldest first.
  await page.getByRole("link", { name: "Stock lots", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Stock lots", exact: true })).toBeVisible();
  const mug = page.getByRole("region", { name: "Maple leaf ceramic mug" });
  await expect(mug.getByText("120 units received")).toBeVisible();
  await expect(mug.getByText("$2.7417")).toBeVisible();
  const lots = mug.getByRole("listitem");
  await expect(lots.nth(0)).toContainText("$2.45");
  await expect(lots.nth(1)).toContainText("$2.95");
});

test("cost of goods sold: opening stock, then each month by marketplace", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Inventory", exact: true }).click();
  await page.getByRole("link", { name: "Stock lots", exact: true }).click();

  // Stock on hand before Bookalyze: 10 mugs at $2.00, counted at the start of the year.
  await page.getByRole("button", { name: "Add opening stock" }).click();
  const dialog = page.getByRole("dialog");
  await choose(dialog.getByLabel("Product", { exact: true }), "Maple leaf ceramic mug");
  await dialog.getByLabel("How many", { exact: true }).fill("10");
  await dialog.getByLabel("Cost of one (CAD)", { exact: true }).fill("2");
  await dialog.getByLabel("Counted on", { exact: true }).fill("2026-01-01");
  await dialog.getByLabel("Note (optional)", { exact: true }).fill("FBA count");
  await dialog.getByRole("button", { name: "Add stock" }).click();
  await expect(page.getByText("Opening stock added")).toBeVisible();
  const mug = page.getByRole("region", { name: "Maple leaf ceramic mug" });
  await expect(mug.getByText("130 units received")).toBeVisible();
  const opening = mug.getByRole("listitem").first();
  await expect(opening).toContainText("Opening stock · FBA count");
  await expect(opening).toContainText("$2.00");

  // The months with sales, each marketplace with where it stands.
  await page.getByRole("link", { name: "Cost of goods sold", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Cost of goods sold", exact: true }),
  ).toBeVisible();
  const row = page.getByRole("listitem", { name: /on Amazon\.ca$/ }).first();
  await expect(row).toBeVisible();
  await expect(row.getByText(/In progress|Ready|Needs attention|Waiting/)).toBeVisible();
  // The coaster is sold but not linked: it's named wherever a month is checked.
  await expect(page.getByText(/on unlinked SKUs/).first()).toBeVisible();

  // Opening stock nothing was sold from yet can be removed again.
  await page.getByRole("link", { name: "Stock lots", exact: true }).click();
  await page.getByRole("button", { name: /^Remove opening stock from/ }).click();
  await expect(page.getByText("Opening stock removed")).toBeVisible();
  await expect(mug.getByText("120 units received")).toBeVisible();
});

test("stock movements: Amazon's inventory ledger, returns and losses", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Inventory", exact: true }).click();
  await page.getByRole("link", { name: "Stock movements", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Stock movements", exact: true })).toBeVisible();
  await expect(page.getByText(/Not brought in yet/)).toBeVisible();

  // Amazon makes the report, and its rows come in once (asking again adds nothing).
  await page.getByRole("button", { name: "Bring in from Amazon" }).click();
  await expect(page.getByText("4 movements brought in")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/^In through .* · 4 movements$/)).toBeVisible();
  const mug = page
    .getByRole("region", { name: /^Movements in / })
    .first()
    .getByRole("listitem", { name: "MAPLE-MUG", exact: true });
  await expect(mug).toContainText("Maple leaf ceramic mug");
  await expect(mug).toContainText("+1");
  await expect(mug).toContainText("-2");
  await page.getByRole("button", { name: "Bring in from Amazon" }).click();
  await expect(page.getByText("Ledger up to date")).toBeVisible({ timeout: 30_000 });

  // What your lots say against what Amazon holds to sell (from its FBA inventory).
  const compare = page.getByRole("region", { name: "Your stock against Amazon's" });
  const row = compare.getByRole("listitem", { name: "Maple leaf ceramic mug", exact: true });
  await expect(row).toContainText("120");
  await expect(row).toContainText("40");

  // The month on Cost of goods sold counts the return and the net loss.
  await page.getByRole("link", { name: "Cost of goods sold", exact: true }).click();
  await expect(page.getByText(/1 returned · 1 lost or damaged/).first()).toBeVisible();
});

test("bundles: one listing that holds several products", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Inventory", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Products", exact: true })).toBeVisible();

  // A coaster product, then the coaster listing as a set: 2 coasters and a mug.
  await page.getByRole("button", { name: "Add product" }).first().click();
  const add = page.getByRole("dialog");
  await add.getByLabel("Name", { exact: true }).fill("Birch coaster");
  await add.getByRole("button", { name: "Add product" }).click();
  await expect(page.getByText("Birch coaster added")).toBeVisible();

  const unlinked = page.getByRole("region", { name: "SKUs that aren't linked to a product yet" });
  await unlinked
    .getByRole("listitem", { name: "BIRCH-COASTER", exact: true })
    .getByRole("button", { name: "Bundle" })
    .click();
  const bundle = page.getByRole("dialog");
  await expect(bundle.getByRole("heading", { name: "Make BIRCH-COASTER a bundle" })).toBeVisible();
  await choose(bundle.getByLabel("Bundle product 1", { exact: true }), "Birch coaster");
  await bundle.getByLabel("How many of product 1", { exact: true }).fill("2");
  await choose(bundle.getByLabel("Bundle product 2", { exact: true }), "Maple leaf ceramic mug");
  await bundle.getByRole("button", { name: "Save bundle" }).click();
  await expect(page.getByText("BIRCH-COASTER is a bundle now")).toBeVisible();
  await expect(unlinked.getByRole("listitem", { name: "BIRCH-COASTER", exact: true })).toHaveCount(
    0,
  );

  // Both products carry the listing, marked as a bundle; the coaster set sold once = 2 coasters.
  const coaster = page.getByRole("listitem", { name: "Birch coaster", exact: true });
  await expect(coaster.getByText("BIRCH-COASTER")).toBeVisible();
  await expect(coaster.getByText("bundle", { exact: true })).toBeVisible();
  const mug = page.getByRole("listitem", { name: "Maple leaf ceramic mug", exact: true });
  await expect(mug.getByText("bundle", { exact: true })).toBeVisible();
});

test("prices: Amazon prices next to cost, a change with its profit, and a refusal", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Inventory", exact: true }).click();
  await page.getByRole("link", { name: "Prices", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Prices", exact: true })).toBeVisible();

  // The seller ID comes from the listing's own offer; then each linked SKU's price comes in.
  await page.getByRole("button", { name: "Check Amazon for prices" }).click();
  await expect(page.getByText(/prices? checked with Amazon/)).toBeVisible({ timeout: 30_000 });
  const mug = page.getByRole("listitem", { name: "MAPLE-MUG on Amazon.ca" });
  await expect(mug.getByText("$24.99")).toBeVisible();
  await expect(mug.getByText("No cost yet")).toHaveCount(0);

  // Amazon's fees (15% + $3.00 FBA in the stand-in) now and at the new price, then send it.
  await mug.getByRole("button", { name: "Change price" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("New price", { exact: true }).fill("21.99");
  await expect(dialog.getByText("Amazon fees (FBA)")).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByText("($6.75)")).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByText("($6.30)")).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByText(/^-?\d+\.\d%$/).first()).toBeVisible();
  await dialog.getByRole("button", { name: "Update on Amazon" }).click();
  await expect(page.getByText("New price sent to Amazon")).toBeVisible({ timeout: 15_000 });
  await expect(mug.getByText("Updating")).toBeVisible();
  await expect(mug.getByText("$21.99")).toBeVisible();

  // A big cut asks first; Amazon refuses a price under the listing's minimum, in its words.
  const candle = page.getByRole("listitem", { name: "PINE-CANDLE on Amazon.ca" });
  await candle.getByRole("button", { name: "Change price" }).click();
  await dialog.getByLabel("New price", { exact: true }).fill("3");
  await expect(dialog.getByText(/% lower than now/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Update on Amazon" })).toBeDisabled();
  await dialog
    .getByRole("checkbox", { name: "Yes, change it by this much" })
    .check({ force: true });
  await dialog.getByRole("button", { name: "Update on Amazon" }).click();
  await expect(page.getByText("Amazon didn't change the price")).toBeVisible({ timeout: 15_000 });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(candle.getByText("Not changed")).toBeVisible();
  await expect(candle.getByText(/below your minimum price/)).toBeVisible();
});

test("reviews: ask for a review by hand, then turn on automatic requests", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Features", exact: true }).click();
  await page.locator("#module-reviews").click();
  await expect(page.getByText("Review requests switched on")).toBeVisible();

  // Both shipped orders can be asked: the mug (delivered a week ago) and the coaster set, shipped
  // by Amazon (FBA) with no delivery dates, so its window is estimated from the purchase day.
  await page.getByRole("link", { name: "Requests", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Review requests" })).toBeVisible();
  const mug = page.getByRole("listitem").filter({ hasText: "Maple leaf ceramic mug" });
  await expect(mug.getByText(/^Can be asked until/)).toBeVisible();
  const coaster = page.getByRole("listitem").filter({ hasText: "Birch bark coaster set" });
  await expect(coaster.getByText(/^Can be asked until about/)).toBeVisible();
  // The mug was partly refunded (the orders sync found it): it's left out, with no request.
  await mug.getByRole("button", { name: "Ask now" }).click();
  await expect(page.getByText("Refunded or returned").first()).toBeVisible({ timeout: 30_000 });

  // The coaster's order page asks Amazon by itself, and Amazon takes a request.
  await coaster.getByRole("link").first().click();
  await expect(page.getByRole("heading", { name: "Review request" })).toBeVisible();
  await expect(page.getByText("Ready to ask", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByText(/Amazon is taking a review request for this order now/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Ask for a review now" }).click();
  await expect(page.getByText("Review request sent")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "All review requests" }).click();
  await page.getByRole("link", { name: /^Requested/ }).click();
  await expect(page.getByText(/Requested .* · By hand/)).toBeVisible();

  // Automatic requests: on, from today, leaving out business orders.
  await page.getByRole("link", { name: "Automatic requests", exact: true }).first().click();
  await page.getByLabel("Ask every buyer automatically").click();
  await expect(page.getByText(/^On: 7 days after delivery/)).toBeVisible();
  await page.getByLabel("Skip business orders").click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Automatic requests are on")).toBeVisible();

  // The Orders list and the order show the request.
  await page.getByRole("link", { name: "Orders", exact: true }).click();
  await expect(page.getByText("Review requested", { exact: true })).toBeVisible();
  await page.getByText("Birch bark coaster set").click();
  await expect(page.getByRole("heading", { name: "Review request" })).toBeVisible();
  await expect(page.getByText("Requested", { exact: true })).toBeVisible();
});

test("settlements: bring in Amazon's settlement report, see the payout, and upload an older one", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Settlements", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Settlements" })).toBeVisible();
  await page.getByRole("button", { name: "Bring in settlements" }).click();
  await expect(page.getByText("1 settlement brought in")).toBeVisible({ timeout: 30_000 });

  // The payout and what makes it up, in plain words.
  await page
    .getByRole("link", { name: /Amazon\.ca/ })
    .first()
    .click();
  await expect(page.getByText("What makes up the payout")).toBeVisible();
  await expect(page.getByText("Paid to you")).toBeVisible();
  await expect(page.getByText("$26.03").first()).toBeVisible();
  await expect(page.getByText("Referral fee").first()).toBeVisible();
  await expect(page.getByText("Sponsored ads")).toBeVisible();
  await expect(page.getByText("Held back this period")).toBeVisible();

  // An older settlement, uploaded as Amazon's flat file (read in the browser).
  await page.getByRole("link", { name: "Settlements", exact: true }).first().click();
  const header =
    "settlement-id\tsettlement-start-date\tsettlement-end-date\tdeposit-date\ttotal-amount\tcurrency\ttransaction-type\torder-id\tmarketplace-name\tamount-type\tamount-description\tamount";
  const file = [
    header,
    "10000000000\t2026-08-01 07:00:00 UTC\t2026-08-15 07:00:00 UTC\t2026-08-17 07:00:00 UTC\t10.00\tCAD",
    "10000000000\t\t\t\t\t\tOrder\t702-0000009-0000009\tAmazon.ca\tItemPrice\tPrincipal\t15.00",
    "10000000000\t\t\t\t\t\tOrder\t702-0000009-0000009\tAmazon.ca\tItemFees\tCommission\t-5.00",
  ].join("\n");
  await page.getByLabel("Settlement files").setInputFiles({
    name: "settlement-august.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(file),
  });
  await expect(page.getByText("1 settlement added")).toBeVisible();
  await expect(page.getByRole("link", { name: /Aug 1, 2026/ })).toBeVisible();

  // Choose the accounts (suggested from their names), then post the Amazon settlement.
  await page.getByRole("link", { name: "How settlements post" }).click();
  await expect(page.getByText(/Suggested from your accounts' names/)).toBeVisible();
  for (const kind of [
    "Amazon clearing (the payout)",
    "Sales tax",
    "Held back and released",
    "Other",
  ]) {
    await choose(page.getByRole("combobox", { name: kind, exact: true }), "1000 · Cash on hand");
  }
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Settlements post with these accounts from now on.")).toBeVisible();
  await page
    .getByRole("link", { name: /Amazon\.ca/ })
    .first()
    .click();
  await expect(page.getByRole("columnheader", { name: "Debit" })).toBeVisible();
  await page.getByRole("button", { name: "Post to books" }).click();
  await expect(page.getByText(/Posted as JE-/)).toBeVisible();
  await expect(page.getByText(/No deposit of \$26\.03 found/)).toBeVisible();

  // The payout reaches the bank, recorded as sales (the Wave way): it's found and matched.
  await page.getByRole("link", { name: "Chart of accounts", exact: true }).click();
  await page.getByRole("button", { name: "Add account" }).click();
  await page.getByLabel("Name").fill("Main chequing");
  await page.getByLabel("Code (optional)").fill("1045");
  await choose(page.locator("#currency"), /^CAD · /);
  await page.getByRole("button", { name: "Add account" }).last().click();
  await expect(page.getByText("Account added")).toBeVisible();
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  await page.getByRole("button", { name: "Add income" }).click();
  await choose(page.locator("#tx-money"), /^1045 · Main chequing/);
  await page.locator("#tx-memo").fill("AMAZON.CA DEPOSIT");
  await choose(page.getByLabel("Category 1", { exact: true }), "4000 · Sales");
  await page.getByLabel("Amount 1").fill("26.03");
  await page.getByRole("button", { name: "Add transaction" }).click();
  await expect(page.getByText("Transaction added").first()).toBeVisible();
  await page.getByRole("link", { name: "Settlements", exact: true }).click();
  await expect(page.getByText("In books · match deposit")).toBeVisible();
  await page
    .getByRole("link", { name: /Amazon\.ca/ })
    .first()
    .click();
  await expect(page.getByText("AMAZON.CA DEPOSIT")).toBeVisible();
  await expect(
    page.getByText(/Now in Sales\. Matching moves it to 1000 · Cash on hand/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Match", exact: true }).click();
  await expect(page.getByText("Matched", { exact: true })).toBeVisible();
  await expect(page.getByText(/Matched to the deposit into Main chequing/)).toBeVisible();
  // Taking it out of the books waits until the deposit is unmatched.
  await page.getByRole("button", { name: "Take out of books" }).click();
  await expect(page.getByText(/Unmatch its bank deposit first/)).toBeVisible();
  await page.getByRole("button", { name: "Unmatch" }).click();
  await expect(page.getByText("Deposit unmatched")).toBeVisible();
  await expect(page.getByText(/No deposit of \$26\.03 found/)).toBeVisible();

  // And out again: its entry is reversed.
  await page.getByRole("button", { name: "Take out of books" }).click();
  await expect(page.getByText("Taken out of your books")).toBeVisible();
  await expect(page.getByRole("button", { name: "Post to books" })).toBeVisible();

  // What each marketplace earned, from its settlements.
  await page.getByRole("link", { name: "Channel profit", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Channel profit" })).toBeVisible();
  await expect(page.getByRole("rowheader", { name: "Net from the marketplace" })).toBeVisible();
  await expect(page.getByRole("rowheader", { name: "Profit", exact: true })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: /Amazon\.ca/ })).toBeVisible();
});

test("commerce: a different seller account's credentials hide the previous account's orders", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Orders", exact: true }).click();
  await expect(page.getByText("Maple leaf ceramic mug")).toBeVisible();

  const replace = async (refreshToken: string) => {
    await page.getByRole("link", { name: "Channels", exact: true }).click();
    await page.getByRole("link", { name: /^Amazon\.ca/ }).click();
    await page.getByRole("button", { name: "Replace credentials" }).click();
    const dialog = page.getByRole("dialog");
    await dialog
      .getByLabel("LWA client ID")
      .fill("amzn1.application-oa2-client.e2e0000000000000000000000000000");
    await dialog.getByLabel("LWA client secret").fill("e2e-client-secret-000000");
    await dialog.getByLabel("Refresh token").fill(refreshToken);
    await dialog.getByRole("button", { name: "Check and replace" }).click();
    await expect(page.getByText("Credentials replaced")).toBeVisible();
    // Another seller account is a new connection with its own channels: open them again.
    await expect(page).toHaveURL(/\/commerce\/channels$/);
    await page.getByRole("link", { name: /^Amazon\.ca/ }).click();
  };

  // Another seller in the same region (Amazon doesn't know our orders): it starts fresh.
  await replace("Atzr|e2e-other-seller-0000");
  await expect(page.getByText("Cedar Trading Co", { exact: false })).toBeVisible();
  await page.getByRole("link", { name: "Orders", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Bring in your orders" })).toBeVisible();
  await expect(page.getByText("Maple leaf ceramic mug")).toHaveCount(0);

  // The first seller again: its marketplaces and orders come back.
  await replace("Atzr|e2e-refresh-token-0000");
  await expect(page.getByText("Maple Goods Store", { exact: false })).toBeVisible();
  await page.getByRole("link", { name: "Orders", exact: true }).click();
  await expect(page.getByText("Maple leaf ceramic mug")).toBeVisible();
});

test("ads: connect Amazon Ads, bring in ad spend, and see each product's profit after ads", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await page.getByRole("link", { name: /^Amazon\.ca/ }).click();
  const ads = page.getByRole("region", { name: /Amazon Ads/ });

  // Declined on Amazon's page: nothing is connected.
  await fetch("http://localhost:4016/test/decline-next");
  await ads.getByRole("button", { name: "Connect Amazon Ads" }).click();
  await expect(page.getByText("Amazon Ads wasn't connected")).toBeVisible();
  await expect(page).not.toHaveURL(/ads=/);

  // Agreed: back on the channel's page, connected to its ads account; the US one is noted.
  await ads.getByRole("button", { name: "Connect Amazon Ads" }).click();
  await expect(page.getByText("Amazon Ads connected")).toBeVisible();
  await expect(ads.getByText("Connected", { exact: true })).toBeVisible();
  await expect(ads.getByText(/Ads account Maple Goods/)).toBeVisible();
  await expect(ads.getByText(/Also covers Amazon\.com/)).toBeVisible();

  // 60 days of ad spend, 31 at a time; Amazon's reports are ready at once here.
  await expect(async () => {
    await ads.getByRole("button", { name: "Bring in ads now" }).click();
    await expect(page.getByText("Ad spend brought in").first()).toBeVisible({ timeout: 50_000 });
    await page.reload();
    await expect(ads.getByText(/Ad spend in through/)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 80_000 });

  // Sponsored Display comes in per SKU too: the mug's, with its ASIN.
  const display = await withOwnerDb((db) =>
    db.query<{ sku: string; listing_ref: string }>(
      `select distinct sku, listing_ref from ad_metrics where ad_type = 'sponsored_display'`,
    ),
  );
  expect(display.rows).toEqual([{ sku: "MAPLE-MUG", listing_ref: "B0E2E00001" }]);

  // Profit by product: the mug's ads, the board whose ads sold nothing, Sponsored Brands apart.
  await ads.getByRole("link", { name: /Profit by product, after ads/ }).click();
  await expect(page.getByRole("heading", { name: "Profit by product" })).toBeVisible();
  const day = (n: number) =>
    new Date(Number(process.env.E2E_NOW ?? Date.now()) - n * 86_400_000).toISOString().slice(0, 10);
  await page.goto(`${page.url().split("?")[0]}?from=${day(59)}&to=${day(0)}`);
  const channel = page.getByRole("region", { name: /Amazon\.ca/ });
  await expect(channel.getByText("MAPLE-MUG")).toBeVisible();
  await expect(
    channel.getByRole("row", { name: /OAK-BOARD/ }).getByText("Ads with no sales"),
  ).toBeVisible();
  await expect(channel.getByText("Sponsored Brands", { exact: true })).toBeVisible();
  await expect(channel.getByText(/Advertising in your books/)).toBeVisible();
  await expect(page.getByText("Products losing money", { exact: true })).toBeVisible();
  await expect(page.getByText("Ads with no sales").first()).toBeVisible();

  // The details a click away.
  await channel.getByRole("button", { name: "Show details for MAPLE-MUG" }).click();
  await expect(channel.getByText("Break-even cost per click")).toBeVisible();
  await expect(channel.getByText("Sales from ads")).toBeVisible();

  // The same as a CSV, and the ads on Channel profit for comparison.
  const csv = await page.request.get(
    (await page.getByRole("link", { name: "Download CSV" }).getAttribute("href")) ?? "",
  );
  const text = await csv.text();
  expect(text).toContain("Break-even ACOS %");
  expect(text).toContain("MAPLE-MUG");
  expect(text).toContain("OAK-BOARD");
  await page.getByRole("link", { name: "Channel profit", exact: true }).first().click();
  await expect(page.getByRole("rowheader", { name: "Ad spend in the ads reports" })).toBeVisible();
  await expect(page.getByRole("rowheader", { name: /TACOS/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "By product" })).toBeVisible();
});

test("sku profit and loss: each product's lines from its settlement, one product's waterfall, and the CSV", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Channel profit", exact: true }).click();
  await page.getByRole("link", { name: "By product" }).click();
  await page.getByRole("link", { name: "Profit and loss, line by line" }).click();
  await expect(page.getByRole("heading", { name: "Profit and loss by product" })).toBeVisible();
  const day = (n: number) =>
    new Date(Number(process.env.E2E_NOW ?? Date.now()) - n * 86_400_000).toISOString().slice(0, 10);
  await page.goto(`${page.url().split("?")[0]}?from=${day(59)}&to=${day(0)}`);

  // Every product, worst first, with how much of it is the marketplace's own figures.
  const mug = page.getByRole("link", { name: /MAPLE-MUG/ }).first();
  await expect(mug).toBeVisible();
  await expect(page.getByText("Actual", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Fees and refunds" })).toBeVisible();

  // Channels tick on and off like checkboxes; one alone shows in its own currency.
  const channels = page.getByRole("navigation", { name: "Channels" });
  await expect(channels.getByRole("checkbox", { name: "All channels" })).toBeChecked();
  await channels.getByRole("checkbox", { name: "Amazon.ca" }).click();
  await expect(page).toHaveURL(/channel=/);
  await expect(channels.getByRole("checkbox", { name: "Amazon.ca" })).toBeChecked();
  await expect(channels.getByRole("checkbox", { name: "All channels" })).not.toBeChecked();
  await expect(page.getByText("In the channel's own currency.", { exact: false })).toBeVisible();
  await channels.getByRole("checkbox", { name: "Amazon.ca" }).click();
  await expect(channels.getByRole("checkbox", { name: "All channels" })).toBeChecked();

  // Sponsored Brands shared by ad sales, as a choice.
  await page.getByRole("link", { name: "Shared by ad sales" }).click();
  await expect(page).toHaveURL(/brands=shared/);
  await expect(page.getByRole("link", { name: "Shared by ad sales" })).toHaveAttribute(
    "aria-current",
    "true",
  );

  // One product: the waterfall from sales to profit, then each channel in its own currency.
  await page
    .getByRole("link", { name: /MAPLE-MUG/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: "From sales to profit" })).toBeVisible();
  await expect(page.getByText("Referral and commission").first()).toBeVisible();
  await expect(page.getByText("Fulfilment fees").first()).toBeVisible();
  await expect(page.getByText("Refunds").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "By channel" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: /Amazon\.ca/ })).toBeVisible();

  // The same as a CSV: every channel in the main currency, then each in its own.
  const csv = await page.request.get(
    (await page.getByRole("link", { name: "Download CSV" }).getAttribute("href")) ?? "",
  );
  const text = await csv.text();
  expect(text).toContain("Referral and commission");
  expect(text).toContain("All channels");
  expect(text).toContain("MAPLE-MUG");
  expect(text).toContain("Actual %");
});

test("amounts recorded in CAD on a USD account are flagged and corrected from Wise", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Chart of accounts", exact: true }).click();
  await page.getByRole("button", { name: "Add account" }).click();
  await page.getByLabel("Name").fill("Old USD");
  await page.getByLabel("Code (optional)").fill("1030");
  await choose(page.locator("#currency"), /^CAD · /);
  await page.getByRole("button", { name: "Add account" }).last().click();
  await expect(page.getByText("Account added")).toBeVisible();

  // Recorded in CAD (like Wave's export), then the account is switched to USD.
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  // US$100 that arrived, recorded as its CAD value (136.50 at 1.365).
  await page.getByRole("button", { name: "Add income" }).click();
  await choose(page.locator("#tx-money"), /^1030 · Old USD/);
  await page.locator("#tx-memo").fill("Received in US dollars");
  await choose(page.getByLabel("Category 1", { exact: true }), "4000 · Sales");
  await page.getByLabel("Amount 1").fill("136.50");
  await page.getByRole("button", { name: "Add transaction" }).click();
  await expect(page.getByText("Transaction added").first()).toBeVisible();

  await page.getByRole("link", { name: "Chart of accounts", exact: true }).click();
  await page.getByRole("button", { name: "Edit Old USD" }).click();
  await choose(page.locator("#currency"), /^USD · /);
  await expect(page.getByText(/correct them on Banking → Bank accounts/)).toBeVisible();
  await page.getByRole("button", { name: "Save changes" }).click();

  await page.getByRole("link", { name: "Bank accounts", exact: true }).click();
  await expect(page.getByText("Old USD: 1 amount isn't in USD")).toBeVisible();
  await expect(page.getByText(/Add the bank's USD statements \(PDF\)/)).toBeVisible();

  // Link Wise's USD balance to it (bringing in nothing new), then correct from the statement.
  await page.getByRole("button", { name: "Connect Wise" }).first().click();
  await page.getByLabel("API token").fill("e2e-wise-token-0000-1111-2222");
  await page.getByRole("button", { name: "Continue" }).click();
  await choose(page.getByLabel("Account for the CAD balance"), "Don't bring this one in");
  await choose(page.getByLabel("Account for the USD balance"), /^1030 · Old USD/);
  const tomorrow = torontoDay(1);
  await page.locator("#sync-from").fill(tomorrow);
  await page.getByRole("button", { name: "Connect 1 balance" }).click();
  await expect(page.getByText("Wise connected")).toBeVisible();

  await page.getByRole("button", { name: "Correct from Wise" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("matched to Wise")).toBeVisible();
  await dialog.getByRole("button", { name: "Correct 1 transaction" }).click();
  await expect(page.getByText("1 transaction corrected")).toBeVisible();
  await expect(page.getByText("Old USD: 1 amount isn't in USD")).toHaveCount(0);
  // The balance Wise reports sits beside the one in the books, and they agree.
  const row = page.locator("li", { hasText: "1030 · Old USD" });
  await expect(row).toContainText(/Bank, .*US\$100\.00/);
  await expect(row).toContainText(/In Bookalyze\s*US\$100\.00/);
  await expect(row).toContainText("Matches");

  await page.getByRole("link", { name: "Chart of accounts", exact: true }).click();
  await expect(page).toHaveURL(/accounting\/accounts/);
  await expect(page.locator("li", { hasText: "1030" })).toContainText("US$100.00");
});

test("amounts recorded in CAD on a USD account are corrected from the bank's PDF statements", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Chart of accounts", exact: true }).click();
  await page.getByRole("button", { name: "Add account" }).click();
  await page.getByLabel("Name").fill("Bank USD");
  await page.getByLabel("Code (optional)").fill("1035");
  await choose(page.locator("#currency"), /^CAD · /);
  await page.getByRole("button", { name: "Add account" }).last().click();
  await expect(page.getByText("Account added")).toBeVisible();

  // US$100 that arrived, recorded as its CAD value (136.50 at 1.365), then switched to USD.
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  await page.getByRole("button", { name: "Add income" }).click();
  await choose(page.locator("#tx-money"), /^1035 · Bank USD/);
  await page.locator("#tx-memo").fill("Funds transfer credit");
  await choose(page.getByLabel("Category 1", { exact: true }), "4000 · Sales");
  await page.getByLabel("Amount 1").fill("136.50");
  await page.getByRole("button", { name: "Add transaction" }).click();
  await expect(page.getByText("Transaction added").first()).toBeVisible();
  await page.getByRole("link", { name: "Chart of accounts", exact: true }).click();
  await page.getByRole("button", { name: "Edit Bank USD" }).click();
  await choose(page.locator("#currency"), /^USD · /);
  await page.getByRole("button", { name: "Save changes" }).click();

  // No Wise here: the bank's monthly PDF statement, read in the browser.
  await page.getByRole("link", { name: "Bank accounts", exact: true }).click();
  await expect(page.getByText("Bank USD: 1 amount isn't in USD")).toBeVisible();
  await page.getByRole("button", { name: "Correct from statements" }).click();
  const dialog = page.getByRole("dialog");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(
    new Date(),
  );
  const [y, m, d] = today.split("-").map(Number) as [number, number, number];
  const month = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, 1)),
  );
  const short = month.slice(0, 3);
  await dialog.getByLabel("Statement PDFs").setInputFiles({
    name: "statement.pdf",
    mimeType: "application/pdf",
    buffer: statementPdf({
      period: `${month} 1, ${y} to ${month} ${new Date(Date.UTC(y, m, 0)).getUTCDate()}, ${y}`,
      opening: "50.00",
      rows: [
        {
          date: `${String(d).padStart(2, "0")} ${short}`,
          text: "Funds transfer credit Example Co",
          into: "100.00",
        },
        { text: "Funds transfer fee Example Co", out: "17.00", balance: "133.00" },
      ],
      closing: "133.00",
    }),
  });
  await expect(dialog.getByText("Balances check out")).toBeVisible();
  await dialog.getByRole("button", { name: "Match 2 transactions" }).click();
  await expect(dialog.getByText("matched", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Correct 1 transaction" }).click();
  await expect(page.getByText("1 transaction corrected")).toBeVisible();
  await expect(page.getByText("Bank USD: 1 amount isn't in USD")).toHaveCount(0);
  await page.getByRole("link", { name: "Chart of accounts", exact: true }).click();
  await expect(page).toHaveURL(/accounting\/accounts/);
  await expect(page.locator("li", { hasText: "1035" })).toContainText("US$100.00");
});

test("ebay: add eBay sites, switch one off and back on, and link a SKU on it", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Commerce", exact: true }).click();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  const addSite = async () => {
    await page.getByRole("button", { name: "Add a channel" }).click();
    await page.getByRole("dialog").getByRole("button", { name: /^eBay/ }).click();
  };
  await addSite();

  // A Canadian company is offered eBay Canada first; the new site's page opens.
  const add = page.getByRole("dialog");
  await expect(add.getByRole("combobox", { name: "eBay site" })).toContainText("eBay Canada");
  await add.getByRole("button", { name: "Add site" }).click();
  await expect(page.getByText("eBay Canada added")).toBeVisible();
  await expect(page.getByRole("heading", { name: "eBay Canada" })).toBeVisible();
  await expect(page.getByText("You ship eBay orders yourself.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "eBay account" })).toBeVisible();

  // Canada can't be added twice; eBay US can. Back goes to the platforms.
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await expect(page.getByRole("link", { name: /^eBay Canada/ })).toContainText("Not connected");
  await addSite();
  await choose(page.getByRole("dialog").getByLabel("eBay site"), "eBay US");
  await page.getByRole("dialog").getByRole("button", { name: "Add site" }).click();
  await expect(page.getByText("eBay US added")).toBeVisible();
  await expect(page.getByRole("heading", { name: "eBay US" })).toBeVisible();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await addSite();
  await page.getByRole("combobox", { name: "eBay site" }).click();
  await expect(page.getByRole("option", { name: /eBay Canada/ })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("dialog").getByText("Where do you sell?")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Switched off on its page, it stays listed; adding it again switches it back on.
  await page.getByRole("link", { name: /^eBay US/ }).click();
  await page.getByRole("switch", { name: "Use eBay US" }).click();
  await expect(page.getByText("Switched off", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await expect(page.getByRole("link", { name: /^eBay US/ })).toContainText("Switched off");
  await addSite();
  await choose(page.getByRole("dialog").getByLabel("eBay site"), "eBay US");
  await page.getByRole("dialog").getByRole("button", { name: "Add site" }).click();
  await expect(page.getByText("eBay US switched on")).toBeVisible();
  await expect(page.getByRole("switch", { name: "Use eBay US" })).toBeChecked();

  // Its SKUs link to products like Amazon's.
  await page.getByRole("link", { name: "Inventory", exact: true }).click();
  const mug = page.getByRole("listitem", { name: "Maple leaf ceramic mug", exact: true });
  await mug.getByRole("button", { name: "Edit Maple leaf ceramic mug" }).click();
  const dialog = page.getByRole("dialog");
  await choose(dialog.getByLabel("Marketplace", { exact: true }), "eBay US");
  await dialog.getByLabel("Marketplace SKU", { exact: true }).fill("EBAY-MAPLE-MUG");
  await dialog.getByRole("button", { name: "Link SKU" }).click();
  await expect(page.getByText("EBAY-MAPLE-MUG linked")).toBeVisible();
  await expect(dialog.getByText(/eBay US · 1 unit per listing/)).toBeVisible();
});

test("ebay: connect the eBay account on eBay's page, test it, and handle eBay's notices", async ({
  page,
  request,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Commerce", exact: true }).click();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await page.getByRole("link", { name: /^eBay Canada/ }).click();
  const account = page.getByRole("region", { name: "eBay account" });

  // Declined on eBay's page: nothing is connected.
  await fetch("http://localhost:4013/test/decline-next");
  await account.getByRole("button", { name: "Connect eBay" }).click();
  await expect(page.getByText("eBay wasn't connected")).toBeVisible();
  await expect(page).not.toHaveURL(/ebay=/);
  await expect(account.getByRole("button", { name: "Connect eBay" })).toBeVisible();

  // Agreed: eBay sends the admin back to the site's page, connected.
  await account.getByRole("button", { name: "Connect eBay" }).click();
  await expect(page.getByText("eBay connected")).toBeVisible();
  await expect(account.getByText("Connected", { exact: true })).toBeVisible();
  await expect(account.getByText(/Signed in as maple_goods_e2e/)).toBeVisible();
  await account.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByText("eBay answered")).toBeVisible();

  // Every eBay site shares the account.
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await expect(page.getByRole("link", { name: /^eBay US/ })).toContainText("Connected");

  // eBay's endpoint check, and an account-deletion notice: a forged one is refused, eBay's own
  // forgets the account.
  const check = await request.get("/api/ebay/account-deletion?challenge_code=e2e-challenge");
  const expected = createHash("sha256")
    .update("e2e-challenge")
    .update("e2e-verification-token-0000000000000000")
    .update("http://localhost:3000/api/ebay/account-deletion")
    .digest("hex");
  expect(await check.json()).toEqual({ challengeResponse: expected });
  const notice = (await (await fetch("http://localhost:4013/test/deletion-notice")).json()) as {
    body: string;
    header: string;
  };
  const forged = await request.post("/api/ebay/account-deletion", {
    data: notice.body.replace("maple_goods_e2e", "someone_else"),
    headers: { "Content-Type": "application/json", "X-EBAY-SIGNATURE": notice.header },
  });
  expect(forged.status()).toBe(412);
  await page.reload();
  await expect(page.getByRole("link", { name: /^eBay US/ })).toContainText("Connected");
  // Someone else on eBay closing their account (most notices): answered, nothing changes.
  const stranger = (await (
    await fetch("http://localhost:4013/test/deletion-notice?stranger=1")
  ).json()) as { body: string; header: string };
  const theirs = await request.post("/api/ebay/account-deletion", {
    data: stranger.body,
    headers: { "Content-Type": "application/json", "X-EBAY-SIGNATURE": stranger.header },
  });
  expect(theirs.status()).toBe(204);
  await page.reload();
  await expect(page.getByRole("link", { name: /^eBay US/ })).toContainText("Connected");
  const real = await request.post("/api/ebay/account-deletion", {
    data: notice.body,
    headers: { "Content-Type": "application/json", "X-EBAY-SIGNATURE": notice.header },
  });
  expect(real.status()).toBe(204);
  await page.reload();
  await expect(page.getByRole("link", { name: /^eBay US/ })).toContainText("Not connected");

  // Connected again, then disconnected by hand: the sites stay.
  await page.getByRole("link", { name: /^eBay Canada/ }).click();
  await account.getByRole("button", { name: "Connect eBay" }).click();
  await expect(page.getByText("eBay connected")).toBeVisible();
  await account.getByRole("button", { name: "Disconnect" }).click();
  await account.getByRole("button", { name: "Click again to disconnect" }).click();
  await expect(page.getByText("eBay disconnected")).toBeVisible();
  await expect(account.getByRole("button", { name: "Connect eBay" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "eBay Canada" })).toBeVisible();
});

test("ebay: bring in eBay orders, each on its own site, and open one", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Commerce", exact: true }).click();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await page.getByRole("link", { name: /^eBay Canada/ }).click();
  const account = page.getByRole("region", { name: "eBay account" });
  await account.getByRole("button", { name: "Connect eBay" }).click();
  await expect(page.getByText("eBay connected")).toBeVisible();

  // The site's page leads to its orders; the eBay sites join the orders already coming in.
  await page.getByRole("link", { name: "Its orders" }).click();
  await expect(page).toHaveURL(/\/commerce\/orders\?channel=/);
  // Amazon's orders started more than two years back (marketplaces keep about two): the eBay
  // sites still join, from as far back as allowed, and Amazon keeps its own date.
  const longAgo = `${new Date().getFullYear() - 3}-01-01`;
  await withOwnerDb((db) =>
    db.query(
      `update sales_channels set orders_from = $1 where kind = 'amazon' and orders_from is not null`,
      [longAgo],
    ),
  );
  await page.getByRole("link", { name: "Orders", exact: true }).click();
  await page.getByRole("button", { name: "Bring theirs in too" }).click();
  const rows = page.getByRole("main");
  await expect(rows.getByText("11-00001-00001")).toBeVisible({ timeout: 30_000 });
  await expect(rows.getByText("11-00002-00002")).toBeVisible();
  const starts = await withOwnerDb((db) =>
    db.query<{ kind: string; from: string }>(
      `select distinct kind, orders_from::text as from from sales_channels where orders_from is not null order by kind`,
    ),
  );
  expect(starts.rows.find((r) => r.kind === "amazon")?.from).toBe(longAgo);
  expect(starts.rows.find((r) => r.kind === "ebay")?.from).not.toBe(longAgo);

  // Each order is on the site it was listed on, and eBay's states read like the others.
  await page.goto(page.url().split("?")[0] ?? page.url());
  await page.getByLabel("Search orders").fill("11-00003-00003");
  await page.keyboard.press("Enter");
  // The unfiltered list can show these too: wait for the search itself, or it lands late and
  // puts its words back into the box over the next search.
  await expect(page).toHaveURL(/q=11-00003-00003/);
  await expect(rows.getByText("Cancelled").first()).toBeVisible();
  await expect(rows.getByText(/eBay Canada/).first()).toBeVisible();

  await page.getByLabel("Search orders").fill("11-00001-00001");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/q=11-00001-00001/);
  await rows
    .getByRole("link", { name: /11-00001-00001/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: /11-00001-00001/ })).toBeVisible();
  await expect(page.getByText("eBay US", { exact: true })).toBeVisible();
  await expect(page.getByText("You (merchant fulfilled)")).toBeVisible();
  await expect(page.getByText("Maple leaf ceramic mug")).toBeVisible();
  await expect(page.getByText(/SKU EBAY-MAPLE-MUG · Item 110500001/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Open in Seller Hub" })).toHaveAttribute(
    "href",
    "https://www.ebay.com/sh/ord/details?orderid=11-00001-00001",
  );
  await expect(page.getByText("Synthetic Buyer")).toHaveCount(0);

  // eBay's history reaches back past the opening stock: those months are before the start, not
  // holding the rest of cost of goods sold up.
  await page.getByRole("link", { name: "Inventory", exact: true }).click();
  await page.getByRole("link", { name: "Stock lots", exact: true }).click();
  await page.getByRole("button", { name: "Add opening stock" }).click();
  const dialog = page.getByRole("dialog");
  await choose(dialog.getByLabel("Product", { exact: true }), "Maple leaf ceramic mug");
  await dialog.getByLabel("How many", { exact: true }).fill("10");
  await dialog.getByLabel("Cost of one (CAD)", { exact: true }).fill("2");
  await dialog.getByLabel("Counted on", { exact: true }).fill(torontoDay(-180));
  await dialog.getByRole("button", { name: "Add stock" }).click();
  await expect(page.getByText("Opening stock added")).toBeVisible();
  await page.getByRole("link", { name: "Cost of goods sold", exact: true }).click();
  const before = page
    .getByRole("listitem", { name: /on eBay US$/ })
    .filter({ hasText: "Before your start" });
  await expect(before).toHaveCount(1);
  await expect(before).toContainText("your opening stock covers sales before it");
  await page.getByRole("link", { name: "Stock lots", exact: true }).click();
  await page.getByRole("button", { name: /^Remove opening stock from/ }).click();
  await expect(page.getByText("Opening stock removed")).toBeVisible();
});

test("ebay: bring in eBay's money, see each site's month and Channel profit", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Commerce", exact: true }).click();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await page.getByRole("link", { name: /^eBay Canada/ }).click();
  await page.getByRole("link", { name: /eBay money/ }).click();
  await expect(page.getByRole("heading", { name: "eBay money" })).toBeVisible();
  await page.getByRole("button", { name: "Bring in from eBay" }).click();
  await expect(page.getByText("6 transactions brought in")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("2 payouts brought in.")).toBeVisible();

  // The sale and its refund are on the US order's site: sales before fees, fees given back.
  const us = page.getByRole("region", { name: "eBay US money" });
  const usMonth = us.getByRole("row").nth(1);
  await expect(usMonth).toContainText("2 rows");
  await expect(usMonth).toContainText("$43.00");
  await expect(usMonth).toContainText("($11.00)");
  await expect(usMonth).toContainText("($4.50)");
  await expect(usMonth).toContainText("$27.50");
  // The label is on its order's site; the ad fee and the transfer on the site in their currency.
  const ca = page.getByRole("region", { name: "eBay Canada money" });
  const caMonth = ca.getByRole("row").nth(1);
  await expect(caMonth).toContainText("($2.25)");
  await expect(caMonth).toContainText("($8.40)");
  await expect(caMonth).toContainText("($10.65)");
  await expect(caMonth).toContainText("($5.00) moved");
  await expect(page.getByText("synthetic_buyer")).toHaveCount(0);

  // Brought in again: nothing new.
  await page.getByRole("button", { name: "Bring in from eBay" }).click();
  await expect(page.getByText("eBay's money is up to date")).toBeVisible({ timeout: 30_000 });

  // Promoted Listings: the ad fee is eBay's ad spend for Profit by product, tied to no product
  // here (it's on no order), and not added twice by bringing in again.
  const ads = await withOwnerDb((db) =>
    db.query<{ ad_type: string; sku: string | null; spend: string }>(
      `select ad_type, sku, spend::text from ad_metrics where source = 'ebay'`,
    ),
  );
  expect(ads.rows).toEqual([{ ad_type: "promoted_listings", sku: null, spend: "2.2500" }]);

  // Channel profit has a column per eBay site, and one for what's the account's as a whole (the
  // ad fee and the transfer, on no order); what eBay paid out isn't known yet.
  const from = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const to = new Date().toISOString().slice(0, 10);
  const slug = new URL(page.url()).pathname.split("/")[2];
  await page.goto(`/o/${slug}/commerce/profit?from=${from}&to=${to}`);
  await expect(
    page.getByRole("columnheader", { name: /eBay US.*2 eBay transactions/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("columnheader", { name: /eBay Canada.*1 eBay transaction/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("columnheader", { name: /eBay \(whole account\).*2 eBay transactions/ }),
  ).toBeVisible();
  await expect(page.getByText(/eBay \(whole account\): what eBay charges/)).toBeVisible();
  await expect(page.getByRole("row", { name: /^Paid out/ })).toContainText("—");
});

test("ebay: choose how eBay posts, post a month and match a payout to its deposit", async ({
  page,
}) => {
  // The month before last (brought in above): a sale on eBay Canada, in the company's CAD.
  const d = new Date();
  const label = `${new Intl.DateTimeFormat("en-CA", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 2, 10)))} on eBay Canada`;
  await signIn(page, owner.email, owner.password);

  // eBay's payout arrived in the bank, recorded as a sale by mistake.
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  await page.getByRole("button", { name: "Add income" }).click();
  await choose(page.locator("#tx-money"), "1010 · RBC Chequing");
  await page.locator("#tx-memo").fill("EBAY CA PAYOUT");
  await choose(page.getByLabel("Category 1", { exact: true }), "4000 · Sales");
  await page.getByLabel("Amount 1").fill("22.10");
  await page.getByRole("button", { name: "Add transaction" }).click();
  await expect(page.getByText("Transaction added")).toBeVisible();

  await page.getByRole("link", { name: "Commerce", exact: true }).click();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await page.getByRole("link", { name: /^eBay Canada/ }).click();
  await page.getByRole("link", { name: /eBay money/ }).click();

  // The accounts, suggested from their names; the eBay balance is added on the spot.
  await page.getByRole("link", { name: /Put eBay in your books/ }).click();
  await expect(page.getByRole("heading", { name: "How eBay posts" })).toBeVisible();
  await expect(page.getByText(/Suggested from your accounts' names/)).toBeVisible();
  await page.getByRole("combobox", { name: "eBay balance (what eBay holds for you)" }).click();
  await page.locator('input[role="combobox"][aria-autocomplete="list"]').fill("eBay balance");
  await page.getByRole("button", { name: "Add “eBay balance” as a new account" }).click();
  await page
    .getByRole("dialog", { name: "Add an account" })
    .getByRole("button", { name: "Add account" })
    .click();
  await expect(
    page.getByRole("combobox", { name: "eBay balance (what eBay holds for you)" }),
  ).toContainText("eBay balance");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("eBay posts with these accounts from now on.")).toBeVisible();

  // The finished month posts as one entry.
  const month = page.getByRole("row", { name: label, exact: true });
  await expect(month.getByText("Ready to post")).toBeVisible();
  await month.getByRole("button", { name: `Post ${label}` }).click();
  await expect(page.getByText(`${label} is in your books`)).toBeVisible();
  await expect(month.getByText("In books", { exact: true })).toBeVisible();
  await expect(month.getByRole("link", { name: /^JE-/ })).toBeVisible();

  // The payout eBay sent finds its deposit; the failed one is only listed.
  const payouts = page.getByRole("region", { name: "Payouts to your bank" });
  await expect(payouts.getByRole("listitem").filter({ hasText: "PO-2" })).toContainText("Failed");
  const payout = payouts.getByRole("listitem").filter({ hasText: "PO-1" });
  await expect(payout).toContainText("to the account ending 4321");
  await expect(payout).toContainText(/Deposit of \$22\.10 into RBC Chequing .*now in .*Sales/);
  await payout.getByRole("button", { name: "Match", exact: true }).click();
  await expect(page.getByText("Deposit matched").first()).toBeVisible();
  await expect(payout.getByRole("link", { name: /Deposit of .* · JE-/ })).toBeVisible();

  // And back: the deposit returns to Sales and isn't suggested for this payout again.
  await payout.getByRole("button", { name: "Unmatch" }).click();
  await expect(page.getByText("Deposit unmatched")).toBeVisible();
  await expect(payout).toContainText("No bank deposit of this amount found");

  // The month comes back out too.
  await month.getByRole("button", { name: `Take ${label} out of the books` }).click();
  await month.getByRole("button", { name: `Click again to take ${label} out` }).click();
  await expect(page.getByText(`${label} is out of your books`)).toBeVisible();
  await expect(month.getByText("Ready to post")).toBeVisible();
});

test("ebay: upload Seller Hub's transaction report; days eBay's API brought in keep its rows", async ({
  page,
}) => {
  // The run's "now", the same one eBay's stand-in dates its rows from (playwright.config.ts).
  const NOW = Number(process.env.E2E_NOW ?? Date.now());
  const day = (n: number) =>
    new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(NOW - n * 86_400_000));
  const old = new Date(NOW - 200 * 86_400_000);
  const oldMonth = new Intl.DateTimeFormat("en-CA", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(old);
  // Synthetic, in Seller Hub's shape: eBay's lines, then the table.
  const csv = [
    '"Transaction report"',
    '"Seller ID: synthetic_seller"',
    "",
    '"Transaction creation date","Type","Order number","Buyer username","Net amount","Payout currency","Payout date","Payout ID","Payout status","Final Value Fee - fixed","Final Value Fee - variable","Transaction currency","Description"',
    `"${day(200)}","Order","09-00000-00001","synthetic_buyer","18.00","CAD","--","--","--","-0.40","-1.60","CAD","--"`,
    `"${day(4)}","Other fee","--","--","-3.00","CAD","--","--","--","--","--","CAD","Promoted Listings - General fee"`,
    `"${day(199)}","Payout","--","--","-18.00","CAD","${day(199)}","PO-REPORT-1","Succeeded","--","--","CAD","--"`,
  ].join("\n");
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Settlements", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Marketplace money" })
    .getByRole("link", { name: "eBay" })
    .click();
  await page.getByLabel("eBay transaction reports").setInputFiles({
    name: "transaction-report.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await expect(page.getByText("transaction-report.csv: 1 transaction added")).toBeVisible();
  await expect(page.getByText(/1 payout added\./)).toBeVisible();
  await expect(
    page.getByText(/1 row on days eBay's API already brought in were left out/),
  ).toBeVisible();
  // The older month is in: the sale before eBay's fees, then the fees.
  const ca = page.getByRole("region", { name: "eBay Canada money" });
  const month = ca.getByRole("row", { name: `${oldMonth} on eBay Canada`, exact: true });
  await expect(month).toContainText("$20.00");
  await expect(month).toContainText("($2.00)");
  await expect(page.getByText("synthetic_buyer")).toHaveCount(0);

  // The same file again: nothing new.
  await page.getByLabel("eBay transaction reports").setInputFiles({
    name: "transaction-report.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await expect(page.getByText("transaction-report.csv is already in")).toBeVisible();
});

test("channel profit: an expense category counted against eBay Canada, and cost of goods sold", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  // A cost of selling on eBay, recorded in the books under its own category.
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  await page.getByRole("button", { name: "Add expense" }).click();
  await choose(page.locator("#tx-money"), "1010 · RBC Chequing");
  await page.locator("#tx-memo").fill("eBay store");
  await page.getByLabel("Category 1", { exact: true }).click();
  await page
    .locator('input[role="combobox"][aria-autocomplete="list"]')
    .fill("eBay store subscription");
  await page
    .getByRole("button", { name: "Add “eBay store subscription” as a new category" })
    .click();
  await page
    .getByRole("dialog", { name: "Add a category" })
    .getByRole("button", { name: "Add category" })
    .click();
  await expect(page.getByLabel("Category 1", { exact: true })).toHaveText(
    "eBay store subscription",
  );
  await page.getByLabel("Amount 1").fill("29.99");
  await page.getByRole("button", { name: "Add transaction" }).click();
  await expect(page.getByText("Transaction added")).toBeVisible();

  // Counted against eBay Canada on Channel profit.
  await page.getByRole("link", { name: "Channel profit", exact: true }).click();
  await page.getByRole("link", { name: "Your own costs" }).click();
  await expect(page.getByRole("heading", { name: "Your own costs" })).toBeVisible();
  await choose(page.getByRole("combobox", { name: /eBay store subscription/ }), "eBay Canada");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Channel profit counts these costs")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Channel profit" })).toBeVisible();

  const from = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const to = new Date().toISOString().slice(0, 10);
  const slug = new URL(page.url()).pathname.split("/")[2];
  await page.goto(`/o/${slug}/commerce/profit?from=${from}&to=${to}`);
  await expect(page.getByRole("rowheader", { name: "Cost of goods sold" })).toBeVisible();
  await expect(page.getByRole("row", { name: /^Your own costs/ })).toContainText("($29.99)");
  await expect(page.getByRole("rowheader", { name: "Profit", exact: true })).toBeVisible();
});

test("noon: add a Noon country, say who ships, and link a SKU on it", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Commerce", exact: true }).click();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  const addCountry = async () => {
    await page.getByRole("button", { name: "Add a channel" }).click();
    await page.getByRole("dialog").getByRole("button", { name: /^Noon/ }).click();
  };
  await addCountry();

  // A Canadian company is offered the UAE first; Noon ships the orders by default.
  const add = page.getByRole("dialog");
  await expect(add.getByRole("combobox", { name: "Country" })).toContainText("Noon UAE");
  await expect(add.getByRole("combobox", { name: "Who ships the orders?" })).toContainText(
    "Fulfilled by Noon (FBN)",
  );
  await add.getByRole("button", { name: "Add country" }).click();
  await expect(page.getByText("Noon UAE added")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Noon UAE" })).toBeVisible();

  // The UAE can't be added twice.
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await expect(page.getByRole("link", { name: /^Noon UAE/ })).toContainText("AE · AED");
  await addCountry();
  await page.getByRole("combobox", { name: "Country" }).click();
  await expect(page.getByRole("option", { name: /Noon UAE/ })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("dialog").getByText("Where do you sell?")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Who ships is set on the country's own page.
  await page.getByRole("link", { name: /^Noon UAE/ }).click();
  await choose(page.getByLabel("Who ships Noon UAE orders"), "Both");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  // Its SKUs link to products like Amazon's.
  await page.getByRole("link", { name: "Inventory", exact: true }).click();
  const mug = page.getByRole("listitem", { name: "Maple leaf ceramic mug", exact: true });
  await mug.getByRole("button", { name: "Edit Maple leaf ceramic mug" }).click();
  const dialog = page.getByRole("dialog");
  await choose(dialog.getByLabel("Marketplace", { exact: true }), "Noon UAE");
  await dialog.getByLabel("Marketplace SKU", { exact: true }).fill("NOON-MAPLE-MUG");
  await dialog.getByRole("button", { name: "Link SKU" }).click();
  await expect(page.getByText("NOON-MAPLE-MUG linked")).toBeVisible();
  await expect(dialog.getByText(/Noon UAE · 1 unit per listing/)).toBeVisible();
});

test("walmart: add Walmart countries, say who ships, link a SKU, and remove one added by mistake", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Commerce", exact: true }).click();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  const addCountry = async () => {
    await page.getByRole("button", { name: "Add a channel" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /^Walmart/ })
      .click();
  };
  await addCountry();

  // A Canadian company is offered Walmart Canada first; the seller ships by default.
  const add = page.getByRole("dialog");
  await expect(add.getByRole("combobox", { name: "Walmart country" })).toContainText(
    "Walmart Canada",
  );
  await expect(add.getByRole("combobox", { name: "Who ships the orders?" })).toContainText(
    "Fulfilled by you",
  );
  await add.getByRole("button", { name: "Add country" }).click();
  await expect(page.getByText("Walmart Canada added")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Walmart Canada" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Walmart account" })).toBeVisible();

  // Who ships is changed on the country's own page.
  await choose(
    page.getByLabel("Who ships Walmart Canada orders"),
    "Walmart Fulfillment Services (WFS)",
  );
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await expect(page.getByRole("link", { name: /^Walmart Canada/ })).toContainText(
    "CA · CAD · Walmart ships (WFS)",
  );
  await expect(page.getByRole("link", { name: /^Walmart Canada/ })).toContainText("Not connected");

  // Canada can't be added twice; Mexico can, and goes again when added by mistake.
  await addCountry();
  await page.getByRole("combobox", { name: "Walmart country" }).click();
  await expect(page.getByRole("option", { name: /Walmart Canada/ })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await page.getByRole("option", { name: /Walmart Mexico/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Add country" }).click();
  await expect(page.getByText("Walmart Mexico added")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Walmart Mexico" })).toBeVisible();
  await page.getByRole("button", { name: "Remove channel" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove channel" }).click();
  await expect(page.getByText("Walmart Mexico removed")).toBeVisible();
  await expect(page.getByRole("link", { name: /^Walmart Mexico/ })).toHaveCount(0);

  // Its SKUs link to products like every other channel's.
  await page.getByRole("link", { name: "Inventory", exact: true }).click();
  const mug = page.getByRole("listitem", { name: "Maple leaf ceramic mug", exact: true });
  await mug.getByRole("button", { name: "Edit Maple leaf ceramic mug" }).click();
  const dialog = page.getByRole("dialog");
  await choose(dialog.getByLabel("Marketplace", { exact: true }), "Walmart Canada");
  await dialog.getByLabel("Marketplace SKU", { exact: true }).fill("WMT-MAPLE-MUG");
  await dialog.getByRole("button", { name: "Link SKU" }).click();
  await expect(page.getByText("WMT-MAPLE-MUG linked")).toBeVisible();
  await expect(dialog.getByText(/Walmart Canada · 1 unit per listing/)).toBeVisible();
});

test("website: add your own site, say what runs it, link a SKU, and remove one added by mistake", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Commerce", exact: true }).click();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  const addWebsite = async () => {
    await page.getByRole("button", { name: "Add a channel" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /^Website/ })
      .click();
  };
  await addWebsite();

  // The address is needed, and so is what runs the site; the company's own currency is offered.
  const add = page.getByRole("dialog");
  await expect(add.getByRole("combobox", { name: "Currency" })).toContainText("CAD");
  await add.getByLabel("Website address").fill("not a site");
  await add.getByRole("button", { name: "Add website" }).click();
  await expect(add.getByText("Enter the site's address, like yourshop.com.")).toBeVisible();
  await expect(add.getByText("Choose what runs the site.")).toBeVisible();

  // A pasted link is read down to the site; left without a name, the site is called by it.
  await add.getByLabel("Website address").fill("https://www.MapleMugs.example/shop?ref=1");
  await choose(
    add.getByRole("combobox", { name: "What runs the site?" }),
    "WooCommerce (WordPress)",
  );
  await add.getByRole("button", { name: "Add website" }).click();
  await expect(page.getByText("maplemugs.example added")).toBeVisible();
  await expect(page.getByRole("heading", { name: "maplemugs.example" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "The website" })).toBeVisible();
  await expect(page.getByText("No plugin to install.")).toBeVisible();

  // What runs it is changed on the site's own page, with how its orders will come in.
  await choose(page.getByLabel("What runs maplemugs.example"), "Shopify");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(page.getByText(/You make an app for your own store in Shopify/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect Shopify" })).toBeVisible();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  const row = page.getByRole("link", { name: /^maplemugs\.example/ });
  await expect(row).toContainText("Website · CAD · Shopify");
  await expect(row).toContainText("Not connected");

  // The same site can't be added twice, with or without www; another can, and goes again
  // when added by mistake.
  await addWebsite();
  await page.getByLabel("Website address").fill("www.maplemugs.example");
  await choose(
    page.getByRole("dialog").getByRole("combobox", { name: "What runs the site?" }),
    "Custom-built or something else",
  );
  await page.getByRole("dialog").getByRole("button", { name: "Add website" }).click();
  await expect(page.getByText("This website is already one of your channels.")).toBeVisible();
  await page.getByLabel("Website address").fill("mugs-outlet.example");
  await page.getByLabel("Name", { exact: true }).fill("Mugs Outlet");
  await page.getByRole("dialog").getByRole("button", { name: "Add website" }).click();
  await expect(page.getByText("Mugs Outlet added")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Mugs Outlet" })).toBeVisible();
  await page.getByRole("button", { name: "Remove channel" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove channel" }).click();
  await expect(page.getByText("Mugs Outlet removed")).toBeVisible();
  await expect(page.getByRole("link", { name: /^Mugs Outlet/ })).toHaveCount(0);

  // Its SKUs link to products like every other channel's.
  await page.getByRole("link", { name: "Inventory", exact: true }).click();
  const mug = page.getByRole("listitem", { name: "Maple leaf ceramic mug", exact: true });
  await mug.getByRole("button", { name: "Edit Maple leaf ceramic mug" }).click();
  const dialog = page.getByRole("dialog");
  await choose(dialog.getByLabel("Marketplace", { exact: true }), "maplemugs.example");
  await dialog.getByLabel("Marketplace SKU", { exact: true }).fill("WEB-MAPLE-MUG");
  await dialog.getByRole("button", { name: "Link SKU" }).click();
  await expect(page.getByText("WEB-MAPLE-MUG linked")).toBeVisible();
  await expect(dialog.getByText(/maplemugs\.example · 1 unit per listing/)).toBeVisible();
});

test("walmart: connect Walmart Canada with its API key, test it, replace it and disconnect", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Commerce", exact: true }).click();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await page.getByRole("link", { name: /^Walmart Canada/ }).click();
  const account = page.getByRole("region", { name: "Walmart account" });
  await account.getByRole("button", { name: "Connect Walmart" }).click();
  const dialog = page.getByRole("dialog");

  // A key Walmart doesn't know is refused, in Walmart's words, and nothing is saved.
  await dialog.getByLabel("Client ID").fill("wmt-e2e-unknown");
  await dialog.getByLabel("Client secret").fill("not-the-secret");
  await dialog.getByRole("button", { name: "Check and connect" }).click();
  await expect(page.getByText(/Walmart didn't accept this client ID and secret/)).toBeVisible();
  await expect(page.getByText(/Invalid client credentials/).first()).toBeVisible();

  // The real key connects; it can't see Inventory, which is said.
  await dialog.getByLabel("Client ID").fill("wmt-e2e-ca-client");
  await dialog.getByLabel("Client secret").fill("wmt-e2e-ca-secret");
  await dialog.getByRole("button", { name: "Check and connect" }).click();
  await expect(page.getByText("Walmart Canada connected")).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(account.getByText("Connected", { exact: true })).toBeVisible();
  await expect(account).toContainText("Key ending ient");
  const scopes = account.getByRole("definition").filter({ hasText: /access|View only/ });
  await expect(scopes).toHaveText(["View only", "Full access", "No access"]);
  await expect(account.getByText(/This key can't see Inventory yet/)).toBeVisible();

  // Testing it checks with Walmart again.
  await account.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByText("Walmart answered")).toBeVisible();

  // A key with Inventory replaces it; the warning goes.
  await account.getByRole("button", { name: "Replace key" }).click();
  await dialog.getByLabel("Client ID").fill("wmt-e2e-ca-full");
  await dialog.getByLabel("Client secret").fill("wmt-e2e-ca-full-secret");
  await dialog.getByRole("button", { name: "Check and replace" }).click();
  await expect(page.getByText("Key replaced")).toBeVisible();
  await expect(account).toContainText("Key ending full");
  await expect(account.getByText(/This key can't see/)).toHaveCount(0);

  // The channel list says it's connected.
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await expect(page.getByRole("link", { name: /^Walmart Canada/ })).toContainText("Connected");
  await page.getByRole("link", { name: /^Walmart Canada/ }).click();

  // Disconnecting deletes the key; the channel stays.
  await account.getByRole("button", { name: "Disconnect" }).click();
  await account.getByRole("button", { name: "Click again to disconnect" }).click();
  await expect(page.getByText("Walmart disconnected")).toBeVisible();
  await expect(account.getByRole("button", { name: "Connect Walmart" })).toBeVisible();
  await expect(page.getByRole("switch", { name: "Use Walmart Canada" })).toBeChecked();
});

test("walmart: bring in Walmart Canada's orders, shipped by the seller and by WFS, and open one", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Commerce", exact: true }).click();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await page.getByRole("link", { name: /^Walmart Canada/ }).click();

  // Walmart and the seller both ship this country's orders; its key is connected again.
  await choose(page.getByLabel("Who ships Walmart Canada orders"), "Both");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const account = page.getByRole("region", { name: "Walmart account" });
  await account.getByRole("button", { name: "Connect Walmart" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Client ID").fill("wmt-e2e-ca-full");
  await dialog.getByLabel("Client secret").fill("wmt-e2e-ca-full-secret");
  await dialog.getByRole("button", { name: "Check and connect" }).click();
  await expect(page.getByText("Walmart Canada connected")).toBeVisible();

  // Walmart Canada joins the orders already coming in; both lists come in, page by page.
  await page.getByRole("link", { name: "Orders", exact: true }).click();
  await page.getByRole("button", { name: "Bring theirs in too" }).click();
  const rows = page.getByRole("main");
  await expect(rows.getByText("108800000003")).toBeVisible({ timeout: 30_000 });
  await expect(rows.getByText("108800000001")).toBeVisible();
  await expect(rows.getByText("108800000002")).toBeVisible();

  // Walmart's states read like the others.
  await page.getByLabel("Search orders").fill("108800000002");
  await page.keyboard.press("Enter");
  await expect(rows.getByText("Cancelled").first()).toBeVisible();
  await expect(rows.getByText(/Walmart Canada/).first()).toBeVisible();

  // An order Walmart shipped says so; its SKU is the product linked before. No buyer details.
  await page.getByLabel("Search orders").fill("108800000003");
  await page.keyboard.press("Enter");
  await rows
    .getByRole("link", { name: /108800000003/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: /108800000003/ })).toBeVisible();
  await expect(page.getByText("Walmart Canada", { exact: true })).toBeVisible();
  await expect(page.getByText("Walmart (Walmart Fulfillment Services, WFS)")).toBeVisible();
  await expect(page.getByText("Maple leaf ceramic mug").first()).toBeVisible();
  await expect(page.getByText(/SKU WMT-MAPLE-MUG/)).toBeVisible();
  await expect(page.getByText("Synthetic Buyer")).toHaveCount(0);
});

test("walmart: look for Walmart Canada's settlement reports and check one, keeping nothing", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Commerce", exact: true }).click();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await page.getByRole("link", { name: /^Walmart Canada/ }).click();
  const reports = page.getByRole("region", { name: "Settlement reports" });
  await reports.getByRole("button", { name: "Look for settlement reports" }).click();
  await expect(reports.getByText("2 reports at Walmart")).toBeVisible();
  // The newest is chosen; its zipped file is opened and only its shape is shown.
  await reports.getByRole("button", { name: "Check this report" }).click();
  await expect(reports.getByText(/CSV · 16 columns · 4 rows/)).toBeVisible({ timeout: 15_000 });
  const columns = reports.getByRole("list", { name: "Columns in Walmart's settlement report" });
  await expect(columns.getByText("Purchase Order #", { exact: true })).toBeVisible();
  await expect(columns.getByText("Amount Type", { exact: true })).toBeVisible();
  // Nothing from the report's rows is shown.
  await expect(reports.getByText("WMT-MAPLE-MUG")).toHaveCount(0);
});

test("walmart: bring in Walmart Canada's settlements, kept row by row without buyer details", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Commerce", exact: true }).click();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await page.getByRole("link", { name: /^Walmart Canada/ }).click();
  const money = page.getByRole("region", { name: "Walmart settlements" });
  await expect(money.getByText("No settlements brought in yet.")).toBeVisible();
  await money.getByRole("button", { name: "Bring in from Walmart" }).click();
  await expect(page.getByText("2 settlements brought in")).toBeVisible({ timeout: 30_000 });
  // Each with its period, rows and payout, as the report says.
  const rows = money.getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("4 rows");
  await expect(rows.first()).toContainText("$52.07");
  // Bringing in again finds nothing new.
  await money.getByRole("button", { name: "Bring in from Walmart" }).click();
  await expect(page.getByText("Every settlement is already in")).toBeVisible();
  // Nothing that could say who or where a buyer is was kept.
  const kept = await withOwnerDb((db) =>
    db.query<{ data: string }>(`select data::text as data from walmart_settlement_rows`),
  );
  expect(kept.rows.length).toBe(8);
  expect(kept.rows.map((r) => r.data).join("\n")).not.toMatch(/Toronto|M0M|Synthetic/);
});

test("walmart: choose how Walmart posts, post a settlement and match its payout to the deposit", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);

  // Walmart's payout arrived in the bank, recorded as a sale by mistake.
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  await page.getByRole("button", { name: "Add income" }).click();
  await choose(page.locator("#tx-money"), "1010 · RBC Chequing");
  await page.locator("#tx-memo").fill("WALMART CA PAYOUT");
  await choose(page.getByLabel("Category 1", { exact: true }), "4000 · Sales");
  await page.getByLabel("Amount 1").fill("52.07");
  await page.getByRole("button", { name: "Add transaction" }).click();
  await expect(page.getByText("Transaction added")).toBeVisible();

  await page.getByRole("link", { name: "Commerce", exact: true }).click();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await page.getByRole("link", { name: /^Walmart Canada/ }).click();
  await page
    .getByRole("region", { name: "Walmart settlements" })
    .getByRole("link", { name: "Walmart money" })
    .click();
  await expect(page.getByRole("heading", { name: "Walmart money" })).toBeVisible();

  // The accounts, suggested from their names; the Walmart balance is added on the spot.
  await page.getByRole("link", { name: /Put Walmart in your books/ }).click();
  await expect(page.getByRole("heading", { name: "How Walmart posts" })).toBeVisible();
  const balance = page.getByRole("combobox", { name: "Walmart balance (what Walmart owes you)" });
  await balance.click();
  await page.locator('input[role="combobox"][aria-autocomplete="list"]').fill("Walmart balance");
  await page.getByRole("button", { name: "Add “Walmart balance” as a new account" }).click();
  await page
    .getByRole("dialog", { name: "Add an account" })
    .getByRole("button", { name: "Add account" })
    .click();
  await expect(balance).toContainText("Walmart balance");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Walmart posts with these accounts from now on.")).toBeVisible();

  // Each settlement is read by amount type, and one that adds up to its payout posts.
  const settlement = page.getByRole("row", { name: /^Walmart Canada, / }).first();
  await expect(settlement).toContainText("$59.97"); // sales: 39.98 + 19.99
  await expect(settlement).toContainText("($6.00)"); // Walmart's commission
  await expect(settlement).toContainText("($1.90)"); // WFS
  await expect(settlement.getByText("Ready to post")).toBeVisible();
  await settlement.getByRole("button", { name: /^Post Walmart Canada, / }).click();
  await expect(page.getByText(/^Walmart Canada, .* is in your books$/)).toBeVisible();
  await expect(settlement.getByText("In books", { exact: true })).toBeVisible();
  await expect(settlement.getByRole("link", { name: /^JE-/ })).toBeVisible();

  // Its payout finds the deposit.
  const payout = page
    .getByRole("region", { name: "Payouts to your bank" })
    .getByRole("listitem")
    .first();
  await expect(payout).toContainText(/Deposit of \$52\.07 into RBC Chequing .*now in .*Sales/);
  await payout.getByRole("button", { name: "Match", exact: true }).click();
  await expect(page.getByText("Deposit matched").first()).toBeVisible();
  await expect(payout.getByRole("link", { name: /Deposit of .* · JE-/ })).toBeVisible();

  // And back: the deposit returns to Sales and isn't suggested for this payout again.
  await toastsGone(page);
  await payout.getByRole("button", { name: "Unmatch" }).click();
  await expect(page.getByText("Deposit unmatched")).toBeVisible();
  await expect(payout).toContainText("No bank deposit of this amount found");

  // The settlement comes back out too.
  await toastsGone(page);
  await settlement
    .getByRole("button", { name: /^Take Walmart Canada, .* out of the books$/ })
    .click();
  await settlement.getByRole("button", { name: /^Click again to take Walmart Canada, / }).click();
  await expect(page.getByText(/^Walmart Canada, .* is out of your books$/)).toBeVisible();
  await expect(settlement.getByText("Ready to post")).toBeVisible();

  // Channel profit counts both settlements on Walmart Canada, read from their rows.
  const from = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const to = new Date().toISOString().slice(0, 10);
  const slug = new URL(page.url()).pathname.split("/")[2];
  await page.goto(`/o/${slug}/commerce/profit?from=${from}&to=${to}`);
  await expect(
    page.getByRole("columnheader", { name: /Walmart Canada.*2 Walmart settlements/ }),
  ).toBeVisible();
  await expect(page.getByRole("row", { name: /^Sales \$/ })).toContainText("$119.94");
  await expect(page.getByRole("row", { name: /^Paid out/ })).toContainText("$104.14");
});

test("walmart: bring in what WFS holds, see it on the channel, on Products and on Stock", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Commerce", exact: true }).click();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await page.getByRole("link", { name: /^Walmart Canada/ }).click();
  const wfs = page.getByRole("region", { name: "Stock at WFS" });
  await expect(wfs.getByText("Not brought in yet.")).toBeVisible();
  await wfs.getByRole("button", { name: "Bring in WFS stock" }).click();
  await expect(page.getByText("2 SKUs at WFS")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("39 units in Walmart's warehouses.")).toBeVisible();
  await expect(wfs).toContainText(/Sellable\s*35/);
  await expect(wfs).toContainText(/Held\s*4/);

  // The tote isn't linked to a product yet: Products offers it, with what WFS holds.
  const slug = new URL(page.url()).pathname.split("/")[2];
  await page.goto(`/o/${slug}/inventory/products`);
  await expect(page.getByRole("listitem", { name: "WMT-SPARE-TOTE" })).toContainText(
    "No orders yet · 5 at WFS",
  );

  // The mug is: Stock counts what WFS holds in its own Walmart column.
  await page.goto(`/o/${slug}/inventory/stock`);
  await expect(page.getByText(/Walmart: what WFS held as of/)).toBeVisible();
  const mug = page.getByRole("listitem").filter({ hasText: "Maple leaf ceramic mug" });
  await expect(mug).toContainText("34");
  await expect(mug).toContainText("4 held");

  // WFS's inventory log comes in with the other ledgers: a return and a damaged unit count,
  // a hold Bookalyze doesn't read yet is listed as not counted.
  await page.goto(`/o/${slug}/inventory/movements`);
  await page.getByRole("button", { name: /^Bring in from .*Walmart$/ }).click();
  await expect(page.getByText(/movements? brought in|Ledger up to date/)).toBeVisible({
    timeout: 60_000,
  });
  const card = page.locator("div.rounded-2xl").filter({ hasText: /^Walmart Canada/ });
  await expect(card).toContainText("5 movements");
  const notCounted = page.getByRole("region", { name: "Movements not counted yet" });
  await expect(notCounted).toContainText("Quality Hold");
});

test("walmart: upload a settlement report from Seller Center, again to replace it, and a wrong file", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Commerce", exact: true }).click();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await page.getByRole("link", { name: /^Walmart Canada/ }).click();
  const money = page.getByRole("region", { name: "Walmart settlements" });
  await expect(money.getByRole("listitem")).toHaveCount(2);

  // An older settlement, from before the API key: downloaded from Seller Center, buyer columns and all.
  const day = (back: number) => {
    const d = new Date(Date.now() - back * 86_400_000);
    return `${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}/${d.getUTCFullYear()}`;
  };
  const report = (payout: string) => ({
    name: "settlement.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      [
        "Period Start Date,Period End Date,Total Payout,Currency,Transaction Type,Purchase Order #,Amount,Amount Type,Customer Name,Ship to City",
        `${day(75)},${day(62)},${payout},CAD,Sale,108800000009,${payout},Product Price,Synthetic Buyer,Toronto`,
      ].join("\n"),
    ),
  });
  const files = money.getByLabel("Walmart settlement reports");
  await files.setInputFiles(report("24.99"));
  await expect(page.getByText(/^Settlement .* added$/)).toBeVisible({ timeout: 30_000 });
  await expect(money.getByRole("listitem")).toHaveCount(3);
  const uploaded = money.getByRole("listitem").last();
  await expect(uploaded.getByText("Uploaded")).toBeVisible();
  await expect(uploaded).toContainText("$24.99");

  // The same settlement again (Walmart corrected it): it replaces the one in, not a second copy.
  await toastsGone(page);
  await files.setInputFiles(report("25.99"));
  await expect(page.getByText(/^Settlement .* replaced$/)).toBeVisible({ timeout: 30_000 });
  await expect(money.getByRole("listitem")).toHaveCount(3);
  await expect(uploaded).toContainText("$25.99");

  // Another report altogether says what's wrong, and nothing is kept.
  await toastsGone(page);
  await files.setInputFiles({
    name: "orders.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Order,Total\n1,5\n"),
  });
  await expect(page.getByText(/isn't Walmart's settlement report/)).toBeVisible();
  await expect(money.getByRole("listitem")).toHaveCount(3);

  // No buyer details kept from the upload either.
  const kept = await withOwnerDb((db) =>
    db.query<{ data: string }>(`select data::text as data from walmart_settlement_rows`),
  );
  expect(kept.rows.map((r) => r.data).join("\n")).not.toMatch(/Toronto|M0M|Synthetic/);
});

test("walmart: link Walmart Connect, bring its ads in by item, and see them on Profit by product", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Commerce", exact: true }).click();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await page.getByRole("link", { name: /^Walmart Canada/ }).click();
  const ads = page.getByRole("region", { name: "Walmart Connect" });
  const advertiser = ads.getByLabel("Advertiser ID");

  // An advertiser that hasn't given Bookalyze access says how to give it, next to the field.
  await advertiser.fill("999");
  await ads.getByRole("button", { name: "Check and link" }).click();
  await expect(ads.getByText(/didn't give Bookalyze access to this advertiser/)).toBeVisible();

  await advertiser.fill("600 123");
  await ads.getByRole("button", { name: "Check and link" }).click();
  await expect(page.getByText("Walmart Connect linked")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/2 campaigns found/)).toBeVisible();
  await expect(ads).toContainText("Advertiser 600123");

  // Walmart names items by its item ID: the seller's catalog gives the mug's SKU; another item
  // isn't known, and says so.
  await toastsGone(page);
  await ads.getByRole("button", { name: "Bring in ads now" }).click();
  await expect(page.getByText("Ad spend brought in")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/1 item couldn't be matched to a SKU yet/)).toBeVisible();
  await page.reload();
  await expect(ads.getByText(/Ad spend in through/)).toBeVisible();
  const kept = await withOwnerDb((db) =>
    db.query<{ listing_ref: string; sku: string | null; spend: string }>(
      `select listing_ref, sku, sum(spend)::text as spend from ad_metrics
       where source = 'walmart_ads' group by listing_ref, sku order by listing_ref`,
    ),
  );
  expect(kept.rows).toEqual([
    { listing_ref: "5551", sku: "WMT-MAPLE-MUG", spend: "7.3000" },
    { listing_ref: "9999", sku: null, spend: "1.0000" },
  ]);

  // Profit by product counts the mug's Walmart ads.
  const channelPage = page.url();
  await ads.getByRole("link", { name: /Profit by product, after ads/ }).click();
  await expect(page.getByRole("heading", { name: "Profit by product" })).toBeVisible();
  const day = (n: number) =>
    new Date(Number(process.env.E2E_NOW ?? Date.now()) - n * 86_400_000).toISOString().slice(0, 10);
  await page.goto(`${page.url().split("?")[0]}?from=${day(29)}&to=${day(0)}`);
  const channel = page.getByRole("region", { name: /Walmart Canada/ });
  await expect(channel.getByRole("row", { name: /WMT-MAPLE-MUG/ })).toContainText("$7.30");

  // Unlinked: nothing new comes in, what's in stays.
  await page.goto(channelPage);
  await ads.getByRole("button", { name: "Unlink" }).click();
  await ads.getByRole("button", { name: "Click again to unlink" }).click();
  await expect(page.getByText("Walmart Connect unlinked")).toBeVisible();
  await expect(ads.getByLabel("Advertiser ID")).toBeVisible();
});

test("noon: connect Noon's API with the key file, test it and disconnect", async ({ page }) => {
  const keyFile = async (path: string) => ({
    name: "noon_credentials.json",
    mimeType: "application/json",
    buffer: Buffer.from(await (await fetch(`http://localhost:4012${path}`)).text()),
  });
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Commerce", exact: true }).click();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await page.getByRole("link", { name: /^Noon UAE/ }).click();
  const noon = page.getByRole("region", { name: "Noon's API" });
  await noon.getByRole("button", { name: "Connect Noon's API" }).click();
  const dialog = page.getByRole("dialog");

  // Another kind of file, then a key Noon doesn't know: both say what's wrong.
  await dialog.getByLabel("Key file").setInputFiles({
    name: "other.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ type: "service_account" })),
  });
  await dialog.getByRole("button", { name: "Check and connect" }).click();
  await expect(dialog.getByText(/isn't a Noon key file/)).toBeVisible();
  await dialog.getByLabel("Key file").setInputFiles(await keyFile("/test/unknown-key-file"));
  await dialog.getByRole("button", { name: "Check and connect" }).click();
  await expect(dialog.getByText(/Noon didn't accept this key/)).toBeVisible();

  await dialog.getByLabel("Key file").setInputFiles(await keyFile("/test/key-file"));
  await dialog.getByRole("button", { name: "Check and connect" }).click();
  await expect(page.getByText("Noon connected")).toBeVisible();
  await expect(page.getByText("5 reports available, payouts included").first()).toBeVisible();
  await expect(noon.getByText("Connected", { exact: true })).toBeVisible();
  await expect(noon.getByText(/Project PRJ000001/)).toBeVisible();

  await noon.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByText("Noon answered")).toBeVisible();

  // The payouts report, checked end to end: asked for, made by Noon, downloaded; only its
  // columns are shown.
  await noon.getByRole("button", { name: "Check the payouts report" }).click();
  await expect(page.getByText("Transaction view (payouts) checked")).toBeVisible({
    timeout: 30_000,
  });
  await expect(noon.getByText(/CSV file, compressed · 22 columns · \d+ rows/)).toBeVisible();
  const columns = noon.getByRole("list", { name: "Columns in Noon's payouts report" });
  await expect(columns.getByText("Reference Nr", { exact: true })).toBeVisible();
  await expect(columns.getByText("Net Proceeds", { exact: true })).toBeVisible();
  // Nothing from the rows is shown.
  await expect(noon.getByText(/REF-\d{4}-\d{2}-1/)).toHaveCount(0);

  // Every report the key can download is listed with its own check, to find the one a new task
  // needs by its columns.
  await noon.getByText("Reports this key can download (5)").click();
  const orders = noon.getByRole("listitem").filter({ hasText: "noon_orders_report" });
  await expect(orders.getByText("Orders report", { exact: true })).toBeVisible();
  await orders.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByText("Orders report checked")).toBeVisible({ timeout: 30_000 });
  await expect(
    noon
      .getByRole("list", { name: "Columns in Orders report" })
      .getByText("Order Nr", { exact: true }),
  ).toBeVisible();
  // A report that needs inputs Noon's description leaves out: they're asked for, then it works.
  const stock = noon.getByRole("listitem").filter({ hasText: "noon_fbn_stock_report" });
  await stock.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByText("Noon needs a few details for this report")).toBeVisible();
  await expect(stock.getByLabel("Country")).toHaveValue("ae");
  // Status and close date are still empty.
  await expect(stock.getByText("Noon needs this for the report.")).toHaveCount(2);
  await stock.getByLabel("Noon status").fill("active");
  // A day is picked with a date control, sent as YYYY-MM-DD.
  await expect(stock.getByLabel("Close date")).toHaveAttribute("type", "date");
  await stock.getByLabel("Close date").fill("2026-10-01");
  await stock.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByText("Fbn stock report checked")).toBeVisible({ timeout: 30_000 });

  // A year of Noon's transactions, a month at a time; bringing in again finds nothing new.
  await page.getByRole("link", { name: /Noon transactions/ }).click();
  await expect(page.getByRole("heading", { name: "Noon transactions" })).toBeVisible();
  await expect(page.getByText(/starts a year back/)).toBeVisible();
  await page.getByRole("button", { name: "Bring in from Noon" }).click();
  await expect(page.getByText(/\d+ transactions brought in/)).toBeVisible({ timeout: 60_000 });
  const uae = page.getByRole("region", { name: "Noon UAE" });
  await expect(uae.getByText("3 transactions").first()).toBeVisible();
  await expect(page.getByText(/In through/)).toBeVisible();
  await uae.getByText(/Transaction types Noon uses \(3\)/).click();
  await expect(uae.getByText("Storage Fee", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Bring in from Noon" }).click();
  await expect(page.getByText("Noon's transactions are up to date")).toBeVisible({
    timeout: 30_000,
  });
  // Noon's FBN inventory ledger, a year back: returns go back into stock, losses are written
  // off, and a type not read yet is listed.
  await page.getByRole("link", { name: "Inventory", exact: true }).click();
  await page.getByRole("link", { name: "Stock movements", exact: true }).click();
  await page.getByRole("button", { name: "Bring in from Amazon and Noon" }).click();
  await expect(page.getByText(/\d+ movements? brought in/)).toBeVisible({ timeout: 60_000 });
  await expect(
    page
      .getByText("Noon UAE", { exact: true })
      .locator("xpath=../..")
      .getByText(/^In through /),
  ).toBeVisible();
  // Last month: the mock's return (the 10th) and loss (the 12th) are both in it, whatever today
  // is (this month's may have only one of them yet).
  const now = new Date();
  const lastMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const lastMonth = lastMonthStart.toISOString().slice(0, 7);
  const lastMonthName = lastMonthStart.toLocaleDateString("en-CA", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const noonMug = page
    .getByRole("region", { name: `Movements in ${lastMonthName}` })
    .getByRole("listitem", { name: "NOON-MAPLE-MUG", exact: true });
  await expect(noonMug).toContainText("Maple leaf ceramic mug");
  await expect(noonMug).toContainText("+1");
  await expect(noonMug).toContainText("-1");
  const notCounted = page.getByRole("region", { name: "Movements not counted yet" });
  await expect(notCounted.getByText(/^relabel ·/)).toBeVisible();

  // Noon's ledger summary comes in after it: what Noon holds on its latest day, beside your
  // lots, and each day's movements checked against the detailed ledger.
  const againstNoon = page.getByRole("region", { name: /^Your stock against .*Noon's$/ });
  const mugAtNoon = againstNoon.getByRole("listitem", {
    name: "Maple leaf ceramic mug",
    exact: true,
  });
  await expect(mugAtNoon).toContainText(/At Noon\s*(39|40)/);
  const checked = page.getByRole("region", { name: "Noon's numbers checked" });
  await expect(checked.getByText(/1 product doesn't add up/)).toBeVisible();
  await expect(
    checked.getByRole("listitem", { name: /^Maple leaf ceramic mug, \w/ }),
  ).toContainText("Summary -1 · Ledger 0");
  // Or uploaded: a later day says what Noon holds now.
  const today = now.toISOString().slice(0, 10);
  await page.getByLabel("Inventory ledger file").setInputFiles({
    name: "noon-summary.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      [
        "date,location,nfsku,sku,partner_sku,partner_barcode,inventory_condition,opening_quantity,inbound_quantity,vendor_return_quantity,disposal_quantity,customer_outbound_quantity,customer_return_quantity,transfer_in_quantity,transfer_out_quantity,transit_quantity,lost_quantity,found_quantity,damaged_quantity,other_quantity,closing_quantity",
        `${today},DXB01,N1,Z1,NOON-MAPLE-MUG,0001,sellable,25,0,0,0,0,0,0,0,0,0,0,0,0,25`,
        `${today},DXB01,N1,Z1,NOON-MAPLE-MUG,0001,damaged,2,0,0,0,0,0,0,0,0,0,0,0,0,2`,
      ].join("\n"),
    ),
  });
  await page.getByRole("button", { name: "Add Noon's stock" }).click();
  await expect(page.getByText("Noon's stock added")).toBeVisible();
  await expect(mugAtNoon).toContainText(/At Noon\s*25\s*\+2 not sellable/);
  // The next upload shows the same toast: let this one close first.
  await toastsGone(page);

  // Noon's newer report covers dates you choose, which the file doesn't say: they're asked for.
  await page.getByLabel("Inventory ledger file").setInputFiles({
    name: "noon-period.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      [
        "fulfillment_type,id_partner,country_code,warehouse_code,pbarcode,sku,opening_stock,in_transit,inbound_received,customer_shipment,return_reinbound,qc_fail_return,vendor_return,liquidation,dispose,relabel,warehouse_transfer,lost_and_found,unknown_transactions,closing_stock",
        "fbn,1,AE,DXB01,0001,NOON-MAPLE-MUG,25,0,0,-1,0,0,0,0,0,0,0,0,0,24",
      ].join("\n"),
    ),
  });
  const periodDialog = page.getByRole("dialog");
  await periodDialog.getByLabel("From").fill(`${lastMonth}-21`);
  // Up to yesterday: today's summary above stays what Noon holds now.
  const yesterday = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);
  await periodDialog.getByLabel("To").fill(yesterday);
  await periodDialog.getByRole("button", { name: "Add Noon's stock" }).click();
  await expect(page.getByText("Noon's stock added")).toBeVisible();
  await expect(mugAtNoon).toContainText(/At Noon\s*25\s*\+2 not sellable/);
  // And taken out again.
  const removePeriod = checked.getByRole("button", {
    name: /^Remove Noon's summary for .+ – /,
  });
  await removePeriod.click();
  await checked.getByRole("button", { name: /^Confirm: remove Noon's summary for/ }).click();
  await expect(page.getByText(/^Noon's summary for .* removed$/)).toBeVisible();
  await expect(mugAtNoon).toContainText(/At Noon\s*25\s*\+2 not sellable/);

  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await page.getByRole("link", { name: /^Noon UAE/ }).click();

  // Disconnecting keeps the Noon countries.
  await noon.getByRole("button", { name: "Disconnect" }).click();
  await noon.getByRole("button", { name: "Click again to disconnect" }).click();
  await expect(page.getByText("Noon disconnected")).toBeVisible();
  await expect(noon.getByRole("button", { name: "Connect Noon's API" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Noon UAE" })).toBeVisible();
});

test("noon: upload Noon's transaction view", async ({ page }) => {
  // Last month's sale, already brought in from Noon's API, and a sale in Saudi Arabia.
  const d = new Date();
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1));
  const ym = last.toISOString().slice(0, 7);
  const file = [
    "Contract,Contract Title,Reference Nr,Order Nr,Item Nr,Order Date,Transaction Date,Title,SKUs,Partner SKUs,Transaction Type,Currency,Net Proceeds,Referral Fee including VAT,Fullfilment & Logistics Fees including VAT,Shipping Credits including VAT,Other Order Fees including VAT,Order Subsidies including VAT,Non-Order Fees including VAT,Non-Order Subsidies including VAT,Others including VAT,Total",
    `C1,Noon UAE,REF-${ym}-1,NAE${ym.replace("-", "")}0001,ITEM-1,${ym}-01,${ym}-02,"Maple mug, large",Z1,NOON-MAPLE-MUG,Order,AED,100.00,-8.40,-6.30,0,0,2.00,0,0,0,87.30`,
    `C2,Noon KSA,REF-SA-1,NSA0001,ITEM-1,${ym}-04,${ym}-05,Maple mug,Z1,NOON-MAPLE-MUG,Order,SAR,50.00,-4.00,-3.00,0,0,0,0,0,0,43.00`,
  ].join("\n");
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Commerce", exact: true }).click();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await page.getByRole("link", { name: /^Noon UAE/ }).click();
  await page.getByRole("link", { name: /Noon transactions/ }).click();
  await expect(page.getByRole("heading", { name: "Noon transactions" })).toBeVisible();
  await page.getByLabel("Noon transaction files").setInputFiles({
    name: "noon-transactions.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(file),
  });
  await expect(page.getByText("noon-transactions.csv: 1 transaction added")).toBeVisible();
  await expect(page.getByText("1 transaction refreshed.")).toBeVisible();
  // Noon KSA wasn't a channel yet: rows in riyals add it.
  const ksa = page.getByRole("region", { name: "Noon KSA" });
  await expect(ksa.getByText("1 transaction", { exact: true })).toBeVisible();

  // Another kind of file says so.
  await page.getByLabel("Noon transaction files").setInputFiles({
    name: "statement.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Date,Description,Amount\n2026-10-01,Coffee,4.50"),
  });
  await expect(page.getByText(/statement.csv: This isn't Noon's transaction view/)).toBeVisible();

  // Noon's orders come from its rows: last month's order, shipped by Noon (Noon UAE ships Both).
  await page.getByRole("link", { name: "Orders", exact: true }).click();
  await page
    .getByRole("link", { name: new RegExp(`NAE${ym.replace("-", "")}0001`) })
    .first()
    .click();
  await expect(page.getByText("Noon (Fulfilled by Noon, FBN)")).toBeVisible();
  await expect(page.getByText("Noon UAE", { exact: true }).first()).toBeVisible();
});

test("noon: choose how Noon posts, post a month and check the Noon balance", async ({ page }) => {
  // Last month (uploaded and brought in above). The company keeps CAD books, so the AED month
  // posts at that day's rate (the dirham via its US dollar peg): store it, as the daily job would.
  const d = new Date();
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 0));
  const lastDay = last.toISOString().slice(0, 10);
  const label = new Intl.DateTimeFormat("en-CA", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(last);
  await withOwnerDb((db) =>
    db.query(
      `insert into fx_rates (date, base, quote, rate, source) values ($1, 'CAD', 'USD', 1.3650, 'Bank of Canada')
       on conflict (date, base, quote) do update set rate = excluded.rate`,
      [lastDay],
    ),
  );
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Commerce", exact: true }).click();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await page.getByRole("link", { name: /^Noon UAE/ }).click();
  await page.getByRole("link", { name: /Noon transactions/ }).click();

  // The accounts, suggested from their names; the Noon balance is added on the spot.
  await page.getByRole("link", { name: /Put Noon in your books/ }).click();
  await expect(page.getByRole("heading", { name: "How Noon posts" })).toBeVisible();
  await expect(page.getByText(/Suggested from your accounts' names/)).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Noon's fees", exact: true })).toContainText(
    "Payment processing fees",
  );
  await page.getByRole("combobox", { name: "Noon balance (what Noon holds for you)" }).click();
  await page.locator('input[role="combobox"][aria-autocomplete="list"]').fill("Noon balance");
  await page.getByRole("button", { name: "Add “Noon balance” as a new account" }).click();
  await page
    .getByRole("dialog", { name: "Add an account" })
    .getByRole("button", {
      name: "Add account",
    })
    .click();
  await expect(
    page.getByRole("combobox", { name: "Noon balance (what Noon holds for you)" }),
  ).toContainText("Noon balance");
  await page.getByRole("switch", { name: "Post Noon automatically" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Noon posts with these accounts from now on.")).toBeVisible();

  // Last month posts as one entry; the balance in the books agrees with Noon's rows.
  const uae = page.getByRole("region", { name: "Noon UAE" });
  const month = uae.getByRole("listitem", { name: label, exact: true });
  await expect(month.getByText("Ready to post")).toBeVisible();
  await month.getByRole("button", { name: `Post ${label}` }).click();
  await expect(page.getByText(`${label} is in your books`)).toBeVisible();
  await expect(month.getByText(/Posted as JE-/)).toBeVisible();
  await expect(month.getByText("In books", { exact: true })).toBeVisible();
  const balance = page.getByRole("region", { name: "Noon balance in AED" });
  await expect(balance.getByText(/not in the books yet/)).toBeVisible();
  await expect(balance.getByText(/Everything else agrees with Noon/)).toBeVisible();

  // And back out.
  await month.getByRole("button", { name: `Take ${label} out of the books` }).click();
  await month.getByRole("button", { name: `Click again to take ${label} out` }).click();
  await expect(page.getByText(`${label} is out of your books`)).toBeVisible();
  await expect(month.getByText("Ready to post")).toBeVisible();

  // Noon has its own column in Channel profit, from its rows.
  const slug = new URL(page.url()).pathname.split("/")[2];
  await page.goto(`/o/${slug}/commerce/profit?from=${lastDay.slice(0, 8)}01&to=${lastDay}`);
  await expect(page.getByRole("columnheader", { name: /Noon UAE/ })).toBeVisible();
  await expect(
    page.getByRole("columnheader", { name: /Noon UAE.*Noon transactions/ }),
  ).toBeVisible();
  await expect(page.getByRole("rowheader", { name: "Promotions and subsidies" })).toBeVisible();
  const profitUrl = page.url();

  // Switched off, it keeps what it earned, tagged so it reads as past earnings.
  await expect(page.getByRole("columnheader", { name: /Switched off/ })).toHaveCount(0);
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await page.getByRole("link", { name: /^Noon UAE/ }).click();
  await page.getByRole("switch", { name: "Use Noon UAE" }).click();
  await expect(page.getByText("Switched off", { exact: true })).toBeVisible();
  await page.goto(profitUrl);
  await expect(page.getByRole("columnheader", { name: /Noon UAE.*Switched off/ })).toBeVisible();
  await page.getByRole("link", { name: "Channels", exact: true }).click();
  await page.getByRole("link", { name: /^Noon UAE/ }).click();
  await page.getByRole("switch", { name: "Use Noon UAE" }).click();
  await expect(page.getByRole("switch", { name: "Use Noon UAE" })).toBeChecked();
});

test("settlements: Amazon, Noon and eBay money are one click apart", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Settlements", exact: true }).click();
  const tabs = page.getByRole("navigation", { name: "Marketplace money" });
  await expect(tabs.getByRole("link", { name: "Amazon" })).toHaveAttribute("aria-current", "page");
  await tabs.getByRole("link", { name: "Noon" }).click();
  await expect(page.getByRole("heading", { name: "Noon transactions" })).toBeVisible();
  await expect(tabs.getByRole("link", { name: "Noon" })).toHaveAttribute("aria-current", "page");
  await tabs.getByRole("link", { name: "eBay" }).click();
  await expect(page.getByRole("heading", { name: "eBay money" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Bring in from eBay" })).toBeVisible();
  await tabs.getByRole("link", { name: "Amazon" }).click();
  await expect(page.getByRole("heading", { name: "Settlements" })).toBeVisible();
});

test("home: what needs your attention, each line opening where it's done", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  const list = page.getByRole("region", { name: "Needs your attention" });
  await expect(list).toBeVisible();
  // The eBay month taken back out of the books above is ready to post again.
  await list.getByRole("link", { name: /eBay months? ready to post/ }).click();
  await expect(page.getByRole("heading", { name: "eBay money" })).toBeVisible();
  await page.goBack();
  await list.getByRole("link", { name: /transactions? to review/ }).click();
  await expect(page).toHaveURL(/accounting\/transactions\?status=unreviewed/);
  // Every transaction, 25 a page: the size is kept in the address; with more than one page,
  // page numbers and the next page.
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  await expect(page).toHaveURL(/accounting\/transactions$/);
  await choose(page.getByLabel("Transactions per page"), "25");
  await expect(page).toHaveURL(/\?per=25$/);
  const pages = page.getByRole("navigation", { name: "Pages" });
  const summary = page.getByText(/^(\d+–\d+ of )?[\d,]+ transactions$/);
  const total = Number(
    ((await summary.innerText()).match(/([\d,]+) transactions$/)?.[1] ?? "0").replace(/,/g, ""),
  );
  if (total > 25) {
    await expect(pages.getByRole("link", { name: "Page 1" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await pages.getByRole("link", { name: "Next page" }).click();
    await expect(page).toHaveURL(/\?per=25&page=2$/);
    await expect(pages.getByRole("link", { name: "Page 2" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.getByText(/^26–\d+ of [\d,]+ transactions$/)).toBeVisible();
    await pages.getByRole("link", { name: "Previous page" }).click();
    await expect(pages.getByRole("link", { name: "Page 1" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  } else {
    await expect(pages).toHaveCount(0);
  }
  await page.getByRole("link", { name: "Home", exact: true }).click();
  // Stock: SKUs to link, and cost of goods sold months to post.
  await list
    .getByRole("link", { name: /marketplace SKUs? (isn't|aren't) linked to a product/ })
    .click();
  await expect(
    page.getByRole("heading", { name: "SKUs that aren't linked to a product yet" }),
  ).toBeVisible();
  await page.goBack();
  await list.getByRole("link", { name: /months? of cost of goods sold to post/ }).click();
  await expect(page.getByRole("heading", { name: "Cost of goods sold" })).toBeVisible();
  await page.goBack();
  // Noon's two stock reports disagreed on a day (the Noon test above).
  await list.getByRole("link", { name: /Noon's stock reports disagree on \d+ products?/ }).click();
  await expect(page.getByRole("region", { name: "Noon's numbers checked" })).toBeVisible();
});

test("reorder: when each product runs out, how many to order, and the order filled in", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Inventory", exact: true }).click();
  await page.getByRole("link", { name: "Reorder", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Reorder" })).toBeVisible();
  // The coaster sells slowly and has no stock left: order now. The mug has plenty.
  const coaster = page.getByRole("listitem", { name: "Birch coaster" });
  await expect(coaster.getByText("Order now", { exact: true })).toBeVisible();
  await expect(coaster).toContainText("Out of stock");
  await expect(coaster).toContainText(/a month/);
  const mug = page.getByRole("listitem", { name: "Maple leaf ceramic mug" });
  await expect(mug.getByText("Enough stock")).toBeVisible();

  // The company's lead time and cover.
  await page.getByRole("button", { name: "Lead time and cover" }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("Lead time (days)").fill("30");
  await dialog.getByLabel("Each order should last (days)").fill("0");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("How long an order should last is at least 1 day.")).toBeVisible();
  await dialog.getByLabel("Each order should last (days)").fill("90");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Reorder settings saved")).toBeVisible();
  await expect(page.getByText(/Lead time 30 days, each order lasting 90 days/)).toBeVisible();

  // The coaster comes in cartons of 12: the order rounds up to whole cartons.
  await coaster.getByRole("button", { name: "Reorder settings for Birch coaster" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Units in a carton").fill("12");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved for Birch coaster")).toBeVisible();
  await expect(coaster).toContainText("cartons of 12");
  const order = coaster.getByRole("link", { name: /^Order \d+$/ });
  const quantity = Number((await order.innerText()).replace(/\D/g, ""));
  expect(quantity % 12).toBe(0);

  // "Order" opens a new purchase order with the coaster and the quantity in it.
  await order.click();
  await expect(page.getByRole("heading", { name: "New purchase order" })).toBeVisible();
  await expect(page.getByLabel("Product 1", { exact: true })).toContainText("Birch coaster");
  await expect(page.getByLabel("Quantity 1", { exact: true })).toHaveValue(String(quantity));
});

test("purchase orders: fill one in from an Alibaba receipt, check it, then save it", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Inventory", exact: true }).click();
  await page.getByRole("link", { name: "Purchase orders", exact: true }).click();
  await page.getByRole("link", { name: "New purchase order" }).click();
  await expect(page.getByRole("heading", { name: "New purchase order" })).toBeVisible();

  // The receipt is read in the browser and only fills the form.
  await page.getByLabel("Alibaba receipt (PDF)").setInputFiles({
    name: "alibaba-receipt.pdf",
    mimeType: "application/pdf",
    buffer: alibabaReceiptPdf({
      orderNumber: "900000000001",
      orderDate: "6:34 PM, Sep 2nd, 2026 (PDT)",
      seller: ["Maple Glassworks Co., Ltd.", "No. 1, Example Road,", "Ningbo, Zhejiang, CN"],
      items: [
        {
          title: ["Maple leaf ceramic mug 350ml custom logo wholesale"],
          qty: "200.00",
          unit: "USD 2.47",
          total: "USD 493.00",
        },
        {
          title: ["Bamboo tray for coffee mugs eco friendly", "custom size"],
          qty: "50.00",
          unit: "USD 1.20",
          total: "USD 60.00",
        },
      ],
      totals: [
        ["Subtotal", "USD 553.00"],
        ["Shipping fee", "USD 40.00"],
        ["Order total", "USD 593.00"],
      ],
    }),
  });
  const filled = page.getByRole("region", { name: "Filled in from a receipt" });
  await expect(filled.getByText("Filled in from alibaba-receipt.pdf")).toBeVisible();
  await expect(
    filled.getByText("Maple Glassworks Co., Ltd. isn't one of your vendors yet."),
  ).toBeVisible();
  await expect(
    filled.getByText("Choose the product for the line Alibaba describes."),
  ).toBeVisible();
  await expect(page.getByLabel("Order date")).toHaveValue("2026-09-02");
  await expect(page.getByLabel("Supplier's reference (optional)")).toHaveValue("900000000001");
  await expect(page.getByLabel("Product 1", { exact: true })).toContainText(
    "Maple leaf ceramic mug",
  );
  await expect(page.getByLabel("Quantity 1", { exact: true })).toHaveValue("200");
  // 200 at 2.47 would be 494.00; Alibaba charged 493.00, so the cost of one is worked back.
  await expect(page.getByLabel("Cost of one 1", { exact: true })).toHaveValue("2.465");
  await expect(page.getByText("worked out from the total")).toBeVisible();
  await expect(page.getByText("On the receipt: Bamboo tray for coffee mugs")).toBeVisible();
  await expect(page.getByLabel("Notes (optional)")).toHaveValue(/Shipping fee USD 40\.00/);
  await expect(page).toHaveURL(/\/purchase-orders\/new$/);

  // Checked and corrected by hand: the seller added as a vendor, the tray line dropped.
  await page.getByRole("button", { name: "Add as a vendor" }).click();
  await expect(page.getByText("Maple Glassworks Co., Ltd. added to your vendors")).toBeVisible();
  await expect(page.getByLabel("Supplier", { exact: true })).toContainText(
    "Maple Glassworks Co., Ltd.",
  );
  await page.getByRole("button", { name: "Remove product 2" }).click();
  await expect(page.getByLabel("Order total")).toHaveValue("493.00");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText(/PO-\d+ created/)).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /PO-\d+ · Maple Glassworks Co\., Ltd\./ }),
  ).toBeVisible();
});

test("purchase orders: a payment plan, payments to the supplier and to a shipper", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Inventory", exact: true }).click();
  await page.getByRole("link", { name: "Purchase orders", exact: true }).click();
  await page.getByRole("link", { name: /Maple Glassworks/ }).click();
  await page.getByRole("button", { name: "Mark as sent" }).click();
  await expect(page.getByText(/PO-\d+ marked as sent/)).toBeVisible();
  const payments = page.getByRole("region", { name: "Payments" });
  await expect(payments.getByText("No payments yet.")).toBeVisible();

  // The plan: 35% upfront, then a fixed amount for the rest (USD 493.00 in all).
  await payments.getByRole("button", { name: "Add a payment plan" }).click();
  const planDialog = page.getByRole("dialog");
  await planDialog.getByLabel("Part 1: percentage", { exact: true }).fill("35");
  await expect(planDialog.getByText("= US$172.55")).toBeVisible();
  await planDialog.getByRole("button", { name: "Add a part" }).click();
  await expect(planDialog.getByLabel("Part 2: amount", { exact: true })).toHaveValue("320.45");
  await planDialog.getByLabel("Part 2: what it's for").fill("Balance");
  await expect(planDialog.getByText("The parts cover the whole order.")).toBeVisible();
  await planDialog.getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByText("Payment plan saved")).toBeVisible();
  const plan = payments.getByRole("list", { name: "Payment plan" });
  await expect(plan.getByRole("listitem")).toHaveCount(2);
  await expect(plan.getByRole("listitem").first()).toContainText("To pay");

  // The upfront part, paid from a CAD account: the dialog suggests it from the plan.
  await payments.getByRole("button", { name: "Record a payment" }).click();
  const pay = page.getByRole("dialog");
  await expect(pay.getByLabel("What it's for (optional)")).toHaveValue("Upfront");
  await expect(pay.getByText("35% of the order is US$172.55.")).toBeVisible();
  await choose(pay.getByLabel("Paid from", { exact: true }), "1000 · Cash on hand");
  await pay.getByLabel(/What left the account/).fill("236.00");
  await pay.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText("Payment recorded")).toBeVisible();
  await expect(payments.getByText("Paid (35.0%)")).toBeVisible();
  await expect(plan.getByRole("listitem").first()).toContainText("Paid");
  await expect(payments.getByRole("listitem", { name: /Payment Upfront/ })).toContainText(
    "$236.00 left the account",
  );

  // Freight paid to someone else doesn't count toward the supplier.
  await payments.getByRole("button", { name: "Record a payment" }).click();
  await choose(pay.getByLabel("Paid to", { exact: true }), "Office Depot");
  await pay.getByLabel("What it's for (optional)").fill("Sea freight");
  await pay.getByLabel(/How much/).fill("80");
  await pay.getByRole("button", { name: "Record payment" }).click();
  const freight = payments.getByRole("listitem", { name: /Payment Sea freight/ });
  await expect(freight).toContainText("to Office Depot");
  await expect(payments.getByText("Paid (35.0%)")).toBeVisible();

  // A transaction already in the books can be linked, but not twice.
  await payments.getByRole("button", { name: "Record a payment" }).click();
  await expect(pay.getByLabel(/How much/)).toHaveValue("320.45");
  await pay.getByRole("button", { name: "Already in my books" }).click();
  await pay.getByLabel("Search your transactions").fill("Upfront");
  await pay.getByRole("button", { name: /Upfront/ }).click();
  await pay.getByRole("button", { name: "Link payment" }).click();
  await expect(pay.getByText("That transaction is already a payment on this order.")).toBeVisible();
  await pay.getByRole("button", { name: "Cancel" }).click();

  // Taking a payment off the order asks once more.
  await freight.getByRole("button", { name: "Take this payment off the order" }).click();
  await freight.getByRole("button", { name: "Confirm: take this payment off the order" }).click();
  await expect(page.getByText("Payment taken off the order")).toBeVisible();
  await expect(freight).toHaveCount(0);
});

test("purchase orders in the books: payments on deposits, deliveries into stock, settling", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Inventory", exact: true }).click();
  await page.getByRole("link", { name: "Purchase orders", exact: true }).click();

  // Switched on for orders from September: the Alibaba order's upfront payment moves to deposits.
  const setting = page.getByRole("region", { name: "Purchases in your books" });
  await expect(setting).toContainText("Purchases aren't in your books yet.");
  await setting.getByRole("button", { name: "Put purchases in the books" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("For orders dated from").fill("2026-09-01");
  await dialog.getByRole("button", { name: "Put them in the books" }).click();
  await expect(page.getByText(/Purchase orders are in the books from that date/)).toBeVisible();
  // On, nothing needs doing: the card goes, and "How purchases post" in the header explains it.
  await expect(setting).toHaveCount(0);
  await page.getByRole("button", { name: "How purchases post" }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "In your books for orders from September 1, 2026.",
  );
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("link", { name: /Maple Glassworks/ }).click();
  const deposits = page.getByRole("region", { name: "Supplier deposits for this order" });
  await expect(deposits).toContainText("Paid in$236.00");
  await expect(deposits).toContainText("Into stock$0.00");
  await expect(deposits).toContainText("Payments wait here until the goods arrive.");

  // Everything arrives at 1.36: USD 493.00 is CAD 670.48 into stock, more than paid so far.
  await page.getByRole("button", { name: "Record a delivery" }).click();
  const delivery = page.getByRole("dialog");
  // The day's rate is filled in when it arrives: wait for it, then change it.
  await expect(delivery.getByLabel("Exchange rate")).not.toHaveValue("");
  await delivery.getByLabel("Exchange rate").fill("1.36");
  await delivery.getByRole("button", { name: "Record delivery" }).click();
  await expect(page.getByText("Everything on this order has arrived.").first()).toBeVisible();
  await expect(deposits).toContainText("Into stock$670.48");
  await expect(deposits).toContainText("Owed$434.48");
  await expect(deposits.getByRole("button", { name: "Settle the difference" })).toBeVisible();

  // Freight for that delivery, paid to a shipper: it goes on the delivery's landed cost too, so
  // the stock carries what was paid.
  const payments = page.getByRole("region", { name: "Payments" });
  await payments.getByRole("button", { name: "Record a payment" }).click();
  const pay = page.getByRole("dialog");
  await choose(pay.getByLabel("Paid to", { exact: true }), "Office Depot");
  await pay.getByLabel("What it's for (optional)").fill("Sea freight");
  await choose(pay.getByLabel("For which delivery (optional)"), /^Delivery of /);
  await expect(pay.getByLabel("On the delivery's landed cost")).toContainText(
    "Add it as a new cost",
  );
  await expect(pay.getByLabel("Kind of cost")).toContainText("Freight");
  await pay.getByLabel(/How much/).fill("40");
  await pay.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText("Added to the delivery's landed cost.")).toBeVisible();
  await expect(deposits).toContainText("Into stock$710.48");
  await expect(deposits).toContainText("Owed$434.48");
  const freight = payments.getByRole("listitem", { name: /Payment Sea freight/ });
  await expect(freight).toContainText(/On the landed cost of the delivery of/);

  // On the landed cost page it shows as paid: its amount is the payment's.
  await page.getByRole("link", { name: /^Landed cost of the delivery on / }).click();
  await expect(page.getByLabel("Amount 1")).toHaveValue("40");
  await expect(page.getByLabel("Amount 1")).toHaveAttribute("readonly", "");
  await expect(page.getByText(/so its amount (and rate )?(is|are) the payment's/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove cost 1" })).toHaveCount(0);

  // A cost entered by hand (CAD 25 of duty) is paid from its own row: "Pay or link" opens the
  // order's payment dialog with the delivery, the cost and the amount filled in.
  await page.getByRole("button", { name: "Add a cost" }).click();
  await page.getByLabel("Amount 2", { exact: true }).fill("25");
  await page.getByRole("button", { name: "Save landed cost" }).click();
  await expect(page.getByText("Landed cost saved")).toBeVisible();
  await expect(deposits).toContainText("Into stock$735.48");
  await page.getByRole("link", { name: /^Landed cost of the delivery on / }).click();
  await expect(page.getByText(/^Not paid yet\./)).toBeVisible();
  await page.getByRole("link", { name: "Pay or link" }).click();
  const payCost = page.getByRole("dialog");
  await expect(payCost.getByLabel(/How much/)).toHaveValue("25");
  await expect(payCost.getByLabel("On the delivery's landed cost")).toContainText("Duty");
  // Who was paid isn't known yet: it's asked for.
  await payCost.getByRole("button", { name: "Record payment" }).click();
  await expect(payCost.getByText(/Choose who you paid: the shipping company/)).toBeVisible();
  // A customs broker that isn't a vendor yet is added from the list itself.
  await payCost.getByLabel("Paid to", { exact: true }).click();
  await page.getByPlaceholder("Search or add a vendor").fill("Harbour Customs Brokers");
  await page.getByRole("button", { name: "Add “Harbour Customs Brokers” as a new vendor" }).click();
  await expect(page.getByText("Harbour Customs Brokers added as a vendor")).toBeVisible();
  await expect(payCost.getByLabel("Paid to", { exact: true })).toContainText(
    "Harbour Customs Brokers",
  );
  await payCost.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText("The delivery's landed cost now uses what you paid.")).toBeVisible();
  await expect(payments.getByText(/to Harbour Customs Brokers/)).toBeVisible();
  await expect(deposits).toContainText("Into stock$735.48");
  await expect(deposits).toContainText("Owed$434.48");
});

test("purchase orders: type the cost of one, the line total or the order total", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Inventory", exact: true }).click();
  await page.getByRole("link", { name: "Purchase orders", exact: true }).click();
  await page.getByRole("link", { name: "New purchase order" }).click();
  await choose(page.getByLabel("Supplier", { exact: true }), "Office Depot");
  await choose(page.getByLabel("Product 1", { exact: true }), "Maple leaf ceramic mug");
  await page.getByLabel("Quantity 1", { exact: true }).fill("200");

  // A line total paid as one sum: the cost of one is worked out, and the total stays exact.
  await page.getByLabel("Line total 1", { exact: true }).fill("3514.77");
  await expect(page.getByLabel("Cost of one 1", { exact: true })).toHaveValue("17.5739");
  await expect(page.getByLabel("Order total")).toHaveValue("3514.77");

  // More units for the same total: the cost of one follows.
  await page.getByLabel("Quantity 1", { exact: true }).fill("300");
  await expect(page.getByLabel("Cost of one 1", { exact: true })).toHaveValue("11.7159");
  await expect(page.getByLabel("Line total 1", { exact: true })).toHaveValue("3514.77");

  // The cost of one typed in: the line total follows.
  await page.getByLabel("Cost of one 1", { exact: true }).fill("2.5");
  await expect(page.getByLabel("Line total 1", { exact: true })).toHaveValue("750.00");

  // A second product, then the whole order's total spread over both by their totals.
  await page.getByRole("button", { name: "Add a product" }).click();
  await choose(page.getByLabel("Product 2", { exact: true }), "Maple leaf ceramic mug");
  await page.getByLabel("Quantity 2", { exact: true }).fill("100");
  await page.getByLabel("Line total 2", { exact: true }).fill("250");
  await page.getByLabel("Order total").fill("2000");
  await page.getByLabel("Order total").press("Enter");
  await expect(page.getByLabel("Line total 1", { exact: true })).toHaveValue("1500.00");
  await expect(page.getByLabel("Line total 2", { exact: true })).toHaveValue("500.00");
  await expect(page.getByLabel("Cost of one 1", { exact: true })).toHaveValue("5");

  // Saved exactly.
  await page.getByLabel("Line total 1", { exact: true }).fill("1499.99");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText(/PO-\d+ created/)).toBeVisible();
  await expect(
    page.getByRole("listitem", { name: "Maple leaf ceramic mug" }).first(),
  ).toContainText("$1,499.99");
});

test("invoicing: an invoice made, issued, paid in full, and in the books", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await expect(page).toHaveURL(/\/o\//);
  const base = page.url().replace(/(\/o\/[^/]+).*/, "$1");
  await page.goto(`${base}/invoicing/new?kind=invoice`);

  // A customer from Accounting, one free-text line, then Issue: it's numbered and posted.
  await choose(page.locator("#contact"), "Northwind Traders");
  // A new invoice starts with no lines.
  await page.getByRole("button", { name: /Add the first line/ }).click();
  await page.getByLabel("Line 1 description", { exact: true }).fill("Bookkeeping, October");
  await page.getByLabel("Line 1 quantity", { exact: true }).fill("2");
  await page.getByLabel("Line 1 price", { exact: true }).fill("400");
  await expect(page.getByText("$800.00").first()).toBeVisible();
  await page.getByRole("button", { name: "Issue invoice" }).first().click();
  await expect(page.getByText(/INV-\d+ issued/)).toBeVisible();
  await expect(page).toHaveURL(/\/invoicing\/documents\/[0-9a-f-]{36}$/);
  const number = (await page.getByRole("heading", { level: 1 }).textContent())?.match(
    /INV-\d+/,
  )?.[0];
  expect(number).toBeTruthy();

  // Sent by email: the customer's address is filled in, and the email links to its page.
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.locator("#send-to")).toHaveValue("billing@northwind.example");
  await expect(page.locator("#send-subject")).toHaveValue(new RegExp(`Invoice ${number}`));
  // The PDF is left off so this doesn't depend on a local Chrome; the link is what's checked.
  await page.getByLabel(/Attach the PDF/).click();
  await page.getByRole("dialog").getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText(`${number} sent to billing@northwind.example`)).toBeVisible();
  await expect(page.getByText("Emailed to billing@northwind.example")).toBeVisible();
  const documentUrl = page.url();

  // The customer opens it: no sign-in, no app around it, and the visit is on the timeline.
  const link = await latestLink("billing@northwind.example", "/d/");
  const customer = await page.context().browser()?.newPage();
  if (!customer) throw new Error("No browser");
  await customer.goto(link);
  await expect(customer.getByRole("heading", { name: new RegExp(`${number}`) })).toBeVisible();
  await expect(customer.getByText("Amount due")).toBeVisible();
  await expect(customer.getByRole("link", { name: "Customers & vendors" })).toHaveCount(0);
  await expect
    .poll(
      async () => {
        await page.goto(documentUrl);
        return page.getByText("Opened by the customer").count();
      },
      { timeout: 10_000 },
    )
    .toBeGreaterThan(0);
  await customer.close();

  // Paid in full into the bank: the amount starts at what's owed.
  await page.getByRole("button", { name: "Record a payment" }).click();
  await choose(page.locator("#pay-account"), "RBC Chequing");
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText(`${number} is paid`)).toBeVisible();
  await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();

  // On the invoices list as paid, and nothing left to chase.
  await page.goto(`${base}/invoicing/invoices`);
  await expect(page.getByRole("link", { name: new RegExp(`${number}`) }).first()).toBeVisible();
  await page.goto(`${base}/invoicing`);
  await expect(page.getByText(number as string).first()).toBeVisible();
});

test("the privacy policy is public and linked from sign-in", async ({ browser }) => {
  const page = await browser.newPage();
  await page.goto("/sign-in");
  await page.getByRole("link", { name: "Privacy policy" }).click();
  await expect(page).toHaveURL(/\/privacy-policy$/);
  await expect(page.getByRole("heading", { name: "Privacy policy", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Connected services" })).toBeVisible();
  await expect(page.getByRole("link", { name: "info@bookalyze.com" }).first()).toBeVisible();
  await page.close();
});

test("the terms of service are public and linked from sign-up", async ({ browser }) => {
  const page = await browser.newPage();
  await page.goto("/sign-up");
  const agreement = page.getByText("By creating an account you agree to the");
  await expect(agreement).toBeVisible();
  // The footer links the terms too; this is the one in the sentence under the form.
  await agreement.getByRole("link", { name: "Terms of service" }).click();
  await expect(page).toHaveURL(/\/terms$/);
  await expect(page.getByRole("heading", { name: "Terms of service", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Not professional advice" })).toBeVisible();
  // The site's header: Features opens a menu of every feature page, and the page of them all.
  const header = page.getByRole("banner");
  await header.getByRole("button", { name: "Features" }).click();
  await expect(header.getByRole("button", { name: "Features" })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(header.getByRole("link", { name: /Amazon review requests/ })).toHaveAttribute(
    "href",
    /\/features\/review-requests$/,
  );
  await expect(header.getByRole("link", { name: "All features" })).toHaveAttribute(
    "href",
    /\/features$/,
  );
  await page.keyboard.press("Escape");
  await expect(header.getByRole("link", { name: /Amazon review requests/ })).toHaveCount(0);
  await page.getByRole("contentinfo").getByRole("link", { name: "Privacy policy" }).click();
  await expect(page).toHaveURL(/\/privacy-policy$/);
  await page.close();
});

test("invite-only sign-up blocks strangers", async ({ page }) => {
  await signUp(page, "Stranger", `stranger+${run}@example.com`, "some-long-password");
  await expect(page.getByText(/invite-only for now/i).last()).toBeVisible();
  await expect(page).toHaveURL(/sign-up/);
});

test("an invited teammate can sign up and join", async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Team members", exact: true }).click();
  await page.locator("#invite-email").fill(teammate.email);
  await page.getByRole("button", { name: "Send invite" }).click();
  await expect(page.getByText(`Invitation sent to ${teammate.email}`)).toBeVisible();
  const inviteUrl = await latestLink(teammate.email, "accept-invitation");

  await signOut(page);
  await page.goto(inviteUrl);
  await page.getByRole("link", { name: "Create account" }).click();
  await page.locator("#name").fill(teammate.name);
  await expect(page.locator("#email")).toHaveValue(teammate.email);
  await page.locator("#password").fill(teammate.password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await verifyEmail(page, teammate.email);

  await expect(page).toHaveURL(/accept-invitation/);
  await page.getByRole("button", { name: "Accept invitation" }).click();
  await expect(page).toHaveURL(/\/o\/maple-goods-/);
  await page.getByRole("link", { name: "Team members", exact: true }).click();
  await expect(page.getByText(`${teammate.name} (you)`)).toBeVisible();
  // Members can't change settings.
  await page.getByRole("link", { name: "Features", exact: true }).click();
  await expect(page.getByText("Only owners and admins can change features.")).toBeVisible();
});

test("support: a ticket from Help, the desk's reply and note, a reply by email, and the website's enquiries", async ({
  page,
  request,
}) => {
  // A member opens a ticket from Help & support.
  await signIn(page, teammate.email, teammate.password);
  await page.getByRole("link", { name: "Help & support", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Help & support" })).toBeVisible();
  await page.getByRole("button", { name: "Send to support" }).click();
  await expect(page.getByText("Choose what it's about.")).toBeVisible();
  await choose(page.locator("#support-topic"), "Help with my account");
  await page.locator("#support-subject").fill(`Payout not matching ${run}`);
  await page
    .locator("#support-message")
    .fill("My Amazon.ae payout doesn't match the deposit in my CAD account.");
  await page.getByRole("button", { name: "Send to support" }).click();
  await expect(page.getByRole("heading", { name: `Payout not matching ${run}` })).toBeVisible();
  await expect(page.getByText("Waiting on us")).toBeVisible();
  const ticketUrl = page.url();
  // The desk is emailed, with the ticket's reply address.
  await expect
    .poll(async () =>
      (await readFile(".dev-mail.log", "utf8")).includes(`] Payout not matching ${run}`),
    )
    .toBe(true);
  // Members aren't the support desk.
  const desk = await page.goto("/admin/support");
  expect(desk?.status()).toBe(404);

  // The desk (a platform admin) adds a note and replies.
  await signOut(page);
  await signIn(page, owner.email, owner.password);
  await page.goto("/admin/support");
  await page.getByRole("link", { name: new RegExp(`Payout not matching ${run}`) }).click();
  await expect(page.getByText("Needs a reply").first()).toBeVisible();
  await page.locator("#desk-internal").click();
  await page
    .locator("#desk-reply")
    .fill("AED settlement into a CAD account: an exchange difference.");
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(page.getByText("Note added")).toBeVisible();
  await page.locator("#desk-internal").click();
  await page
    .locator("#desk-reply")
    .fill(
      "Open the settlement and choose Match at this rate; the difference posts as an exchange loss.",
    );
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(page.getByText("Reply sent")).toBeVisible();
  await expect(page.getByText("Waiting on the customer").first()).toBeVisible();
  await expect(latestLink(teammate.email, "/help/")).resolves.toContain("/help/");

  // The member sees the reply, not the note, and Home asks them to answer.
  await signOut(page);
  await signIn(page, teammate.email, teammate.password);
  await expect(page.getByText("1 support reply is waiting for you")).toBeVisible();
  await page.goto(ticketUrl);
  await expect(page.getByText("Match at this rate", { exact: false })).toBeVisible();
  await expect(page.getByText("an exchange difference")).toHaveCount(0);
  await expect(page.getByText("Waiting on you")).toBeVisible();

  // They answer by email: the signed webhook adds the new part, without the quoted history.
  const token = await withOwnerDb(async (db) => {
    const result = await db.query<{ token: string }>(
      "select token from support_tickets where subject = $1",
      [`Payout not matching ${run}`],
    );
    return result.rows[0]?.token ?? "";
  });
  const event = JSON.stringify({
    type: "email.received",
    data: {
      email_id: `e2e-${run}`,
      created_at: new Date().toISOString(),
      from: `${teammate.name} <${teammate.email}>`,
      to: [`support-${token}@in.e2e.test`],
      subject: `Re: Payout not matching ${run}`,
      text: "That worked, thank you!\n\nOn Tue, Oct 21, 2026 Bookalyze <support@in.e2e.test> wrote:\n> Open the settlement",
    },
  });
  const id = `msg_${run}`;
  const timestamp = String(Math.floor(Date.now() / 1000));
  const key = Buffer.from("ZTJlLXdlYmhvb2stc2VjcmV0LTAwMDAwMDAwMDAwMA==", "base64");
  const signature = createHmac("sha256", key)
    .update(`${id}.${timestamp}.${event}`)
    .digest("base64");
  const send = () =>
    request.post("/api/inbound/email", {
      headers: { "svix-id": id, "svix-timestamp": timestamp, "svix-signature": `v1,${signature}` },
      data: event,
    });
  expect(await (await send()).json()).toEqual({ result: "replied" });
  // The same webhook again adds nothing.
  expect(await (await send()).json()).toEqual({ result: "ignored" });
  await page.reload();
  await expect(page.getByText("That worked, thank you!")).toBeVisible();
  await expect(page.getByText("by email")).toBeVisible();
  await expect(page.getByText("Waiting on us")).toBeVisible();
  await page.getByRole("button", { name: "Mark as solved" }).click();
  await expect(page.getByText("Marked as solved")).toBeVisible();

  // The website's contact form: refused without the shared secret, a ticket with it.
  const enquiry = {
    name: "Wendy Website",
    email: `wendy+${run}@example.com`,
    company: "Desert Goods",
    topic: "coverage",
    message: "Do you support Amazon.eg? We sell there and on Noon Egypt.",
  };
  expect((await request.post("/api/support/intake", { data: enquiry })).status()).toBe(401);
  const created = await request.post("/api/support/intake", {
    headers: { authorization: "Bearer e2e-support-intake-secret-0000000000000000" },
    data: enquiry,
  });
  expect(created.status()).toBe(200);
  expect((await created.json()).ticket).toMatch(/^T-\d{4,}$/);
  await signOut(page);
  await signIn(page, owner.email, owner.password);
  await page.goto("/admin/support");
  const website = page.getByRole("link", { name: /Do you support Amazon\.eg\?/ });
  await expect(website).toContainText("Website");
  await website.click();
  await expect(page.getByText("Company: Desert Goods")).toBeVisible();
  await expect(page.getByText("Website enquiry (no company)")).toBeVisible();
});

test("growth: where a new account came from is kept, and only admins see the Growth page", async ({
  page,
  browser,
}) => {
  const newcomer = { name: "Nadia Newcomer", email: `newcomer+${run}@example.com` };
  await signIn(page, owner.email, owner.password);
  await page.getByRole("link", { name: "Team members", exact: true }).click();
  await page.locator("#invite-email").fill(newcomer.email);
  await page.getByRole("button", { name: "Send invite" }).click();
  await expect(page.getByText(`Invitation sent to ${newcomer.email}`)).toBeVisible();
  const inviteUrl = await latestLink(newcomer.email, "accept-invitation");

  // They first arrive from a newsletter, then sign up from the invitation.
  const visitor = await browser.newContext();
  const theirs = await visitor.newPage();
  await theirs.goto(`/sign-in?utm_source=newsletter-${run}&utm_campaign=october`);
  await expect
    .poll(async () => (await visitor.cookies()).some((c) => c.name === "bkz_src"))
    .toBe(true);
  await theirs.goto(inviteUrl);
  await theirs.getByRole("link", { name: "Create account" }).click();
  await theirs.locator("#name").fill(newcomer.name);
  await theirs.locator("#password").fill("maple-leaf-sunrise");
  await theirs.getByRole("button", { name: "Create account" }).click();
  await expect(theirs.getByRole("heading", { name: "Check your email" })).toBeVisible();
  // Members don't see Growth.
  await verifyEmail(theirs, newcomer.email);
  expect((await theirs.goto("/admin/growth"))?.status()).toBe(404);
  await visitor.close();

  // The platform admin sees them, under the newsletter, and isn't counted themselves.
  await page.goto("/admin/growth?days=7");
  await expect(page.getByRole("heading", { name: "Growth" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sign-up funnel" })).toBeVisible();
  const row = page.getByRole("row", { name: new RegExp(`newsletter-${run}`) });
  await expect(row.getByRole("cell").nth(1)).toHaveText("1");
});

test("a Google-only user can set a password and then sign in with it", async ({ page }) => {
  test.setTimeout(60_000);
  // A real Google round-trip needs live OAuth credentials, so simulate a Google-only account:
  // invite the user, let them sign up, then remove their password login so only Google remains.
  await withOwnerDb((db) =>
    db.query(
      `insert into invitation (organization_id, email, role, status, expires_at, inviter_id)
       select m.organization_id, $1, 'member', 'pending', now() + interval '1 day', m.user_id
       from member m join "user" u on u.id = m.user_id where u.email = $2 limit 1`,
      [googleOnly.email, owner.email],
    ),
  );
  // Sign-up is rate limited per IP (brute-force protection); let the window from earlier tests pass.
  await page.waitForTimeout(11_000);
  await signUp(page, googleOnly.name, googleOnly.email, googleOnly.password);
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await verifyEmail(page, googleOnly.email);
  await expect(page).toHaveURL(/\/onboarding/);
  await withOwnerDb(async (db) => {
    const { rows } = await db.query(`select id from "user" where email = $1`, [googleOnly.email]);
    const userId = rows[0].id;
    await db.query(`delete from account where user_id = $1 and provider_id = 'credential'`, [
      userId,
    ]);
    await db.query(
      `insert into account (account_id, provider_id, user_id, created_at, updated_at)
       values ($1, 'google', $2, now(), now())`,
      [`google-sub-${run}`, userId],
    );
  });

  await page.goto("/account/security");
  await expect(page.getByText("You signed up with Google.")).toBeVisible();
  // The password rules: the server refuses a common password and one made of the person's name.
  await page.locator("#password").fill("Password2026!");
  await expect(page.getByText("At least 12 characters")).toBeVisible();
  await page.locator("#confirm").fill("Password2026!");
  await page.getByRole("button", { name: "Set password" }).click();
  await expect(page.getByText(/too common or easy to guess/)).toBeVisible();
  await page.locator("#password").fill("gina-google-forever");
  await page.locator("#confirm").fill("gina-google-forever");
  await page.getByRole("button", { name: "Set password" }).click();
  await expect(page.getByText(/Don't use your name, your email address/)).toBeVisible();
  await page.locator("#password").fill("brand-new-password");
  await page.locator("#confirm").fill("brand-new-password");
  await page.getByRole("button", { name: "Set password" }).click();
  await expect(page.getByText(/Password set\. You can now sign in/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Change password" })).toBeVisible();

  await signOut(page);
  await signIn(page, googleOnly.email, "brand-new-password");
  await expect(page).toHaveURL(/\/onboarding/);
});

test("billing: the plan chosen at sign-up, its trial ending, a switch to a smaller package makes only its module read-only, cancelled, then review requests on their own", async ({
  page,
}) => {
  await signIn(page, owner.email, owner.password);
  // The read-only banner links Plan and billing too.
  const sidebar = page.getByRole("navigation", { name: "Main" });
  await sidebar.getByRole("link", { name: "Plan and billing", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Plan and billing" })).toBeVisible();
  // Chosen at sign-up: everything is open for 30 days, then the card is charged for the plan.
  await expect(
    page.getByRole("heading", {
      name: "Books Pro, Marketplaces, Stock and cost of goods, Review requests and Invoicing Pro",
    }),
  ).toBeVisible();
  await expect(page.getByText("Free trial: 30 days left")).toBeVisible();
  await expect(page.getByText("Free until the trial ends")).toBeVisible();
  await expect(page.getByText(/Your card is charged on .+ unless you cancel/)).toBeVisible();
  await expect(page.getByText(/Read-only, because they aren't in the plan/)).toHaveCount(0);

  // Day 31 (the stand-in ends the trial): the first charge, and from now on the plan decides.
  await page.getByRole("button", { name: "Manage billing" }).click();
  await expect(page.getByRole("heading", { name: "Stripe test portal" })).toBeVisible();
  await page.getByRole("button", { name: "End trial" }).click();
  await expect(page.getByText("Active", { exact: true })).toBeVisible();
  await expect(page.getByText(/Free trial/)).toHaveCount(0);
  await expect(page.getByText(/Read-only, because they aren't in the plan/)).toHaveCount(0);

  // Untick Stock in the app (plans change here, not in Stripe's portal): only Inventory turns
  // read-only. Stripe changes the subscription's prices in place.
  await expect(page.getByRole("heading", { name: "Change your plan" })).toBeVisible();
  await expect(page.getByRole("button", { name: "This is your plan" })).toBeVisible();
  await planRow(page, /^Stock and cost of goods/).click();
  await expect(page.getByRole("complementary", { name: "Your plan" })).toContainText(
    /Total\s*\$24 \/ month/,
  );
  await page.getByRole("button", { name: "Change plan" }).click();
  await expect(
    page.getByRole("heading", { name: "Books Pro, Marketplaces and Review requests" }),
  ).toBeVisible();
  const banner = page.getByText(/Read-only, because they aren't in the plan/).first();
  await expect(banner).toBeVisible();
  await expect(page.locator("main").getByText("Inventory", { exact: true }).first()).toBeVisible();

  // Inventory opens, but a change is refused and explained.
  await page.getByRole("link", { name: "Reorder", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Reorder" })).toBeVisible();
  await page.getByRole("button", { name: "Lead time and cover" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(/settings\/billing\?readonly=inventory/);
  await expect(page.getByText("Inventory is read-only.")).toBeVisible();

  // Review requests and the books carry on as before.
  await page.getByRole("link", { name: "Automatic requests", exact: true }).first().click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Automatic requests are on")).toBeVisible();

  // Cancelled: everything switched on is read-only, and nothing is deleted.
  await sidebar.getByRole("link", { name: "Plan and billing", exact: true }).click();
  await page.getByRole("button", { name: "Manage billing" }).click();
  await page.getByRole("button", { name: "Cancel subscription" }).click();
  await expect(page.getByRole("heading", { name: "Choose a plan" })).toBeVisible();
  await expect(banner).toContainText("Accounting");
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Transactions" })).toBeVisible();

  // Review requests on its own: requests work, and so do Commerce's connections and orders.
  await sidebar.getByRole("link", { name: "Plan and billing", exact: true }).click();
  // Wait for the billing page before reading its address (the click navigates asynchronously).
  await expect(page).toHaveURL(/\/settings\/billing(\?|$)/);
  await page.goto(`${page.url().split("?")[0]}?plan=reviews`);
  await expect(
    page.getByText("Ticked from the link you followed.", { exact: false }),
  ).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Your plan" })).toContainText(
    /Total\s*\$9 \/ month/,
  );
  await page.getByRole("button", { name: "Continue to payment" }).click();
  await expect(page.getByRole("heading", { name: "Stripe test checkout" })).toBeVisible();
  await page.getByRole("button", { name: "Pay" }).click();
  await expect(page.getByRole("heading", { name: "Review requests", exact: true })).toBeVisible();
  await expect(
    page.getByText(/with your marketplaces connected and their orders brought in/),
  ).toBeVisible();
  await expect(banner).toContainText(
    "Commerce (apart from connecting marketplaces and bringing in orders)",
  );
  await page.getByRole("link", { name: "Automatic requests", exact: true }).first().click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Automatic requests are on")).toBeVisible();
  await sidebar.getByRole("link", { name: "Channels", exact: true }).click();
  await page.getByRole("link", { name: /^Noon UAE/ }).click();
  await page.getByRole("switch", { name: "Use Noon UAE" }).click();
  await expect(page.getByText("Switched off", { exact: true })).toBeVisible();
  await page.getByRole("switch", { name: "Use Noon UAE" }).click();
  await expect(page.getByRole("switch", { name: "Use Noon UAE" })).toBeChecked();
  // The rest of Commerce stays read-only, and says what the plan does include.
  await sidebar.getByRole("link", { name: "Settlements", exact: true }).click();
  await page.getByRole("button", { name: "Bring in settlements" }).click();
  await expect(page).toHaveURL(/settings\/billing\?readonly=commerce/);
  await expect(page.getByText("Commerce is read-only.")).toBeVisible();
  await expect(page.getByText(/the rest of it needs Books Pro and Marketplaces/)).toBeVisible();
});

test("free plan: signs up with no card, turns on its free books, moves up to Invoicing Pro, and meets Books Pro", async ({
  page,
}) => {
  // The invoicing sign-up has its own heading (e2e runs invite-only, so the description is the invite note).
  await page.goto("/sign-up?plan=invoicing");
  await expect(page.getByRole("heading", { name: "Start invoicing free" })).toBeVisible();

  // An owner adds an invoicing-only company: fewer questions (no financial year).
  await signIn(page, owner.email, owner.password);
  await page.goto("/onboarding?plan=invoicing");
  await expect(page.getByText("Step 1 of 3")).toBeVisible();
  await page.locator("#name").fill(`Paper Lane ${run}`);
  await page.locator("#legalName").fill("Paper Lane Studio");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Where you operate" })).toBeVisible();
  await choose(page.locator("#countryCode"), "Canada");
  await choose(page.locator("#subdivisionCode"), "Ontario");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  await expect(page.getByText(/Your financial year ends 31 December/)).toBeVisible();
  await page.getByRole("button", { name: "Create and start invoicing" }).click();

  // The plan step starts on free invoicing: no card, no trial.
  await expect(page).toHaveURL(/\/start\/paper-lane-.*plan=invoicing/);
  await expect(page.getByText("No card needed", { exact: true })).toBeVisible();
  await expect(page.getByText("No card needed. Move up any time.")).toBeVisible();
  await expect(page.getByText("Start free: invoicing and books")).toHaveCount(0);
  // $0 needs no card, so there's no payment page: the company opens straight away.
  await page.getByRole("button", { name: "Start free, no card" }).click();
  await expect(page).toHaveURL(/\/o\/paper-lane-/);

  // Plan and billing: the free plan, with the books one click away (they're free too).
  const slug = new URL(page.url()).pathname.split("/")[2];
  await page.goto(`/o/${slug}/settings/billing`);
  await expect(
    page.getByRole("heading", { name: "Invoicing and books", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Free forever · no card on file needed")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your books are free too" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "When you want more" })).toBeVisible();
  // The free plan isn't offered again; Invoicing Pro comes ticked, with what it adds.
  await expect(page.getByText("Start free, no card")).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: /^Invoicing Pro/ })).toBeChecked();
  await expect(
    page.getByText("Your own templates: a visual designer, or your own HTML"),
  ).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Your plan" })).toContainText(
    /Total\s*\$9 \/ month/,
  );

  // Moving up takes a card in Checkout (this owner's trial went to their first company), and the
  // free subscription is cancelled without undoing the new plan.
  await page.getByRole("button", { name: "Continue to payment" }).click();
  await expect(page.getByRole("heading", { name: "Stripe test checkout" })).toBeVisible();
  await expect(page.getByText("invoicing_pro_month")).toBeVisible();
  await expect(page.getByText("Card charged today")).toBeVisible();
  await page.getByRole("button", { name: "Pay" }).click();
  await expect(page.getByRole("heading", { name: "Invoicing Pro" })).toBeVisible();
  await expect(page.getByText("Active", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "When you want more" })).toHaveCount(0);
  // The free plan's cancellation arrives after: the plan stays Invoicing Pro.
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Invoicing Pro" })).toBeVisible();

  // The free books, one click from home: every invoice is already in them.
  await page.goto(`/o/${slug}`);
  await expect(page.getByRole("heading", { name: "Your books are free too" })).toBeVisible();
  await page.getByRole("button", { name: "Open my books" }).click();
  await expect(page).toHaveURL(/\/accounting\/transactions/);
  await expect(page.getByRole("heading", { name: "Transactions" })).toBeVisible();

  // Rules and Wise are Books Pro: the pages open and say how to get them.
  await page.goto(`/o/${slug}/banking/rules`);
  await expect(
    page.getByRole("heading", { name: "Sort transactions as they arrive" }),
  ).toBeVisible();
  await page.goto(`/o/${slug}/banking/accounts`);
  await expect(page.getByText("with Books Pro.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect Wise" })).toHaveCount(0);
  await page.getByRole("link", { name: "Upgrade · $9/month" }).click();
  // The link names the prompt, so the upgrade can be traced back to it.
  await expect(page).toHaveURL(/settings\/billing\?upgrade=books_pro&from=books\.bank_sync/);
  await expect(page.getByText("Books Pro, $9/month.")).toBeVisible();

  // The moments: a second statement upload offers Wise sync, and an Amazon deposit offers
  // Marketplaces.
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date());
  const payouts = {
    name: "statement.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      `Date,Description,Withdrawals,Deposits\n${day},AMAZON.COM.CA ULC DEPOSIT,,1840.22\n${day},Office rent,950.00,\n`,
    ),
  };
  await page.goto(`/o/${slug}/banking/accounts`);
  await page.getByRole("button", { name: "Upload a statement" }).click();
  const upload = page.getByRole("dialog");
  await choose(upload.locator("#statement-account"), "1000 · Cash on hand");
  await upload.getByLabel("Statement file").setInputFiles(payouts);
  await upload.getByRole("button", { name: "Bring in 2 transactions" }).click();
  await expect(page.getByText(/2 new transactions to sort/)).toBeVisible();
  await expect(page.getByText(/Bank with Wise\?/)).toHaveCount(0);
  await page.getByRole("button", { name: "Upload statement" }).click();
  await upload.getByLabel("Statement file").setInputFiles(payouts);
  await upload.getByRole("button", { name: "Bring in 2 transactions" }).click();
  await expect(
    page.getByText("Bank with Wise? Books Pro brings these in every day."),
  ).toBeVisible();

  await page.goto(`/o/${slug}/accounting/transactions`);
  await expect(
    page.getByText("Split your Amazon payouts into sales, fees and tax with Marketplaces."),
  ).toBeVisible();
  await page.getByRole("link", { name: "See Marketplaces" }).click();
  await expect(page).toHaveURL(/settings\/billing\?upgrade=marketplaces&from=marketplaces\.payout/);
  await expect(page.getByRole("checkbox", { name: /^Marketplaces/ })).toBeChecked();
});
