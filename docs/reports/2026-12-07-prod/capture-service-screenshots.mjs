// Capture authenticated screenshots of the TEST platform services through an SSH tunnel.
//
// Usage:
//   bun capture-service-screenshots.mjs <gitea|coolify|kuma> <output.png>
//
// Required environment variables (see README.md):
//   GITEA_URL, GITEA_USER, GITEA_PASSWORD
//   COOLIFY_URL, COOLIFY_EMAIL, COOLIFY_PASSWORD
//   KUMA_URL, KUMA_USER, KUMA_PASSWORD
//
// Optional:
//   GITEA_REPO_URL   default: <GITEA_URL>/Richard-Fischer/fischer-portal
//   PLAYWRIGHT_CHANNEL default: chrome (use "chromium" for Playwright's bundled browser)
//
// The script never prints credentials. It writes only the screenshot and a few
// URL/title lines. Cookies and storage stay in the temporary browser context.

import { chromium } from "playwright";

const service = process.argv[2];
const out = process.argv[3];

if (!service || !out) {
  console.error("usage: bun capture-service-screenshots.mjs <gitea|coolify|kuma> <output.png>");
  process.exit(2);
}

function required(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`missing required environment variable: ${name}`);
    process.exit(2);
  }
  return value;
}

const giteaUrl = process.env.GITEA_URL ?? "http://127.0.0.1:13000";
const coolifyUrl = process.env.COOLIFY_URL ?? "http://127.0.0.1:18000";
const kumaUrl = process.env.KUMA_URL ?? "http://127.0.0.1:13001";

const services = {
  gitea: {
    login: `${giteaUrl}/user/login`,
    target: process.env.GITEA_REPO_URL ?? `${giteaUrl}/Richard-Fischer/fischer-portal`,
    user: required("GITEA_USER"),
    pass: required("GITEA_PASSWORD"),
    userSel: "#user_name",
    passSel: "#password",
    submitSel: "button[type=submit], input[type=submit]",
  },
  coolify: {
    login: `${coolifyUrl}/login`,
    target: `${coolifyUrl}/onboarding`,
    user: required("COOLIFY_EMAIL"),
    pass: required("COOLIFY_PASSWORD"),
    userSel: "input[name=email]",
    passSel: "input[name=password]",
    submitSel: "button[type=submit], input[type=submit]",
  },
  kuma: {
    login: `${kumaUrl}/`,
    target: `${kumaUrl}/dashboard`,
    user: required("KUMA_USER"),
    pass: required("KUMA_PASSWORD"),
    userSel: "input[type=text]",
    passSel: "input[type=password]",
    submitSel: "button[type=submit], input[type=submit]",
  },
};

const config = services[service];
if (!config) {
  console.error(`unknown service: ${service}`);
  process.exit(2);
}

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
  if (msg.type() === "error" && !msg.text().includes("127.0.0.1:6001")) {
    console.error("console:", msg.text().slice(0, 300));
  }
});
page.on("pageerror", (err) => console.error("pageerror:", String(err).slice(0, 300)));

await page.goto(config.login, { waitUntil: "domcontentloaded", timeout: 30_000 }).catch((e) => {
  console.error("login goto:", e.message);
});
await page.waitForTimeout(1_500);

if ((await page.locator(config.userSel).count()) > 0) {
  await page.locator(config.userSel).first().fill(config.user);
  await page.locator(config.passSel).first().fill(config.pass);
  await page.locator(config.submitSel).first().click().catch(async () => {
    await page.keyboard.press("Enter");
  });
  await page.waitForTimeout(4_000);
} else {
  console.log("no login form visible at", page.url());
}

await page.goto(config.target, { waitUntil: "domcontentloaded", timeout: 30_000 }).catch((e) => {
  console.error("target goto:", e.message);
});
await page.waitForTimeout(4_000);

// Coolify shows a one-time welcome wizard even when projects already exist.
if (service === "coolify" && page.url().includes("/onboarding")) {
  const skip = page.getByText("Skip setup", { exact: true });
  if ((await skip.count()) > 0) {
    await skip.first().click().catch((e) => console.error("skip setup:", e.message));
    await page.waitForTimeout(4_000);
  }
}

console.log("final url:", page.url());
console.log("title:", await page.title().catch(() => ""));
await page.screenshot({ path: out, fullPage: true });
await browser.close();
