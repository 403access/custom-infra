#!/usr/bin/env bun
import { loadConfigFile, environmentFile } from "../config/load.ts";
import { describeEndpoints, deriveEndpoints } from "../config/urls.ts";
import { safeJson, secretValues } from "../lib/redact.ts";
import type { EnvironmentName } from "../config/types.ts";
import { resolve } from "node:path";

interface Args {
  env: EnvironmentName | "all" | null;
  file: string | null;
  example: boolean;
  json: boolean;
}

function parseArgs(argv: string[]): Args {
  const args: Args = { env: null, file: null, example: false, json: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--env") {
      const value = argv[++index];
      if (value !== "dev" && value !== "prod" && value !== "all") {
        throw new Error("--env needs dev, prod or all");
      }
      args.env = value;
    } else if (arg === "--file") {
      args.file = argv[++index] ?? null;
      if (!args.file) throw new Error("--file needs a path");
    } else if (arg === "--example") {
      args.example = true;
    } else if (arg === "--json") {
      args.json = true;
    } else {
      throw new Error(`unknown argument '${arg}'`);
    }
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const targets: Array<{ env: EnvironmentName; file: string }> = [];

if (args.file) {
  targets.push({ env: (args.env === "prod" ? "prod" : "dev") as EnvironmentName, file: resolve(args.file) });
} else {
  const envs: EnvironmentName[] = args.env === "all" ? ["dev", "prod"] : args.env ? [args.env] : ["dev", "prod"];
  for (const env of envs) {
    const file = args.example
      ? resolve(process.cwd(), "config", "environments", `${env}.example.env`)
      : environmentFile(env);
    targets.push({ env, file });
  }
}

let failed = false;
const report: Array<Record<string, unknown>> = [];

for (const target of targets) {
  try {
    const config = loadConfigFile(target.file, {
      expectedEnvironment: target.env,
      allowPlaceholders: args.example,
    });
    const endpoints = deriveEndpoints(config);
    report.push({
      environment: config.environment,
      file: config.sourceFile,
      deployOrigin: config.deployOrigin,
      endpoints: describeEndpoints(endpoints),
      services: {
        gitea: config.gitea.image,
        coolify: config.coolify.image,
        kuma: config.kuma.image,
        sentry: config.sentry.image,
      },
    });
    if (!args.json) {
      console.log(`OK   ${config.environment.padEnd(4)} ${config.sourceFile}`);
      console.log(`     Gitea    ${endpoints.giteaPublic}  (internal ${endpoints.giteaInternal})`);
      console.log(`     Coolify  ${endpoints.coolifyPublic}  (internal ${endpoints.coolifyInternal})`);
      console.log(`     Kuma     ${endpoints.kumaPublic}  (internal ${endpoints.kumaInternal})`);
      console.log(`     Sentry   ${endpoints.sentryPublic}  (internal ${endpoints.sentryInternal})`);
    }
  } catch (error) {
    failed = true;
    if (args.json) {
      report.push({ environment: target.env, file: target.file, error: (error as Error).message });
    } else {
      console.error(`FAIL ${target.env.padEnd(4)} ${target.file}`);
      console.error(`     ${(error as Error).message}`);
    }
  }
}

if (args.json) console.log(safeJson(report));
if (failed) process.exit(1);
