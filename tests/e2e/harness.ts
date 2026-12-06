/**
 * E2E harness helpers.
 *
 * E2E tests run only when explicitly requested:
 *   E2E=1 E2E_ENV=dev bun run test:e2e
 *
 * They need Docker and a provisioned stack. Without those prerequisites the tests are skipped
 * with a visible reason instead of failing on a developer laptop.
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { loadEnvironment } from "../../src/config/load.ts";
import type { StackConfig } from "../../src/config/types.ts";
import { BunCommandRunner } from "../../src/platform/command.ts";

export function e2eEnabled(): boolean {
  return process.env.E2E === "1";
}

export function dockerAvailable(): boolean {
  try {
    const result = Bun.spawnSync(["docker", "info"], { stdout: "ignore", stderr: "ignore" });
    return result.exitCode === 0;
  } catch {
    return false;
  }
}

export function e2eConfig(): StackConfig | null {
  const env = process.env.E2E_ENV === "prod" ? "prod" : "dev";
  const file = resolve(process.cwd(), "config", "environments", `${env}.env`);
  if (!existsSync(file)) return null;
  return loadEnvironment(env);
}

export function skipReason(): string | false {
  if (!e2eEnabled()) return "E2E=1 not set";
  if (!dockerAvailable()) return "Docker is not available";
  if (!e2eConfig()) return "config/environments/<env>.env is missing";
  return false;
}

export async function docker(args: string[], stdin?: string) {
  const runner = new BunCommandRunner();
  return runner.run("docker", args, stdin === undefined ? {} : { stdin });
}

export async function webhookCount(config: StackConfig): Promise<number> {
  const url = `http://127.0.0.1:${config.gitea.httpPort}/api/v1/user/hooks?limit=50`;
  const auth = btoa(`${config.gitea.adminUser}:${config.gitea.adminPassword}`);
  const response = await fetch(url, { headers: { Authorization: `Basic ${auth}` } });
  if (!response.ok) throw new Error(`Gitea hooks request failed: ${response.status}`);
  const hooks = (await response.json()) as Array<{ config: { url?: string } }>;
  return hooks.filter((hook) => hook.config.url?.endsWith("/webhooks/source/gitea/events")).length;
}
