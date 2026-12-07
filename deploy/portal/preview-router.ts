// Preview TLS router for Fischer Portal PR deployments.
//
// Scans running Coolify preview containers, issues one HTTP-01 certificate per
// preview hostname, writes the nginx map and per-preview TLS server blocks, and
// removes certificates/routes after a grace period.
//
// Run by portal-preview-router.service on TEST. The same module is unit-tested
// with a fake command runner and temporary directories.

import { execFileSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

export interface CommandResult {
  status: number;
  stdout: string;
  stderr: string;
}

export type Runner = (command: string, args: string[]) => CommandResult;

export interface PreviewEntry {
  port: number;
  certName: string;
  lastSeen: number;
  certIssued: boolean;
}

export interface RouterState {
  previews: Record<string, PreviewEntry>;
}

export interface DataDirSpec {
  directory: string;
  prefix: string;
}

export interface RouterOptions {
  appUuid: string;
  domain: string;
  mainHost: string;
  mapPath: string;
  mainMapPath: string;
  nginxAvailableDir: string;
  nginxEnabledDir: string;
  certBaseDir: string;
  certbot: string;
  acmeWebroot: string;
  statePath: string;
  dataDirs: DataDirSpec[];
  now: number;
  certCleanupMinutes: number;
  dataCleanupMinutes: number;
  runner: Runner;
  nginxReloadCommand: string[];
  extraCertbotArgs?: string[];
  dryRun?: boolean;
}

export interface ReconcileResult {
  changed: boolean;
  issued: string[];
  deleted: string[];
  errors: string[];
  active: Record<string, number>;
}

export const defaultRunner: Runner = (command, args) => {
  try {
    const result = execFileSync(command, args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { status: 0, stdout: result ?? "", stderr: "" };
  } catch (error) {
    const err = error as { status?: number; stdout?: string; stderr?: string };
    return {
      status: err.status ?? 1,
      stdout: err.stdout ?? "",
      stderr: err.stderr ?? String(error),
    };
  }
};

export function readState(path: string): RouterState {
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as RouterState;
    if (!parsed || typeof parsed !== "object" || !parsed.previews) {
      return { previews: {} };
    }
    return parsed;
  } catch {
    return { previews: {} };
  }
}

export function writeState(path: string, state: RouterState): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
}

export function parsePort(output: string): number | null {
  const first = output.split("\n").map((line) => line.trim()).find(Boolean);
  if (!first) return null;
  const match = first.match(/:(\d+)$/);
  if (!match) return null;
  const port = Number(match[1]);
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : null;
}

export function previewHost(pr: number, domain: string): string {
  return `pr-${pr}.${domain}`;
}

export function certNameFor(pr: number, domain: string): string {
  return previewHost(pr, domain);
}

export interface Discovery {
  mainPort: number | null;
  previews: Map<number, { port: number; certName: string }>;
}

export function discoverContainers(
  appUuid: string,
  domain: string,
  runner: Runner,
): Discovery {
  const discovery: Discovery = { mainPort: null, previews: new Map() };
  const list = runner("docker", [
    "ps",
    "--filter",
    `label=coolify.applicationUuid=${appUuid}`,
    "--format",
    "{{.ID}}",
  ]);
  if (list.status !== 0) return discovery;

  for (const id of list.stdout.split("\n").map((line) => line.trim()).filter(Boolean)) {
    const prRaw = runner("docker", [
      "inspect",
      "-f",
      '{{ index .Config.Labels "coolify.pullRequestId" }}',
      id,
    ]);
    const service = runner("docker", [
      "inspect",
      "-f",
      '{{ index .Config.Labels "com.docker.compose.service" }}',
      id,
    ]);
    const pr = Number(prRaw.stdout.trim());
    const svc = service.stdout.trim();
    const portRaw = runner("docker", ["port", id, "80/tcp"]);
    const port = parsePort(portRaw.stdout);
    if (port === null) continue;

    if (svc === "app" && !(pr > 0)) {
      discovery.mainPort = port;
      continue;
    }
    if (!Number.isInteger(pr) || pr <= 0 || !svc.startsWith("app-pr-")) continue;
    if (discovery.previews.has(pr)) continue;
    discovery.previews.set(pr, { port, certName: certNameFor(pr, domain) });
  }
  return discovery;
}

export function ensureCertificate(
  certName: string,
  options: Pick<
    RouterOptions,
    "certBaseDir" | "certbot" | "acmeWebroot" | "runner" | "extraCertbotArgs" | "dryRun"
  >,
  errors: string[],
): boolean {
  const certDir = join(options.certBaseDir, certName);
  const fullchain = join(certDir, "fullchain.pem");
  const privkey = join(certDir, "privkey.pem");
  if (existsSync(fullchain) && existsSync(privkey)) return true;
  if (options.dryRun) return false;

  const args = [
    "certonly",
    "--webroot",
    "-w",
    options.acmeWebroot,
    "--cert-name",
    certName,
    "-d",
    certName,
    "--non-interactive",
    "--agree-tos",
    "--keep-until-expiring",
    ...(options.extraCertbotArgs ?? []),
  ];
  const result = options.runner(options.certbot, args);
  if (result.status !== 0) {
    errors.push(`certbot failed for ${certName}: ${result.stderr.trim() || result.stdout.trim()}`);
    return false;
  }
  return existsSync(fullchain) && existsSync(privkey);
}

export function renderMap(
  active: Map<number, { port: number }>,
  domain: string,
): string {
  return [...active.entries()]
    .sort(([a], [b]) => a - b)
    .map(([pr, entry]) => `${previewHost(pr, domain)} ${entry.port};`)
    .join("\n")
    .concat(active.size > 0 ? "\n" : "");
}

export function renderMainMap(mainPort: number | null, mainHost: string): string {
  return mainPort === null ? "" : `${mainHost} ${mainPort};\n`;
}

export function writeIfChanged(path: string, content: string, mode = 0o644): boolean {
  let current = "";
  try {
    current = readFileSync(path, "utf8");
  } catch {
    // missing
  }
  if (current === content) return false;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content, { mode });
  return true;
}

export function sslConfig(host: string, certName: string, certBaseDir = "/etc/letsencrypt/live"): string {
  return `# Generated by portal-preview-router for ${host}.
server {
    listen 443 ssl;
    listen [::]:443 ssl;
    http2 on;
    server_name ${host};

    ssl_certificate     ${certBaseDir}/${certName}/fullchain.pem;
    ssl_certificate_key ${certBaseDir}/${certName}/privkey.pem;
    include snippets/tls.conf;
    include snippets/sicherheit.conf;
    add_header X-Robots-Tag "noindex, nofollow" always;

    client_max_body_size 25m;

    location / {
        if ($portal_preview_port = "") {
            return 503;
        }
        proxy_pass http://127.0.0.1:$portal_preview_port;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 120s;
    }
}
`;
}

export function writeSslConfig(
  options: Pick<RouterOptions, "nginxAvailableDir" | "nginxEnabledDir" | "certBaseDir">,
  pr: number,
  domain: string,
  certName: string,
): boolean {
  const host = previewHost(pr, domain);
  const available = join(options.nginxAvailableDir, `preview-${pr}`);
  const enabled = join(options.nginxEnabledDir, `preview-${pr}`);
  let changed = writeIfChanged(available, sslConfig(host, certName, options.certBaseDir), 0o644);
  try {
    const stat = lstatSync(enabled);
    if (!stat.isSymbolicLink()) {
      unlinkSync(enabled);
      changed = true;
    }
  } catch {
    // missing
  }
  if (!existsSync(enabled)) {
    symlinkSync(available, enabled);
    changed = true;
  }
  return changed;
}

export function removeSslConfig(
  options: Pick<RouterOptions, "nginxAvailableDir" | "nginxEnabledDir" | "certBaseDir">,
  pr: number,
): boolean {
  let changed = false;
  for (const path of [
    join(options.nginxEnabledDir, `preview-${pr}`),
    join(options.nginxAvailableDir, `preview-${pr}`),
  ]) {
    try {
      unlinkSync(path);
      changed = true;
    } catch {
      // missing
    }
  }
  return changed;
}

function cleanupDataDirs(
  options: Pick<RouterOptions, "dataDirs" | "now" | "dataCleanupMinutes">,
  active: Map<number, unknown>,
  errors: string[],
): boolean {
  let changed = false;
  for (const spec of options.dataDirs) {
    let entries: string[] = [];
    try {
      entries = readdirSync(spec.directory);
    } catch {
      continue;
    }
    for (const name of entries) {
      if (!name.startsWith(spec.prefix)) continue;
      const suffix = name.slice(spec.prefix.length);
      if (!/^\d+$/.test(suffix)) continue;
      const pr = Number(suffix);
      if (active.has(pr)) continue;
      const path = join(spec.directory, name);
      try {
        const ageMinutes = (options.now - statSync(path).mtimeMs / 1000) / 60;
        if (ageMinutes >= options.dataCleanupMinutes) {
          rmSync(path, { recursive: true, force: true });
          changed = true;
        }
      } catch (error) {
        errors.push(`cleanup ${path}: ${String(error)}`);
      }
    }
  }
  return changed;
}

export function reconcile(options: RouterOptions): ReconcileResult {
  const state = readState(options.statePath);
  const discovery = discoverContainers(options.appUuid, options.domain, options.runner);
  const discovered = discovery.previews;
  const errors: string[] = [];
  const issued: string[] = [];
  const deleted: string[] = [];
  let changed = false;

  for (const [pr, preview] of discovered) {
    const certOk = ensureCertificate(preview.certName, options, errors);
    if (certOk) {
      changed = writeSslConfig(options, pr, options.domain, preview.certName) || changed;
      issued.push(preview.certName);
    } else {
      changed = removeSslConfig(options, pr) || changed;
    }
    state.previews[String(pr)] = {
      port: preview.port,
      certName: preview.certName,
      lastSeen: options.now,
      certIssued: certOk,
    };
  }

  for (const [key, entry] of Object.entries(state.previews)) {
    const pr = Number(key);
    if (discovered.has(pr)) continue;
    const ageMinutes = (options.now - entry.lastSeen) / 60;
    if (ageMinutes < options.certCleanupMinutes) continue;
    changed = removeSslConfig(options, pr) || changed;
    if (!options.dryRun) {
      const result = options.runner(options.certbot, [
        "delete",
        "--cert-name",
        entry.certName,
        "--non-interactive",
      ]);
      if (result.status !== 0 && !result.stderr.includes("No certificate found")) {
        errors.push(`certbot delete failed for ${entry.certName}: ${result.stderr.trim()}`);
      } else {
        deleted.push(entry.certName);
      }
    }
    delete state.previews[key];
  }

  const mapChanged = writeIfChanged(
    options.mapPath,
    renderMap(discovered, options.domain),
    0o644,
  );
  const mainMapChanged = writeIfChanged(
    options.mainMapPath,
    renderMainMap(discovery.mainPort, options.mainHost),
    0o644,
  );
  changed = changed || mapChanged || mainMapChanged;
  changed = cleanupDataDirs(options, discovered, errors) || changed;

  writeState(options.statePath, state);

  if (changed) {
    const test = options.runner("nginx", ["-t"]);
    if (test.status !== 0) {
      errors.push(`nginx -t failed: ${test.stderr.trim() || test.stdout.trim()}`);
    } else {
      const [reloadCommand, ...reloadArgs] = options.nginxReloadCommand;
      if (reloadCommand) {
        const reload = options.runner(reloadCommand, reloadArgs);
        if (reload.status !== 0) {
          errors.push(`nginx reload failed: ${reload.stderr.trim() || reload.stdout.trim()}`);
        }
      }
    }
  }

  const active: Record<string, number> = {};
  for (const [pr, entry] of discovered) active[String(pr)] = entry.port;

  return { changed, issued, deleted, errors, active };
}

function env(name: string, fallback: string): string {
  return process.env[name] ?? fallback;
}

function envInt(name: string, fallback: number): number {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) ? parsed : fallback;
}

if (import.meta.main) {
  const result = reconcile({
    appUuid: env("APP_UUID", "unybh02lltjm3wfy6eig3bh0"),
    domain: env("PREVIEW_DOMAIN", "servicetest.richard-fischer.de"),
    mainHost: env("PREVIEW_MAIN_HOST", "servicetest.richard-fischer.de"),
    mapPath: env("PREVIEW_MAP", "/etc/nginx/conf.d/portal-preview-ports.map"),
    mainMapPath: env("PREVIEW_MAIN_MAP", "/etc/nginx/conf.d/portal-main-port.map"),
    nginxAvailableDir: env("PREVIEW_NGINX_AVAILABLE", "/etc/nginx/sites-available"),
    nginxEnabledDir: env("PREVIEW_NGINX_ENABLED", "/etc/nginx/sites-enabled"),
    certBaseDir: env("PREVIEW_CERT_BASE", "/etc/letsencrypt/live"),
    certbot: env("CERTBOT", "/usr/bin/certbot"),
    acmeWebroot: env("ACME_WEBROOT", "/var/www/hub"),
    statePath: env("PREVIEW_STATE", "/var/lib/portal-preview/state.json"),
    dataDirs: [
      { directory: "/srv/fischer-portal-stack", prefix: "db-pr-" },
      { directory: "/var/lib", prefix: "bestellportal-pr-" },
    ],
    now: Math.floor(Date.now() / 1000),
    certCleanupMinutes: envInt("PREVIEW_CERT_CLEANUP_MIN", 15),
    dataCleanupMinutes: envInt("PREVIEW_DATA_CLEANUP_MIN", 60),
    runner: defaultRunner,
    nginxReloadCommand: ["systemctl", "reload", "nginx"],
    extraCertbotArgs: process.env.PREVIEW_ACME_STAGING === "1" ? ["--staging"] : [],
    dryRun: process.env.PREVIEW_DRY_RUN === "1",
  });

  for (const name of result.issued) console.log(`preview router: certificate ready ${name}`);
  for (const name of result.deleted) console.log(`preview router: certificate removed ${name}`);
  for (const error of result.errors) console.error(`preview router: ${error}`);
  console.log(`preview router: active=${JSON.stringify(result.active)} changed=${result.changed}`);
  process.exit(result.errors.length > 0 ? 1 : 0);
}
