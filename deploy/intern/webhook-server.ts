// Gitea webhook receiver on intern.
//   push          -> main=prod, develop=test (existing Coolify pipeline)
//   pull_request  -> base develop: opened/reopened/synchronized = preview deploy,
//                    closed = preview removal.
import { createHmac, timingSafeEqual } from "node:crypto";

const SECRET = process.env.WEBHOOK_SECRET ?? "";
const REPO = process.env.DEPLOY_REPO ?? "Richard-Fischer/fischer-portal";
const SCRIPT = process.env.DEPLOY_SCRIPT ?? "/usr/local/sbin/fischer-deploy";
const PREVIEW_SCRIPT = process.env.PREVIEW_SCRIPT ?? "/usr/local/sbin/fischer-preview";
const PORT = Number(process.env.WEBHOOK_PORT ?? 8099);
const TARGETS: Record<string, string> = { main: "prod", develop: "test" };

function verify(body: string, signature: string): boolean {
  if (!SECRET || !signature) return false;
  const expected = createHmac("sha256", SECRET).update(body).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

function spawn(args: string[], label: string) {
  console.log(`queue ${label}: ${args.join(" ")}`);
  const proc = Bun.spawn(args, { stdin: "ignore", stdout: "inherit", stderr: "inherit" });
  proc.unref?.();
}

const server = Bun.serve({
  hostname: "0.0.0.0",
  port: PORT,
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") return new Response("ok\n");
    if (request.method !== "POST" || url.pathname !== "/hooks/gitea") {
      return new Response("not found\n", { status: 404 });
    }
    const raw = await request.text();
    const signature = request.headers.get("x-gitea-signature") ?? "";
    const event = (request.headers.get("x-gitea-event") ?? "").toLowerCase();
    if (!verify(raw, signature)) {
      console.log("webhook invalid signature");
      return new Response("invalid signature\n", { status: 401 });
    }

    let payload: any;
    try {
      payload = JSON.parse(raw);
    } catch {
      return new Response("invalid json\n", { status: 400 });
    }
    if (payload.repository?.full_name !== REPO) {
      return new Response("ignored repo\n", { status: 202 });
    }

    if (event === "push") {
      const branch = (payload.ref ?? "").replace("refs/heads/", "");
      const target = TARGETS[branch];
      if (!target) return new Response("ignored branch\n", { status: 202 });
      const commit = payload.after ?? "";
      if (!commit) return new Response("missing commit\n", { status: 400 });
      spawn([SCRIPT, target, commit], `deploy ${branch}/${commit} -> ${target}`);
      return new Response("queued\n", { status: 202 });
    }

    if (event === "pull_request") {
      const action = String(payload.action ?? "");
      const pr = Number(payload.number ?? payload.pull_request?.number ?? 0);
      const base = payload.pull_request?.base?.ref ?? "";
      const head = payload.pull_request?.head?.sha ?? "";
      if (base !== "develop") return new Response("ignored base\n", { status: 202 });
      if (!pr) return new Response("missing pr\n", { status: 400 });

      if (["opened", "reopened", "synchronized", "synchronize"].includes(action)) {
        if (!head) return new Response("missing head\n", { status: 400 });
        spawn([PREVIEW_SCRIPT, String(pr), head, "deploy"], `preview ${pr}/${head}`);
        return new Response("queued\n", { status: 202 });
      }
      if (action === "closed") {
        spawn([PREVIEW_SCRIPT, String(pr), "-", "remove"], `preview remove ${pr}`);
        return new Response("queued\n", { status: 202 });
      }
      return new Response("ignored action\n", { status: 202 });
    }

    return new Response("ignored event\n", { status: 202 });
  },
});
console.log(`listening on ${server.hostname}:${server.port}`);
