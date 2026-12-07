import { describe, expect, test } from "bun:test";
import { deriveEndpoints } from "../../src/config/urls.ts";
import { buildDesiredState } from "../../src/desired/state.ts";
import { docker, e2eConfig, skipReason } from "./harness.ts";

const reason = skipReason();

if (reason === false) {
  const config = e2eConfig()!;
  const endpoints = deriveEndpoints(config);
  const desired = buildDesiredState(config);

  describe("live platform E2E", () => {
    test("all four services answer their health endpoint", async () => {
      const checks: Array<[string, string]> = [
        ["Gitea", endpoints.giteaHealth],
        ["Coolify", endpoints.coolifyHealth],
        ["Uptime Kuma", endpoints.kumaHealth],
        ["Sentry", endpoints.sentryHealth],
      ];
      const results = await Promise.all(
        checks.map(async ([name, url]) => {
          try {
            const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
            return { name, url, ok: response.ok, status: response.status };
          } catch (error) {
            return { name, url, ok: false, status: 0, error: (error as Error).message };
          }
        }),
      );
      for (const result of results) {
        console.log(`${result.ok ? "OK  " : "FAIL"} ${result.name} ${result.status} ${result.url}`);
      }
      expect(results.filter((result) => !result.ok)).toEqual([]);
    });

    test("the Gitea webhook to Coolify exists with the expected URL", async () => {
      const auth = btoa(`${config.gitea.adminUser}:${config.gitea.adminPassword}`);
      const response = await fetch(
        `http://127.0.0.1:${config.gitea.httpPort}/api/v1/user/hooks?limit=50`,
        { headers: { Authorization: `Basic ${auth}` } },
      );
      expect(response.ok).toBe(true);
      const hooks = (await response.json()) as Array<{
        config: { url?: string };
        events: string[];
      }>;
      const hook = hooks.find((entry) => entry.config.url === endpoints.giteaWebhook);
      expect(hook).toBeDefined();
      expect(hook!.events).toContain("push");
      expect(hook!.events).toContain("pull_request");
    });

    test("the Coolify Gitea source exists", async () => {
      const result = await docker([
        "exec",
        "coolify",
        "php",
        "artisan",
        "tinker",
        "--no-ansi",
        "--execute",
        "echo 'COUNT\\t' . \\Illuminate\\Support\\Facades\\DB::table('gitea_apps')->count();",
      ]);
      expect(result.code).toBe(0);
      const count = Number(result.stdout.match(/COUNT\t(\d+)/)?.[1] ?? "0");
      expect(count).toBeGreaterThanOrEqual(1);
    });

    test("Sentry exposes the configured organisation and project", async () => {
      const token = config.sentry.apiToken;
      if (!token) {
        console.log("SKIP Sentry API check – SENTRY_API_TOKEN is empty (created during apply)");
        return;
      }
      const auth = { Authorization: `Bearer ${token}` };
      const org = await fetch(
        `http://127.0.0.1:${config.sentry.port}/api/0/organizations/${desired.sentry.organization}/`,
        { headers: auth },
      );
      expect(org.ok).toBe(true);
      const project = await fetch(
        `http://127.0.0.1:${config.sentry.port}/api/0/projects/${desired.sentry.organization}/${desired.sentry.project}/`,
        { headers: auth },
      );
      expect(project.ok).toBe(true);
    });

    test("the expected monitors are part of the desired state", () => {
      expect(desired.kuma.monitors.map((monitor) => monitor.name)).toEqual([
        "Gitea",
        "Coolify",
        "Coolify realtime",
        "Portal TEST",
        "Portal PROD",
        "Sentry",
        "Sentry login",
      ]);
    });
  });
} else {
  test("live platform E2E (skipped)", () => {
    console.log(`SKIP live platform E2E: ${reason}`);
  });
}
