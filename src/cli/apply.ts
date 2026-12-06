#!/usr/bin/env bun
/**
 * Applies the desired state to the running platform.
 *
 *   bun run src/cli/apply.ts --env dev --dry-run
 *   bun run src/cli/apply.ts --env dev --yes
 *
 * Secrets are read from the environment file and never printed. The apply is idempotent.
 */
import { loadEnvironment } from "../config/load.ts";
import { buildPlan } from "../desired/plan.ts";
import { buildDesiredState } from "../desired/state.ts";
import { applyPlan } from "../apply/engine.ts";
import { GiteaClient } from "../clients/gitea.ts";
import { CoolifyClient, CoolifySourceProvisioner } from "../clients/coolify.ts";
import { KumaClient } from "../clients/kuma.ts";
import { SentryClient, SentryTokenBootstrap } from "../clients/sentry.ts";
import { BunCommandRunner } from "../platform/command.ts";
import { safeJson, secretValues } from "../lib/redact.ts";
import type { EnvironmentName } from "../config/types.ts";
import { setEnvValue } from "../config/write.ts";
import { join, resolve } from "node:path";

interface Args {
  env: EnvironmentName;
  yes: boolean;
  dryRun: boolean;
  json: boolean;
}

function parseArgs(argv: string[]): Args {
  const args: Args = { env: "dev", yes: false, dryRun: false, json: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--env") {
      const value = argv[++index];
      if (value !== "dev" && value !== "prod") throw new Error("--env needs dev or prod");
      args.env = value;
    } else if (arg === "--yes" || arg === "-y") {
      args.yes = true;
    } else if (arg === "--dry-run") {
      args.dryRun = true;
    } else if (arg === "--json") {
      args.json = true;
    } else {
      throw new Error(`unknown argument '${arg}'`);
    }
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const config = loadEnvironment(args.env);
const desired = buildDesiredState(config);
const plan = buildPlan(config, desired);
const secrets = secretValues(config as unknown as Record<string, unknown>);

if (args.dryRun) {
  console.log(safeJson({ mode: "dry-run", plan }, secrets));
  process.exit(0);
}
if (!args.yes) {
  console.error("refusing to apply without --yes (use --dry-run to inspect the plan)");
  process.exit(1);
}

const runner = new BunCommandRunner();
const stateDir = join(config.dataDir, ".platform");
const provisioner = new CoolifySourceProvisioner(runner, stateDir);
const token = config.coolify.apiToken || (await provisioner.apiToken());

const gitea = new GiteaClient({
  baseUrl: `http://127.0.0.1:${config.gitea.httpPort}`,
  username: config.gitea.adminUser,
  password: config.gitea.adminPassword,
});
const coolify = new CoolifyClient(
  { baseUrl: `http://127.0.0.1:${config.coolify.port}`, token },
  provisioner,
);
const repoRoot = resolve(import.meta.dir, "../..");
const kuma = new KumaClient(
  runner,
  join(repoRoot, "deploy/compose/uptime-kuma/kuma-setup.js"),
  config.kuma.adminPassword,
);
const sentryToken = config.sentry.enabled
  ? config.sentry.apiToken ||
    (await new SentryTokenBootstrap(
      runner,
      config.sentry.home,
      stateDir,
      config.sentry.adminEmail,
    ).token())
  : "";
const sentry = config.sentry.enabled
  ? new SentryClient({
      baseUrl: `http://127.0.0.1:${config.sentry.port}`,
      token: sentryToken,
    })
  : undefined;

const result = await applyPlan(plan, {
  desired,
  gitea,
  coolify,
  stateDir,
  generateWebhookSecret: () => provisioner.webhookSecret(),
  kuma,
  ...(sentry ? { sentry } : {}),
});

// The DSN is the only value that applications need from Sentry. Write it back so deployments can
// read it from the environment file without another API call.
if (config.sentry.enabled) {
  const sentryResult = result.sentry as { dsn?: { value?: string } } | undefined;
  const dsn = sentryResult?.dsn?.value;
  if (dsn) setEnvValue(config.sourceFile, "SENTRY_DSN", dsn);
}

if (args.json) {
  console.log(safeJson(result, secrets));
} else {
  console.log(`Applied ${result.applied.length} action(s).`);
  for (const warning of result.warnings) console.warn(`WARN ${warning}`);
}
