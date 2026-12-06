#!/usr/bin/env bun
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { assertSetupAllowed, buildRemoteDeployPlan, GuardError } from "../deploy/guard.ts";
import type { GuardContext, SetupMode } from "../deploy/guard.ts";

function value(argv: string[], flag: string): string | undefined {
  const index = argv.indexOf(flag);
  return index >= 0 ? argv[index + 1] : undefined;
}

const argv = process.argv.slice(2);
const mode = (value(argv, "--mode") ?? "dev") as SetupMode;
const root = resolve(value(argv, "--root") ?? process.cwd());
const remote = argv.includes("--remote");
const hasDevConfig = existsSync(resolve(root, "config/environments/dev.env"));
const hasProdConfig = existsSync(resolve(root, "config/environments/prod.env"));

let prodSshHost: string | undefined;
let deployOrigin: string | undefined;
try {
  const env = readFileSync(resolve(root, "config/environments/dev.env"), "utf8");
  prodSshHost = env.match(/^PROD_SSH_HOST=(.*)$/m)?.[1]?.trim();
  deployOrigin = env.match(/^DEPLOY_ORIGIN=(.*)$/m)?.[1]?.trim();
} catch {
  // A PROD-only host has no dev.env by design.
}
if (!deployOrigin) {
  try {
    const env = readFileSync(resolve(root, "config/environments/prod.env"), "utf8");
    deployOrigin = env.match(/^DEPLOY_ORIGIN=(.*)$/m)?.[1]?.trim();
  } catch {
    // handled by the guard
  }
}

try {
  const context: GuardContext = { mode, remote, hasDevConfig, hasProdConfig };
  if (process.env.PLATFORM_REMOTE_ORIGIN) context.remoteOrigin = process.env.PLATFORM_REMOTE_ORIGIN;
  if (prodSshHost) context.prodSshHost = prodSshHost;
  if (deployOrigin) context.deployOrigin = deployOrigin;
  assertSetupAllowed(context);
  if (mode === "prod" && !remote) {
    const plan = buildRemoteDeployPlan({
      rootDir: root,
      sshHost: prodSshHost ?? "<PROD_SSH_HOST>",
      sshUser: "deploy",
      sshPort: 22,
      deployPath: "/opt/platform",
    });
    console.log(`OK   plan: ${plan.tar.join(" ")} | ${plan.ssh.join(" ")}`);
  } else {
    console.log(`OK   ${mode}${remote ? " (remote, origin=DEV)" : ""} is allowed on this host`);
  }
} catch (error) {
  if (error instanceof GuardError) {
    console.error(`DENIED ${error.message}`);
    process.exit(1);
  }
  throw error;
}
