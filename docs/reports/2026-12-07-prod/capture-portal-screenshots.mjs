// Capture authenticated screenshots of the Fischer Portal on TEST.
//
// Usage:
//   PORTAL_URL=https://servicetest.richard-fischer.de \
//   PORTAL_USER=screenshot-admin PORTAL_PASSWORD=... \
//   bun capture-portal-screenshots.mjs <output-directory>
//
// The script logs in, then captures a fixed set of pages. Credentials are read
// only from the environment and are never printed. Cookies stay in the
// temporary browser context.

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const outDir = process.argv[2];
if (!outDir) {
  console.error("usage: bun capture-portal-screenshots.mjs <output-directory>");
  process.exit(2);
}

const base = (process.env.PORTAL_URL ?? "https://servicetest.richard-fischer.de").replace(/\/$/, "");
const user = process.env.PORTAL_USER;
const pass = process.env.PORTAL_PASSWORD;

if (!user || !pass) {
  console.error("PORTAL_USER and PORTAL_PASSWORD are required");
  process.exit(2);
}

const pages = [
  { path: "/", file: "09-portal-dashboard.png", name: "Dashboard" },
  { path: "/system", file: "10-portal-system.png", name: "System" },
  { path: "/versionen", file: "11-portal-versionen.png", name: "Versionen" },
];

mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome",
  headless: true,
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  ignoreHTTPSErrors: true,
  locale: "de-DE",
  timezoneId: "Europe/Berlin",
});
const page = await context.newPage();

page.on("console", (msg) => {
  if (msg.type() === "error") console.error("console:", msg.text().slice(0, 300));
});
page.on("pageerror", (err) => console.error("pageerror:", String(err).slice(0, 300)));

console.log("login:", `${base}/`);
await page.goto(`${base}/`, { waitUntil: "domcontentloaded", timeout: 30_000 });
await page.locator("#u").fill(user);
await page.locator("#p").fill(pass);
await page.locator("button[type=submit]").click();
await page.waitForTimeout(4_000);

const afterLogin = page.url();
console.log("after login:", afterLogin);
if (afterLogin.includes("/login")) {
  console.error("login did not succeed");
  await browser.close();
  process.exit(1);
}

for (const entry of pages) {
  const url = `${base}${entry.path}`;
  console.log(`capture ${entry.name}: ${url}`);
  await page.goto(url, { waitUntil: "networkidle", timeout: 30_000 }).catch((e) => {
    console.error("goto:", e.message);
  });
  await page.waitForTimeout(2_000);
  console.log("  ->", page.url(), "|", await page.title().catch(() => ""));
  await page.screenshot({ path: join(outDir, entry.file), fullPage: true });
}

await browser.close();
