/**
 * Tells IndexNow (Bing, Yandex, Seznam, Naver; Bing's index also feeds ChatGPT and Copilot search)
 * that every page in the live sitemap may have changed, so they crawl it soon instead of whenever.
 * Run after a deploy that changes content: `pnpm --filter @bookalyze/marketing indexnow`.
 * The key is public by design: it's the name and content of public/<key>.txt, which proves we
 * own the site.
 */
const SITE = process.env.SITE_URL ?? "https://bookalyze.com";
const KEY = "576a0ab687e2494faf9f1873c4588414";

const sitemap = await (await fetch(`${SITE}/sitemap.xml`)).text();
const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
if (!urlList.length) throw new Error(`No URLs in ${SITE}/sitemap.xml`);

const res = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify({
    host: new URL(SITE).host,
    key: KEY,
    keyLocation: `${SITE}/${KEY}.txt`,
    urlList,
  }),
});
// biome-ignore lint/suspicious/noConsole: a command-line script reports to the terminal
console.log(`IndexNow: ${urlList.length} URLs, HTTP ${res.status} ${await res.text()}`);
if (!res.ok) process.exit(1);
