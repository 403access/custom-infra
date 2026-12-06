import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { loadConfigFile } from "../../src/config/load.ts";
import { buildDesiredState } from "../../src/desired/state.ts";
import { buildPlan } from "../../src/desired/plan.ts";
import { applyPlan } from "../../src/apply/engine.ts";
import { FakeGiteaClient } from "../../src/clients/gitea.ts";
import { FakeCoolifyClient } from "../../src/clients/coolify.ts";
import { FakeKumaClient } from "../../src/clients/kuma.ts";
import { FakeSentryClient, SentryClient, SentryTokenBootstrap, slugify } from "../../src/clients/sentry.ts";
import { FakeCommandRunner } from "../../src/platform/command.ts";

const root = resolve(import.meta.dir, "../..");
const tempDirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "platform-sentry-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

function config() {
  return loadConfigFile(resolve(root, "config/environments/dev.example.env"), {
    expectedEnvironment: "dev",
    allowPlaceholders: true,
  });
}

describe("Sentry client", () => {
  test("creates organisation, team, project, DSN and alert rule against the API", async () => {
    const state = {
      org: false,
      team: false,
      project: false,
      keys: 0,
      rules: 0,
    };
    const requests: string[] = [];
    const server = Bun.serve({
      port: 0,
      async fetch(request) {
        const url = new URL(request.url);
        requests.push(`${request.method} ${url.pathname}`);
        expect(request.headers.get("authorization")).toBe("Bearer test-token");
        if (url.pathname === "/api/0/organizations/platform/" && !state.org) {
          return Response.json({ detail: "not found" }, { status: 404 });
        }
        if (url.pathname === "/api/0/organizations/platform/" && state.org) {
          return Response.json({ slug: "platform" });
        }
        if (url.pathname === "/api/0/organizations/" && request.method === "POST") {
          state.org = true;
          return Response.json({ slug: "platform" });
        }
        if (url.pathname === "/api/0/teams/platform/platform/" && !state.team) {
          return Response.json({ detail: "not found" }, { status: 404 });
        }
        if (url.pathname === "/api/0/teams/platform/platform/" && state.team) {
          return Response.json({ slug: "platform" });
        }
        if (url.pathname === "/api/0/organizations/platform/teams/" && request.method === "POST") {
          state.team = true;
          return Response.json({ slug: "platform" });
        }
        if (url.pathname === "/api/0/projects/platform/applications/" && !state.project) {
          return Response.json({ detail: "not found" }, { status: 404 });
        }
        if (url.pathname === "/api/0/projects/platform/applications/" && state.project) {
          return Response.json({ slug: "applications" });
        }
        if (url.pathname === "/api/0/teams/platform/platform/projects/" && request.method === "POST") {
          state.project = true;
          return Response.json({ slug: "applications" });
        }
        if (url.pathname === "/api/0/projects/platform/applications/keys/" && request.method === "GET") {
          return Response.json(
            state.keys > 0
              ? [{ id: "1", name: "Default", dsn: { public: "https://key@sentry.example/1" } }]
              : [],
          );
        }
        if (url.pathname === "/api/0/projects/platform/applications/keys/" && request.method === "POST") {
          state.keys += 1;
          return Response.json({
            id: "1",
            name: "Default",
            dsn: { public: "https://key@sentry.example/1" },
          });
        }
        if (url.pathname === "/api/0/projects/platform/applications/rules/" && request.method === "GET") {
          return Response.json(state.rules > 0 ? [{ id: "1", name: "New issue -> email" }] : []);
        }
        if (url.pathname === "/api/0/projects/platform/applications/rules/" && request.method === "POST") {
          state.rules += 1;
          return Response.json({ id: "1", name: "New issue -> email" });
        }
        return Response.json({ detail: `${request.method} ${url.pathname}` }, { status: 500 });
      },
    });
    try {
      const client = new SentryClient({
        baseUrl: `http://127.0.0.1:${server.port}`,
        token: "test-token",
      });
      const desired = buildDesiredState(config()).sentry;
      const first = (await client.apply(desired)) as Record<string, any>;
      expect(first.organization).toEqual({ slug: "platform", created: true });
      expect(first.dsn).toEqual({ value: "https://key@sentry.example/1", created: true });
      const second = (await client.apply(desired)) as Record<string, any>;
      expect(second.organization.created).toBe(false);
      expect(second.dsn.created).toBe(false);
      expect(second.alert.created).toBe(false);
      expect(requests).toContain("POST /api/0/organizations/");
      expect(requests).toContain("POST /api/0/teams/platform/platform/projects/");
    } finally {
      server.stop(true);
    }
  });

  test("slugify creates Sentry-safe slugs", () => {
    expect(slugify("Platform DEV")).toBe("platform-dev");
    expect(slugify("  Ärger & Co.  ")).toBe("rger-co");
  });
});

describe("Sentry token bootstrap", () => {
  test("creates the token once and stores it with a stable reference", async () => {
    const dir = tempDir();
    const runner = new FakeCommandRunner((_command, args) => {
      expect(args).toContain("shell");
      return { stdout: "TOKEN\tsentry-token-value\n" };
    });
    const bootstrap = new SentryTokenBootstrap(runner, "/opt/sentry", dir, "admin@example.com");
    expect(await bootstrap.token()).toBe("sentry-token-value");
    expect(await bootstrap.token()).toBe("sentry-token-value");
    expect(runner.calls).toHaveLength(1);
    expect(JSON.parse(readFileSync(join(dir, "sentry-api-token.json"), "utf8"))).toEqual({
      token: "sentry-token-value",
    });
  });
});

describe("apply routing for Sentry", () => {
  test("applies Sentry and records the DSN with no warnings", async () => {
    const dir = tempDir();
    const cfg = config();
    const desired = buildDesiredState(cfg);
    const sentry = new FakeSentryClient("https://public@example.com/42");
    const result = await applyPlan(buildPlan(cfg, desired), {
      desired,
      gitea: new FakeGiteaClient(),
      coolify: new FakeCoolifyClient(),
      stateDir: dir,
      generateWebhookSecret: () => "secret",
      kuma: new FakeKumaClient(),
      sentry,
      logger: { info: () => {}, warn: () => {} },
    });
    expect(result.warnings).toEqual([]);
    expect(result.applied).toContain("sentry/project/platform/applications");
    expect(sentry.applied).toHaveLength(1);
    expect(sentry.applied[0]?.organization).toBe("platform");
  });

  test("a lost DSN is reported for applications to consume", async () => {
    const sentry = new FakeSentryClient("https://public@example.com/42");
    const result = (await sentry.apply(buildDesiredState(config()).sentry)) as {
      dsn: { value: string };
    };
    expect(result.dsn.value).toBe("https://public@example.com/42");
  });
});
