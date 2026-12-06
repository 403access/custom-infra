#!/usr/bin/env bun
/**
 * Integration entry point. The full desired-state engine is added in the integration phase.
 * Until then this validates the environment and prints an explicit no-op summary so the
 * one-command setup remains runnable during incremental development.
 */
import { loadEnvironment } from "../config/load.ts";
import { deriveEndpoints } from "../config/urls.ts";
import { safeJson } from "../lib/redact.ts";
import type { EnvironmentName } from "../config/types.ts";

function parseArgs(argv: string[]): { env: EnvironmentName; yes: boolean; dryRun: boolean } {
  let env: EnvironmentName = "dev";
  let yes = false;
  let dryRun = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--env") {
      const value = argv[++index];
      if (value !== "dev" && value !== "prod") throw new Error("--env needs dev or prod");
      env = value;
    } else if (arg === "--yes" || arg === "-y") {
      yes = true;
    } else if (arg === "--dry-run") {
      dryRun = true;
    } else {
      throw new Error(`unknown argument '${arg}'`);
    }
  }
  return { env, yes, dryRun };
}

const args = parseArgs(process.argv.slice(2));
const config = loadEnvironment(args.env);
const endpoints = deriveEndpoints(config);

console.log(
  safeJson(
    {
      mode: args.dryRun ? "dry-run" : "apply",
      environment: config.environment,
      note: "foundation phase: infrastructure only, integrations are applied by the next phase",
      endpoints,
    },
    [
      config.gitea.adminPassword,
      config.coolify.rootPassword,
      config.coolify.apiToken,
      config.kuma.adminPassword,
      config.sentry.adminPassword,
      config.sentry.apiToken,
    ],
  ),
);
if (!args.yes && !args.dryRun) {
  console.error("refusing to apply without --yes");
  process.exit(1);
}
