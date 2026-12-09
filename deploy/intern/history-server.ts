// Internal deploy history page for the Fischer portal.
// Reads /var/lib/fischer-deploy/history.jsonl (written by /usr/local/sbin/fischer-deploy
// and /usr/local/sbin/fischer-preview). Preview entries link to their live preview.
import { readFileSync } from "node:fs";

const FILE = process.env.HISTORY_FILE ?? "/var/lib/fischer-deploy/history.jsonl";
const PORT = Number(process.env.HISTORY_PORT ?? 8095);
const PREVIEW_DOMAIN = process.env.PREVIEW_DOMAIN ?? "servicetest.richard-fischer.de";

export type Entry = {
  ts: string;
  target: string;
  commit: string;
  build: string;
  coolify: string;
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

/** Return the public preview URL for a `preview-<PR>` target, else null. */
export function previewUrl(target: string, domain = PREVIEW_DOMAIN): string | null {
  const match = String(target).match(/^preview-(\d+)$/);
  return match ? `https://pr-${match[1]}.${domain}/` : null;
}

export function page(rows: Entry[], domain = PREVIEW_DOMAIN): string {
  const tr = rows
    .map((e) => {
      const preview = previewUrl(e.target, domain);
      const target = preview
        ? `<a href="${esc(preview)}">${esc(e.target)}</a>`
        : esc(e.target);
      return `<tr>
      <td>${esc(e.ts)}</td>
      <td>${target}</td>
      <td><a href="http://gitea.intern.richard-fischer.de/Richard-Fischer/fischer-portal/commit/${esc(e.commit)}">${esc(String(e.commit).slice(0, 12))}</a></td>
      <td class="${e.build === "ok" ? "ok" : "bad"}">${esc(e.build)}</td>
      <td class="${e.coolify === "ok" ? "ok" : e.coolify === "skipped" ? "" : "bad"}">${esc(e.coolify)}</td>
    </tr>`;
    })
    .join("");

  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><title>Fischer Deploy History</title>
<style>
body{font-family:system-ui,sans-serif;margin:2rem;background:#111;color:#eee}
table{border-collapse:collapse;width:100%}th,td{padding:.4rem .6rem;border-bottom:1px solid #333;text-align:left}
th{color:#aaa}a{color:#7cc4ff}.ok{color:#5cd68a}.bad{color:#ff6b6b}
</style></head>
<body><h1>Fischer Deploy History</h1>
<p>Newest first · ${rows.length} entries</p>
<table><thead><tr><th>Time</th><th>Target</th><th>Commit</th><th>Build</th><th>Coolify</th></tr></thead>
<tbody>${tr || `<tr><td colspan="5">No deployments recorded yet.</td></tr>`}</tbody></table>
</body></html>`;
}

if (import.meta.main) {
  Bun.serve({
    hostname: "127.0.0.1",
    port: PORT,
    fetch(req) {
      const url = new URL(req.url);
      const rows = entries();
      if (url.pathname === "/history.json") return Response.json(rows);
      if (url.pathname !== "/") return new Response("not found\n", { status: 404 });
      return new Response(page(rows), {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    },
  });

  console.log(`deploy history on http://127.0.0.1:${PORT}`);
}
