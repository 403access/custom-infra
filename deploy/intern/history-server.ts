// Internal deploy history page for the Fischer portal.
// Reads /var/lib/fischer-deploy/history.jsonl (written by /usr/local/sbin/fischer-deploy
// and /usr/local/sbin/fischer-preview). Preview rows link to their live preview, show
// whether it is still reachable, and show the Gitea PR state (open/merged/closed).
// Deployment details live in a collapsible <details> block; search, filters and
// pagination run client-side.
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
  if (!commit || commit === "-") return '<span class="muted">–</span>';
  return `<a href="${GITEA_WEB}/${GITEA_WEB_REPO}/commit/${esc(commit)}" title="${esc(commit)}">${esc(commit.slice(0, 12))}</a>`;
}

function overall(e: Entry): { label: string; cls: string } {
  if (e.build === "remove") return { label: "removed", cls: "removed" };
  if (e.build === "fail" || e.coolify === "fail") return { label: "failed", cls: "bad" };
  return { label: "ok", cls: "ok" };
}

function shortTs(ts: string): string {
  const match = String(ts).match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
  return match && match[1] && match[2] ? `${match[1]} ${match[2]}` : String(ts);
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
        pr === null
          ? '<span class="muted">–</span>'
          : badge(preview?.state ?? "unknown", preview?.state ?? "unknown", url ?? undefined);

      const pullHref = pull?.url ?? (pr === null ? undefined : `${GITEA_WEB}/${GITEA_WEB_REPO}/pulls/${pr}`);
      const pullCell =
        pr === null
          ? '<span class="muted">–</span>'
          : pull
            ? badge(`#${pull.number} ${pull.state}`, pull.state, pullHref)
            : badge(`#${pr} unknown`, "unknown", pullHref);

      const status = overall(e);
      const kind = pr !== null ? "preview" : e.target === "prod" ? "prod" : e.target === "test" ? "test" : "other";
      const search = [
        e.ts,
        e.target,
        e.commit,
        preview?.state,
        pull?.state,
        pull?.title,
        status.label,
        e.build,
        e.coolify,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      const detailItems = [
        `<div><span class="muted">Build</span> <span class="${e.build === "ok" ? "ok" : "bad"}">${esc(e.build)}</span></div>`,
        `<div><span class="muted">Coolify</span> <span class="${
          e.coolify === "ok" ? "ok" : e.coolify === "skipped" ? "muted" : "bad"
        }">${esc(e.coolify)}</span></div>`,
        preview
          ? `<div><span class="muted">Preview</span> <span class="badge ${esc(preview.state)}">${esc(preview.state)}</span>${
              url ? ` <a href="${esc(url)}">${esc(preview.url)}</a>` : ""
            }</div>`
          : null,
        pull
          ? `<div><span class="muted">PR</span> <a href="${esc(pullHref ?? "#")}">#${pull.number} ${esc(
              pull.state,
            )}</a>${pull.title ? ` – ${esc(pull.title)}` : ""}</div>`
          : null,
        `<div><span class="muted">Commit</span> ${commitCell(e.commit)}</div>`,
      ]
        .filter((v): v is string => v !== null)
        .join("");

      return `<tr data-kind="${esc(kind)}" data-preview="${
        pr === null ? "none" : esc(preview?.state ?? "unknown")
      }" data-pr="${pr === null ? "none" : esc(pull?.state ?? "unknown")}" data-status="${esc(
        status.label,
      )}" data-search="${esc(search)}">
      <td><time datetime="${esc(e.ts)}" title="${esc(e.ts)}">${esc(shortTs(e.ts))}</time></td>
      <td>${target}</td>
      <td>${commitCell(e.commit)}</td>
      <td>${previewCell}</td>
      <td>${pullCell}</td>
      <td><details><summary class="${status.cls}">${esc(status.label)}</summary><div class="details">${detailItems}</div></details></td>
    </tr>`;
    })
    .join("");

  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Fischer Deploy History</title>
<style>
:root{
  --bg:#0b0e14;--panel:#111722;--panel-2:#0f141d;--border:#243044;--text:#e6edf7;
  --muted:#93a1b5;--accent:#7cc4ff;--ok:#5cd68a;--bad:#ff6b6b;--warn:#f0b45a;--merged:#c9a3ff;
}
*{box-sizing:border-box}
html,body{min-height:100%}
body{margin:0;background:radial-gradient(1200px 800px at 20% -10%,#162235 0%,var(--bg) 55%);
  color:var(--text);font:15px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.wrap{max-width:1200px;margin:0 auto;padding:2rem 1.25rem 3rem}
.page-header{display:flex;align-items:flex-end;justify-content:space-between;gap:1rem;flex-wrap:wrap;margin-bottom:1.25rem}
h1{font-size:1.6rem;margin:0;letter-spacing:-.02em}
.sub{color:var(--muted);margin:.25rem 0 0;font-size:.9rem}
.header-actions{display:flex;gap:.5rem;align-items:center}
.btn{appearance:none;border:1px solid var(--border);background:var(--panel);color:var(--text);
  border-radius:.6rem;padding:.45rem .8rem;font:inherit;font-size:.9rem;cursor:pointer;
  transition:background .15s,border-color .15s,transform .05s}
.btn:hover{background:#182235;border-color:#31435c}
.btn:active{transform:translateY(1px)}
.btn:disabled{opacity:.4;cursor:not-allowed}
.btn.ghost{background:transparent}
.filters{display:grid;grid-template-columns:minmax(16rem,2fr) repeat(4,minmax(8rem,1fr)) minmax(7rem,.8fr) auto;
  gap:.6rem;align-items:end;background:var(--panel);border:1px solid var(--border);
  border-radius:.9rem;padding:.8rem;margin-bottom:1rem}
.filters label{display:flex;flex-direction:column;gap:.3rem;font-size:.72rem;color:var(--muted);
  text-transform:uppercase;letter-spacing:.06em}
.filters input,.filters select{width:100%;background:var(--panel-2);color:var(--text);
  border:1px solid var(--border);border-radius:.55rem;padding:.5rem .6rem;font:inherit;font-size:.9rem;outline:none}
.filters input:focus,.filters select:focus{border-color:var(--accent);box-shadow:0 0 0 3px rgba(124,196,255,.15)}
.table-wrap{background:var(--panel);border:1px solid var(--border);border-radius:.9rem;overflow:auto;max-height:70vh}
table{border-collapse:separate;border-spacing:0;width:100%;table-layout:fixed;min-width:900px}
thead th{position:sticky;top:0;z-index:1;background:#0e1420;color:var(--muted);font-size:.72rem;
  text-transform:uppercase;letter-spacing:.08em;font-weight:600;text-align:left;padding:.75rem .8rem;
  border-bottom:1px solid var(--border)}
tbody td{padding:.7rem .8rem;border-bottom:1px solid #1b2536;vertical-align:top;overflow-wrap:anywhere}
tbody tr:last-child td{border-bottom:0}
tbody tr.alt td{background:#101722}
tbody tr:hover td{background:#16202f}
time,.mono{font-variant-numeric:tabular-nums}
a{color:var(--accent);text-decoration:none}
a:hover{text-decoration:underline}
.muted{color:var(--muted)}
.badge{display:inline-flex;align-items:center;gap:.3rem;padding:.18rem .55rem;border-radius:999px;
  font-size:.76rem;font-weight:600;border:1px solid #2a3a50;background:#131c29;white-space:nowrap}
.badge.live{color:var(--ok);border-color:#245c3e;background:#10251a}
.badge.removed{color:#b8c2d1;border-color:#334055;background:#151c27}
.badge.unreachable,.badge.unknown{color:var(--warn);border-color:#5f4a26;background:#211b10}
.badge.merged{color:var(--merged);border-color:#4e3a6b;background:#1b1426}
.badge.open{color:var(--accent);border-color:#2b4f73;background:#101e2c}
.badge.closed{color:#ff9a9a;border-color:#5b2c2c;background:#211313}
details summary{cursor:pointer;list-style:none;display:inline-flex;align-items:center;gap:.4rem;
  font-weight:600;color:var(--accent)}
details summary::-webkit-details-marker{display:none}
details summary::before{content:"▸";display:inline-block;transition:transform .15s;color:var(--muted);font-size:.8rem}
details[open] summary::before{transform:rotate(90deg)}
details .details{margin-top:.5rem;padding:.6rem .7rem;border:1px solid var(--border);border-radius:.6rem;
  background:var(--panel-2);color:#c6d2e2;font-size:.86rem;max-width:100%;overflow-wrap:anywhere}
details .details>div+div{margin-top:.25rem}
.ok{color:var(--ok)}.bad{color:var(--bad)}.removed{color:#b8c2d1}
.pager{display:flex;align-items:center;justify-content:flex-end;gap:.75rem;margin-top:1rem;
  color:var(--muted);font-size:.9rem}
.empty{display:none;padding:1.25rem;text-align:center;color:var(--muted)}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media (max-width:900px){.filters{grid-template-columns:1fr 1fr}.filters label.search{grid-column:1/-1}}
@media (max-width:560px){.filters{grid-template-columns:1fr}.wrap{padding:1.25rem .75rem 2rem}.page-header{align-items:flex-start}}
</style></head>
<body>
<main class="wrap">
  <header class="page-header">
    <div>
      <h1>Fischer Deploy History</h1>
      <p class="sub">Newest first · <span id="visible-count">${rows.length}</span> of <span id="total-count">${rows.length}</span> entries</p>
    </div>
    <div class="header-actions">
      <button class="btn ghost" id="refresh" type="button" title="Reload the page">Refresh</button>
    </div>
  </header>

  <section class="filters" aria-label="Filter deployments">
    <label class="search"><span class="sr-only">Search</span>
      <input id="q" type="search" placeholder="Search target, commit, PR, status…" autocomplete="off"></label>
    <label>Target
      <select id="f-kind">
        <option value="all">All</option><option value="preview">Preview</option>
        <option value="test">TEST</option><option value="prod">PROD</option><option value="other">Other</option>
      </select></label>
    <label>Preview
      <select id="f-preview">
        <option value="all">All</option><option value="live">live</option><option value="removed">removed</option>
        <option value="unreachable">unreachable</option><option value="unknown">unknown</option><option value="none">none</option>
      </select></label>
    <label>PR
      <select id="f-pr">
        <option value="all">All</option><option value="open">open</option><option value="merged">merged</option>
        <option value="closed">closed</option><option value="unknown">unknown</option><option value="none">none</option>
      </select></label>
    <label>Status
      <select id="f-status">
        <option value="all">All</option><option value="ok">ok</option><option value="failed">failed</option>
        <option value="removed">removed</option>
      </select></label>
    <label>Page size
      <select id="page-size">
        <option value="10">10</option><option value="25" selected>25</option><option value="50">50</option>
        <option value="100">100</option><option value="500">500</option>
      </select></label>
    <button class="btn ghost" id="reset" type="button">Reset</button>
  </section>

  <div class="table-wrap">
    <table id="history">
      <colgroup>
        <col style="width:11rem"><col style="width:8.5rem"><col style="width:9rem">
        <col style="width:8rem"><col style="width:9rem"><col>
      </colgroup>
      <thead><tr><th>Time</th><th>Target</th><th>Commit</th><th>Preview</th><th>PR</th><th>Status</th></tr></thead>
      <tbody>${tr}</tbody>
    </table>
  </div>
  <p class="empty" id="empty">No deployments recorded yet.</p>

  <nav class="pager" aria-label="Pagination">
    <button class="btn" id="prev" type="button">Prev</button>
    <span id="page-info">Page 1 / 1</span>
    <button class="btn" id="next" type="button">Next</button>
  </nav>
</main>
<script>
(function () {
  var tbody = document.querySelector('#history tbody');
  var rows = Array.prototype.slice.call(tbody.querySelectorAll('tr'));
  var q = document.getElementById('q');
  var fKind = document.getElementById('f-kind');
  var fPreview = document.getElementById('f-preview');
  var fPr = document.getElementById('f-pr');
  var fStatus = document.getElementById('f-status');
  var pageSize = document.getElementById('page-size');
  var prev = document.getElementById('prev');
  var next = document.getElementById('next');
  var pageInfo = document.getElementById('page-info');
  var visible = document.getElementById('visible-count');
  var total = document.getElementById('total-count');
  var empty = document.getElementById('empty');
  var reset = document.getElementById('reset');
  var refresh = document.getElementById('refresh');

  var SIZES = [10, 25, 50, 100, 500];
  var ALLOWED = {
    kind: ['all', 'preview', 'test', 'prod', 'other'],
    preview: ['all', 'live', 'removed', 'unreachable', 'unknown', 'none'],
    pr: ['all', 'open', 'merged', 'closed', 'unknown', 'none'],
    status: ['all', 'ok', 'failed', 'removed']
  };
  var state = { page: 1, q: '', kind: 'all', preview: 'all', pr: 'all', status: 'all', size: 25 };

  function pick(value, allowed, fallback) {
    return allowed.indexOf(value) === -1 ? fallback : value;
  }

  function readUrl() {
    var p = new URLSearchParams(location.search);
    state.q = p.get('q') || '';
    state.kind = pick(p.get('kind') || 'all', ALLOWED.kind, 'all');
    state.preview = pick(p.get('preview') || 'all', ALLOWED.preview, 'all');
    state.pr = pick(p.get('pr') || 'all', ALLOWED.pr, 'all');
    state.status = pick(p.get('status') || 'all', ALLOWED.status, 'all');
    var size = parseInt(p.get('size') || '25', 10);
    state.size = SIZES.indexOf(size) === -1 ? 25 : size;
    var page = parseInt(p.get('page') || '1', 10);
    state.page = isNaN(page) || page < 1 ? 1 : page;
  }

  function writeUrl() {
    var p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.kind !== 'all') p.set('kind', state.kind);
    if (state.preview !== 'all') p.set('preview', state.preview);
    if (state.pr !== 'all') p.set('pr', state.pr);
    if (state.status !== 'all') p.set('status', state.status);
    if (state.size !== 25) p.set('size', String(state.size));
    if (state.page > 1) p.set('page', String(state.page));
    var qs = p.toString();
    window.history.replaceState(null, '', qs ? '?' + qs : location.pathname);
  }

  function matches(row) {
    var d = row.dataset;
    if (state.q && (d.search || '').indexOf(state.q.toLowerCase()) === -1) return false;
    if (state.kind !== 'all' && d.kind !== state.kind) return false;
    if (state.preview !== 'all' && d.preview !== state.preview) return false;
    if (state.pr !== 'all' && d.pr !== state.pr) return false;
    if (state.status !== 'all' && d.status !== state.status) return false;
    return true;
  }

  function render() {
    var filtered = rows.filter(matches);
    var pages = Math.max(1, Math.ceil(filtered.length / state.size));
    if (state.page > pages) state.page = pages;
    if (state.page < 1) state.page = 1;
    var start = (state.page - 1) * state.size;
    var pageRows = filtered.slice(start, start + state.size);

    rows.forEach(function (row) { row.style.display = 'none'; row.classList.remove('alt'); });
    pageRows.forEach(function (row, i) {
      row.style.display = '';
      if (i % 2 === 1) row.classList.add('alt');
    });

    visible.textContent = String(filtered.length);
    total.textContent = String(rows.length);
    pageInfo.textContent = 'Page ' + state.page + ' / ' + pages;
    prev.disabled = state.page <= 1;
    next.disabled = state.page >= pages;
    empty.textContent = rows.length ? 'No entries match the current filters.' : 'No deployments recorded yet.';
    empty.style.display = filtered.length ? 'none' : 'block';
    writeUrl();
  }

  function syncInputs() {
    q.value = state.q;
    fKind.value = state.kind;
    fPreview.value = state.preview;
    fPr.value = state.pr;
    fStatus.value = state.status;
    pageSize.value = String(state.size);
  }

  function onFilterChange() {
    state.q = q.value.trim();
    state.kind = fKind.value;
    state.preview = fPreview.value;
    state.pr = fPr.value;
    state.status = fStatus.value;
    state.page = 1;
    render();
  }

  q.addEventListener('input', onFilterChange);
  [fKind, fPreview, fPr, fStatus].forEach(function (el) { el.addEventListener('change', onFilterChange); });
  pageSize.addEventListener('change', function () {
    var size = parseInt(pageSize.value, 10);
    state.size = SIZES.indexOf(size) === -1 ? 25 : size;
    state.page = 1;
    render();
  });
  prev.addEventListener('click', function () { if (state.page > 1) { state.page -= 1; render(); } });
  next.addEventListener('click', function () { state.page += 1; render(); });
  reset.addEventListener('click', function () {
    state.q = ''; state.kind = 'all'; state.preview = 'all'; state.pr = 'all'; state.status = 'all';
    state.page = 1;
    syncInputs();
    render();
  });
  refresh.addEventListener('click', function () { location.reload(); });
  document.addEventListener('keydown', function (event) {
    if (event.key === '/' && document.activeElement !== q) {
      event.preventDefault();
      q.focus();
    }
    if (event.key === 'Escape' && document.activeElement === q) {
      q.value = '';
      onFilterChange();
    }
  });

  readUrl();
  syncInputs();
  render();
})();
</script>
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
