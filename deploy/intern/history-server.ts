// Internal deploy history page for the Fischer portal.
// Reads /var/lib/fischer-deploy/history.jsonl (written by /usr/local/sbin/fischer-deploy
// and /usr/local/sbin/fischer-preview). Preview rows link to their live preview, show
// whether it is still reachable, and show the Gitea PR state (open/merged/closed).
// Deployment details live in a collapsible <details> block.
import { readFileSync } from "node:fs";

const FILE = process.env.HISTORY_FILE ?? "/var/lib/fischer-deploy/history.jsonl";
const PORT = Number(process.env.HISTORY_PORT ?? 8095);
const PREVIEW_DOMAIN = process.env.PREVIEW_DOMAIN ?? "servicetest.richard-fischer.de";
const GITEA_API = (process.env.GITEA_API ?? "http://127.0.0.1:3000/api/v1").replace(/\/+$/, "");
const DEPLOY_ENV = process.env.DEPLOY_ENV_FILE ?? "/etc/fischer-deploy.env";
const GITEA_WEB = "http://gitea.intern.richard-fischer.de";
const GITEA_WEB_REPO = "Richard-Fischer/fischer-portal";
const STATUS_TTL_MS = 30_000;

export type Entry = {
  ts: string;
  target: string;
  commit: string;
  build: string;
  coolify: string;
};

export type PreviewState = "live" | "removed" | "unreachable" | "unknown";
export type PullState = "open" | "closed" | "merged" | "unknown";

export type PreviewStatus = { pr: number; url: string; state: PreviewState };
export type PullStatus = {
  number: number;
  state: PullState;
  title?: string;
  url?: string;
};

export type PageMeta = {
  previews: Map<number, PreviewStatus>;
  pulls: Map<number, PullStatus>;
};

export function entries(file = FILE): Entry[] {
  try {
    return readFileSync(file, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line) as Entry;
        } catch {
          return null;
        }
      })
      .filter((e): e is Entry => !!e)
      .reverse();
  } catch {
    return [];
  }
}

const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string),
  );

function emptyMeta(): PageMeta {
  return { previews: new Map(), pulls: new Map() };
}

// The systemd unit can provide GITEA_TOKEN/GITEA_REPO via EnvironmentFile; this
// fallback keeps the page working when the unit is not updated yet.
function loadDeployEnv(path = DEPLOY_ENV): void {
  if (process.env.GITEA_TOKEN && process.env.GITEA_REPO) return;
  try {
    for (const line of readFileSync(path, "utf8").split("\n")) {
      const match = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
      const key = match?.[1];
      const value = match?.[2];
      if (key && value !== undefined && process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
  } catch {
    // optional
  }
}

/** Return the PR number for a `preview-<PR>` target, else null. */
export function previewPr(target: string): number | null {
  const match = String(target).match(/^preview-(\d+)$/);
  return match ? Number(match[1]) : null;
}

/** Return the public preview URL for a `preview-<PR>` target, else null. */
export function previewUrl(target: string, domain = PREVIEW_DOMAIN): string | null {
  const pr = previewPr(target);
  return pr === null ? null : `https://pr-${pr}.${domain}/`;
}

function badge(label: string, cls: string, href?: string): string {
  const content = `<span class="badge ${esc(cls)}">${esc(label)}</span>`;
  return href ? `<a href="${esc(href)}">${content}</a>` : content;
}

function commitCell(commit: string): string {
  if (!commit || commit === "-") return "–";
  return `<a href="${GITEA_WEB}/${GITEA_WEB_REPO}/commit/${esc(commit)}">${esc(commit.slice(0, 12))}</a>`;
}

function overall(e: Entry): { label: string; cls: string } {
  if (e.build === "remove") return { label: "removed", cls: "removed" };
  if (e.build === "fail" || e.coolify === "fail") return { label: "failed", cls: "bad" };
  return { label: "ok", cls: "ok" };
}

export function page(rows: Entry[], meta: PageMeta = emptyMeta(), domain = PREVIEW_DOMAIN): string {
  const tr = rows
    .map((e) => {
      const pr = previewPr(e.target);
      const preview = pr === null ? undefined : meta.previews.get(pr);
      const pull = pr === null ? undefined : meta.pulls.get(pr);
      const url = previewUrl(e.target, domain);

      const target = url ? `<a href="${esc(url)}">${esc(e.target)}</a>` : esc(e.target);
      const previewCell =
        pr === null ? "–" : badge(preview?.state ?? "unknown", preview?.state ?? "unknown", url ?? undefined);
      const pullHref = pull?.url ?? (pr === null ? undefined : `${GITEA_WEB}/${GITEA_WEB_REPO}/pulls/${pr}`);
      const pullCell =
        pr === null
          ? "–"
          : pull
            ? badge(`#${pull.number} ${pull.state}`, pull.state, pullHref)
            : badge(`#${pr} unknown`, "unknown", pullHref);

      const detailItems = [
        `Build: <span class="${e.build === "ok" ? "ok" : "bad"}">${esc(e.build)}</span>`,
        `Coolify: <span class="${e.coolify === "ok" ? "ok" : e.coolify === "skipped" ? "" : "bad"}">${esc(e.coolify)}</span>`,
        preview
          ? `Preview: <span class="${preview.state}">${esc(preview.state)}</span>${
              url ? ` – <a href="${esc(url)}">${esc(preview.url)}</a>` : ""
            }`
          : null,
        pull
          ? `PR: <a href="${esc(pullHref ?? "#")}">#${pull.number} ${esc(pull.state)}</a>${
              pull.title ? ` – ${esc(pull.title)}` : ""
            }`
          : null,
        `Commit: ${commitCell(e.commit)}`,
      ]
        .filter((v): v is string => v !== null)
        .map((v) => `<div>${v}</div>`)
        .join("");

      const status = overall(e);
      return `<tr>
      <td>${esc(e.ts)}</td>
      <td>${target}</td>
      <td>${commitCell(e.commit)}</td>
      <td>${previewCell}</td>
      <td>${pullCell}</td>
      <td><details><summary class="${status.cls}">${esc(status.label)}</summary><div class="details">${detailItems}</div></details></td>
    </tr>`;
    })
    .join("");

  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><title>Fischer Deploy History</title>
<style>
body{font-family:system-ui,sans-serif;margin:2rem;background:#111;color:#eee}
table{border-collapse:collapse;width:100%}th,td{padding:.45rem .6rem;border-bottom:1px solid #333;text-align:left;vertical-align:top}
th{color:#aaa}a{color:#7cc4ff}.ok{color:#5cd68a}.bad{color:#ff6b6b}.muted{color:#888}
.badge{display:inline-block;padding:.1rem .45rem;border-radius:999px;font-size:.8rem;border:1px solid #444;text-decoration:none}
.live{color:#5cd68a;border-color:#2f6b46;background:#12261b}
.removed{color:#aaa;border-color:#444;background:#1a1a1a}
.unreachable,.unknown{color:#f0b45a;border-color:#6b532f;background:#261f12}
.merged{color:#c9a3ff;border-color:#5a3f7a;background:#1e1628}
.open{color:#7cc4ff;border-color:#2f4f6b;background:#121e26}
.closed{color:#ff9a9a;border-color:#6b3030;background:#261212}
details summary{cursor:pointer;color:#7cc4ff}
details .details{margin-top:.4rem;color:#ccc;font-size:.9rem;line-height:1.5}
</style></head>
<body><h1>Fischer Deploy History</h1>
<p>Newest first · ${rows.length} entries</p>
<table><thead><tr><th>Time</th><th>Target</th><th>Commit</th><th>Preview</th><th>PR</th><th>Status</th></tr></thead>
<tbody>${tr || `<tr><td colspan="6">No deployments recorded yet.</td></tr>`}</tbody></table>
</body></html>`;
}

const previewCache = new Map<number, { state: PreviewState; expires: number }>();
const pullCache = new Map<number, { status: PullStatus; expires: number }>();

async function previewState(pr: number, lastBuild: string, domain: string): Promise<PreviewState> {
  if (lastBuild === "remove") return "removed";
  const cached = previewCache.get(pr);
  if (cached && cached.expires > Date.now()) return cached.state;

  let state: PreviewState = "unreachable";
  try {
    const res = await fetch(`https://pr-${pr}.${domain}/`, {
      redirect: "manual",
      signal: AbortSignal.timeout(2500),
    });
    state = res.status !== 404 && res.status < 500 ? "live" : "unreachable";
  } catch {
    state = "unreachable";
  }
  previewCache.set(pr, { state, expires: Date.now() + STATUS_TTL_MS });
  return state;
}

async function pullState(pr: number): Promise<PullStatus> {
  const cached = pullCache.get(pr);
  if (cached && cached.expires > Date.now()) return cached.status;

  let status: PullStatus = { number: pr, state: "unknown" };
  const repo = process.env.GITEA_REPO;
  const token = process.env.GITEA_TOKEN;
  if (repo && token) {
    try {
      const res = await fetch(`${GITEA_API}/repos/${repo}/pulls/${pr}`, {
        headers: { Authorization: `token ${token}` },
        signal: AbortSignal.timeout(2500),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          state?: string;
          merged?: boolean;
          title?: string;
          html_url?: string;
        };
        const state: PullState = data.merged ? "merged" : data.state === "open" ? "open" : "closed";
        status = {
          number: pr,
          state,
          ...(data.title ? { title: data.title } : {}),
          ...(data.html_url ? { url: data.html_url } : {}),
        };
      }
    } catch {
      // keep unknown
    }
  }
  pullCache.set(pr, { status, expires: Date.now() + STATUS_TTL_MS });
  return status;
}

export async function loadMeta(rows: Entry[], domain = PREVIEW_DOMAIN): Promise<PageMeta> {
  loadDeployEnv();
  const meta = emptyMeta();

  // Rows are newest first, so the first occurrence per PR is the last action.
  const lastByPr = new Map<number, Entry>();
  for (const e of rows) {
    const pr = previewPr(e.target);
    if (pr !== null && !lastByPr.has(pr)) lastByPr.set(pr, e);
  }

  await Promise.all(
    [...lastByPr.entries()].map(async ([pr, last]) => {
      const state = await previewState(pr, last.build, domain);
      meta.previews.set(pr, { pr, url: `https://pr-${pr}.${domain}/`, state });
      meta.pulls.set(pr, await pullState(pr));
    }),
  );

  return meta;
}

if (import.meta.main) {
  loadDeployEnv();
  Bun.serve({
    hostname: "127.0.0.1",
    port: PORT,
    async fetch(req) {
      const url = new URL(req.url);
      const rows = entries();
      if (url.pathname === "/history.json") return Response.json(rows);
      if (url.pathname !== "/") return new Response("not found\n", { status: 404 });
      const meta = await loadMeta(rows);
      return new Response(page(rows, meta), {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    },
  });

  console.log(`deploy history on http://127.0.0.1:${PORT}`);
}
