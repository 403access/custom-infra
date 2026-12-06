#!/usr/bin/env bun
/**
 * Read-only verification of one environment. Machine-readable with --json, strict with --strict.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { loadEnvironment } from "../config/load.ts";
import { deriveEndpoints } from "../config/urls.ts";
import { buildDesiredState } from "../desired/state.ts";
import {
  healthChecks,
  healthResult,
  requiredCrossChecks,
  summarize,
} from "../ops/verify.ts";
import type { CheckDescriptor, CheckResult } from "../ops/verify.ts";
import type { EnvironmentName } from "../config/types.ts";

interface Args {
  env: EnvironmentName;
  json: boolean;
  strict: boolean;
}

function parseArgs(argv: string[]): Args {
  const args: Args = { env: "dev", json: false, strict: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--env") {
      const value = argv[++index];
      if (value !== "dev" && value !== "prod") throw new Error("--env needs dev or prod");
      args.env = value;
    } else if (arg === "--json") {
      args.json = true;
    } else if (arg === "--strict") {
      args.strict = true;
    } else {
      throw new Error(`unknown argument '${arg}'`);
    }
  }
  return args;
}

async function httpCheck(descriptor: CheckDescriptor): Promise<CheckResult> {
  const started = performance.now();
  try {
    const response = await fetch(descriptor.url!, { signal: AbortSignal.timeout(10_000) });
    return healthResult(descriptor, {
      ok: response.ok,
      status: response.status,
      ms: Math.round(performance.now() - started),
      ...(response.ok ? {} : { detail: `HTTP ${response.status}` }),
    });
  } catch (error) {
    return healthResult(descriptor, {
      ok: false,
      ms: Math.round(performance.now() - started),
      detail: (error as Error).message,
    });
  }
}

const args = parseArgs(process.argv.slice(2));
const config = loadEnvironment(args.env);
const endpoints = deriveEndpoints(config);
const desired = buildDesiredState(config);
const verifyOptions = { sentry: config.sentry.enabled };
const checks: CheckResult[] = [];

for (const descriptor of healthChecks(endpoints, verifyOptions)) {
  checks.push(await httpCheck(descriptor));
}

// Cross-system checks. They degrade to warnings when a credential is not available locally.
const basic = btoa(`${config.gitea.adminUser}:${config.gitea.adminPassword}`);
async function gitea(path: string): Promise<Response> {
  return fetch(`http://127.0.0.1:${config.gitea.httpPort}/api/v1${path}`, {
    headers: { Authorization: `Basic ${basic}`, Accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
}

const cross = requiredCrossChecks(desired, verifyOptions);
const oauthDescriptor = cross.find((check) => check.name === "gitea-oauth-app")!;
try {
  const response = await gitea("/user/applications/oauth2");
  const apps = response.ok ? ((await response.json()) as Array<{ name: string }>) : [];
  checks.push(
    healthResult(oauthDescriptor, {
      ok: response.ok && apps.some((app) => app.name === desired.gitea.oauthApp.name),
      status: response.status,
      ...(response.ok ? {} : { detail: `HTTP ${response.status}` }),
    }),
  );
} catch (error) {
  checks.push(healthResult(oauthDescriptor, { ok: false, detail: (error as Error).message }));
}

const webhookDescriptor = cross.find((check) => check.name === "gitea-webhook")!;
try {
  const response = await gitea("/user/hooks?limit=50");
  const hooks = response.ok
    ? ((await response.json()) as Array<{ config: { url?: string } }>)
    : [];
  const found = hooks.some((hook) => hook.config.url === desired.coolify.webhookUrl);
  checks.push(
    healthResult(webhookDescriptor, {
      ok: response.ok && found,
      status: response.status,
      ...(response.ok ? {} : { detail: `HTTP ${response.status}` }),
    }),
  );
} catch (error) {
  checks.push(healthResult(webhookDescriptor, { ok: false, detail: (error as Error).message }));
}

const stateDescriptor = cross.find((check) => check.name === "coolify-source-state")!;
const stateDir = join(config.dataDir, ".platform");
const sourceState = join(stateDir, "coolify-gitea-source.json");
checks.push(
  existsSync(sourceState)
    ? healthResult(stateDescriptor, { ok: true })
    : healthResult(stateDescriptor, {
        ok: false,
        detail: "source state missing – run apply",
      }),
);

const sentryDescriptor = cross.find((check) => check.name === "sentry-project");
if (sentryDescriptor) {
  if (config.sentry.apiToken) {
    try {
      const response = await fetch(
        `http://127.0.0.1:${config.sentry.port}/api/0/projects/${desired.sentry.organization}/${desired.sentry.project}/`,
        {
          headers: { Authorization: `Bearer ${config.sentry.apiToken}` },
          signal: AbortSignal.timeout(10_000),
        },
      );
      checks.push(
        healthResult(sentryDescriptor, {
          ok: response.ok,
          status: response.status,
          ...(response.ok ? {} : { detail: `HTTP ${response.status}` }),
        }),
      );
    } catch (error) {
      checks.push(healthResult(sentryDescriptor, { ok: false, detail: (error as Error).message }));
    }
  } else {
    checks.push(
      healthResult(sentryDescriptor, {
        ok: false,
        detail: "SENTRY_API_TOKEN empty – apply creates it on the server",
      }),
    );
  }
}

const report = summarize(args.env, checks);

if (args.json) {
  console.log(JSON.stringify(report, null, 2));
} else {
  for (const result of report.checks) {
    const prefix = result.ok ? "OK  " : result.severity === "error" ? "FAIL" : "WARN";
    console.log(
      `${prefix} ${result.name.padEnd(22)} ${String(result.status ?? "").padEnd(4)} ${result.ms ?? ""}ms  ${result.description}`,
    );
    if (!result.ok && result.detail) console.log(`     ${result.detail}`);
  }
  console.log(
    `\n${report.summary.passed}/${report.summary.total} passed, ` +
      `${report.summary.failed} failed, ${report.summary.warnings} warning(s)`,
  );
}

if (args.strict ? report.checks.some((check) => !check.ok) : !report.ok) process.exit(1);
