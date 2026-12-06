import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { loadConfigFile } from "../../src/config/load.ts";
import { deriveEndpoints } from "../../src/config/urls.ts";
import { buildDesiredState } from "../../src/desired/state.ts";
import {
  healthChecks,
  healthResult,
  requiredCrossChecks,
  summarize,
} from "../../src/ops/verify.ts";

const root = resolve(import.meta.dir, "../..");
const config = loadConfigFile(resolve(root, "config/environments/dev.example.env"), {
  expectedEnvironment: "dev",
  allowPlaceholders: true,
});
const endpoints = deriveEndpoints(config);
const desired = buildDesiredState(config);

describe("verification model", () => {
  test("health checks cover all four services", () => {
    const checks = healthChecks(endpoints);
    expect(checks.map((check) => check.system)).toEqual(["gitea", "coolify", "kuma", "sentry"]);
    expect(checks.every((check) => check.url?.startsWith("http://127.0.0.1"))).toBe(true);
    expect(checks.every((check) => check.severity === "error")).toBe(true);
  });

  test("health checks skip Sentry when it is disabled", () => {
    const checks = healthChecks(endpoints, { sentry: false });
    expect(checks.map((check) => check.system)).toEqual(["gitea", "coolify", "kuma"]);
  });

  test("cross checks skip the Sentry project when it is disabled", () => {
    const checks = requiredCrossChecks(desired, { sentry: false });
    expect(checks.map((check) => check.name)).toEqual([
      "gitea-oauth-app",
      "gitea-webhook",
      "coolify-source-state",
    ]);
  });

  test("cross checks reference the desired webhook and Sentry project", () => {
    const checks = requiredCrossChecks(desired);
    expect(checks.map((check) => check.name)).toEqual([
      "gitea-oauth-app",
      "gitea-webhook",
      "coolify-source-state",
      "sentry-project",
    ]);
    expect(checks.find((check) => check.name === "gitea-webhook")?.description).toContain(
      desired.coolify.webhookUrl,
    );
  });

  test("summarize counts failures and warnings separately", () => {
    const checks = [
      healthResult(healthChecks(endpoints)[0]!, { ok: true, status: 200, ms: 3 }),
      healthResult(healthChecks(endpoints)[1]!, { ok: false, status: 503 }),
      {
        ...requiredCrossChecks(desired)[0]!,
        ok: false,
      },
    ];
    const report = summarize("dev", checks);
    expect(report.ok).toBe(false);
    expect(report.summary).toEqual({ total: 3, passed: 1, failed: 1, warnings: 1 });
  });

  test("a report with only warnings is ok but strict mode can fail", () => {
    const checks = [{ ...requiredCrossChecks(desired)[0]!, ok: false }];
    const report = summarize("dev", checks);
    expect(report.ok).toBe(true);
    expect(checks.some((check) => !check.ok)).toBe(true);
  });

  test("healthResult omits unknown optional fields", () => {
    const result = healthResult(healthChecks(endpoints)[0]!, { ok: true });
    expect("status" in result).toBe(false);
    expect("detail" in result).toBe(false);
  });
});
