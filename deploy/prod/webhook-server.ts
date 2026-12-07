// Gitea webhook receiver for production deploys.
// Runs on TEST, verifies the Gitea HMAC signature, filters main pushes for the portal repo,
// and starts /usr/local/sbin/fischer-prod-deploy with the commit SHA.
//
// Environment: /etc/fischer-prod-deploy.env
import { createHmac, timingSafeEqual } from "node:crypto";

const SECRET = process.env.WEBHOOK_SECRET ?? "";
const REPO = process.env.DEPLOY_REPO ?? "Richard-Fischer/fischer-portal";
const BRANCH = process.env.DEPLOY_BRANCH ?? "main";
const SCRIPT = process.env.DEPLOY_SCRIPT ?? "/usr/local/sbin/fischer-prod-deploy";
const PORT = Number(process.env.WEBHOOK_PORT ?? 8099);

function verify(body: string, signature: string): boolean {
  if (!SECRET || !signature) return false;
  const expected = createHmac("sha256", SECRET).update(body).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

const server = Bun.serve({
  hostname: "0.0.0.0",
  port: PORT,
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") {
      return new Response("ok\n");
    }
    if (request.method !== "POST" || url.pathname !== "/hooks/gitea") {
      return new Response("not found\n", { status: 404 });
    }
    const raw = await request.text();
    const signature = request.headers.get("x-gitea-signature") ?? "";
    const event = (request.headers.get("x-gitea-event") ?? "").toLowerCase();
    console.log(`webhook ${request.method} ${url.pathname} event=${event} signature=${signature ? "present" : "missing"}`);
    if (!verify(raw, signature)) {
      console.log("webhook invalid signature");
      return new Response("invalid signature\n", { status: 401 });
    }
    if (event !== "push") {
      return new Response("ignored event\n", { status: 202 });
    }
    let payload: { ref?: string; after?: string; repository?: { full_name?: string } };
    try {
      payload = JSON.parse(raw);
    } catch {
      return new Response("invalid json\n", { status: 400 });
    }
    if (payload.ref !== `refs/heads/${BRANCH}` || payload.repository?.full_name !== REPO) {
      console.log(`webhook ignored ref=${payload.ref ?? "?"} repo=${payload.repository?.full_name ?? "?"}`);
      return new Response("ignored branch/repo\n", { status: 202 });
    }
    const commit = payload.after ?? "";
    if (!commit) return new Response("missing commit\n", { status: 400 });
    console.log(`queue deploy ${REPO}@${commit}`);
    const proc = Bun.spawn([SCRIPT, commit], {
      stdin: "ignore",
      stdout: "inherit",
      stderr: "inherit",
    });
    proc.unref?.();
    return new Response("queued\n", { status: 202 });
  },
});

console.log(`listening on ${server.hostname}:${server.port}`);
