#!/usr/bin/env bun
/**
 * Verification entry point. Read-only, machine-readable with --json.
 *
 * In the foundation phase this checks the local HTTP health endpoints; later phases add
 * cross-system checks (webhook, OAuth, monitors, Sentry DSN).
 */
import { loadEnvironment } from "../config/load.ts";
import { deriveEndpoints } from "../config/urls.ts";
import type { EnvironmentName } from "../config/types.ts";

interface Args {
  env: EnvironmentName;
  json: boolean;
}

function parseArgs(argv: string[]): Args {
  let env: EnvironmentName = "dev";
  let json = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--env") {
      const value = argv[++index];
      if (value !== "dev" && value !== "prod") throw new Error("--env needs dev or prod");
      env = value;
    } else if (arg === "--json") {
      json = true;
    } else {
      throw new Error(`unknown argument '${arg}'`);
    }
  }
  return { env, json };
}

const args = parseArgs(process.argv.slice(2));
const config = loadEnvironment(args.env);
const endpoints = deriveEndpoints(config);

const checks = [
  { name: "gitea", url: endpoints.giteaHealth },
  { name: "coolify", url: endpoints.coolifyHealth },
  { name: "uptime-kuma", url: endpoints.kumaHealth },
  { name: "sentry", url: endpoints.sentryHealth },
];

const results = await Promise.all(
  checks.map(async (check) => {
    const started = performance.now();
    try {
      const response = await fetch(check.url, { signal: AbortSignal.timeout(10_000) });
      return {
        name: check.name,
        url: check.url,
        ok: response.ok,
        status: response.status,
        ms: Math.round(performance.now() - started),
      };
    } catch (error) {
      return {
        name: check.name,
        url: check.url,
        ok: false,
        status: 0,
        ms: Math.round(performance.now() - started),
        error: (error as Error).message,
      };
    }
  }),
);

if (args.json) {
  console.log(JSON.stringify({ environment: args.env, results }, null, 2));
} else {
  for (const result of results) {
    console.log(`${result.ok ? "OK  " : "FAIL"} ${result.name.padEnd(12)} ${result.status} ${result.ms}ms ${result.url}`);
  }
}

if (results.some((result) => !result.ok)) process.exit(1);
