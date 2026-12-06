import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { loadConfigFile } from "../../src/config/load.ts";
import { buildDesiredState } from "../../src/desired/state.ts";
import { buildPlan } from "../../src/desired/plan.ts";
import { applyPlan } from "../../src/apply/engine.ts";
import { FakeGiteaClient } from "../../src/clients/gitea.ts";
import { FakeCoolifyClient, buildSourcePhp, CoolifySourceProvisioner, CoolifyClient } from "../../src/clients/coolify.ts";
import { FakeCommandRunner } from "../../src/platform/command.ts";

const root = resolve(import.meta.dir, "../..");
const tempDirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "platform-test-"));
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

function apply(
  desiredStateDir: string,
  clients?: { gitea: FakeGiteaClient; coolify: FakeCoolifyClient },
) {
  const cfg = config();
  const desired = buildDesiredState(cfg);
  const gitea = clients?.gitea ?? new FakeGiteaClient();
  const coolify = clients?.coolify ?? new FakeCoolifyClient("stable-secret");
  return {
    desired,
    gitea,
    coolify,
    result: applyPlan(buildPlan(cfg, desired), {
      desired,
      gitea,
      coolify,
      stateDir: desiredStateDir,
      generateWebhookSecret: () => "stable-secret",
      logger: { info: () => {}, warn: () => {} },
    }),
  };
}

describe("Gitea ↔ Coolify integration", () => {
  test("creates project, oauth app, source, webhooks and smoke repo on first apply", async () => {
    const dir = tempDir();
    const { gitea, coolify, result } = apply(dir);
    const applied = await result;
    expect(applied.giteaCoolify).toMatchObject({
      projectCreated: true,
      oauthCreated: true,
      sourceCreated: true,
      userWebhookCreated: true,
      repoCreated: true,
    });
    expect(applied.giteaCoolify?.orgWebhooks).toHaveLength(2);
    expect(applied.giteaCoolify?.filesCreated).toEqual(["Dockerfile", "index.html"]);
    expect(coolify.projects).toEqual(["Platform"]);
    expect(coolify.sources).toHaveLength(1);
    expect(gitea.hooks.map((hook) => hook.scope)).toEqual(["user", "Platform", "Ops"]);
    expect(gitea.hooks.every((hook) => hook.secret === "stable-secret")).toBe(true);
    expect(gitea.repos).toHaveLength(1);
    expect(JSON.parse(readFileSync(join(dir, "gitea-oauth.json"), "utf8")).clientSecret).toBe(
      "secret-1",
    );
    expect(JSON.parse(readFileSync(join(dir, "coolify-gitea-source.json"), "utf8"))).toMatchObject({
      webhookSecret: "stable-secret",
      sourceId: 1,
    });
  });

  test("a second apply is idempotent", async () => {
    const dir = tempDir();
    const first = apply(dir);
    await first.result;
    const second = apply(dir, { gitea: first.gitea, coolify: first.coolify });
    const result = await second.result;
    expect(result.giteaCoolify).toMatchObject({
      projectCreated: false,
      oauthCreated: false,
      sourceCreated: false,
      userWebhookCreated: false,
      repoCreated: false,
      filesCreated: [],
    });
    expect(result.giteaCoolify?.orgWebhooks.every((hook) => !hook.created)).toBe(true);
    expect(second.gitea.calls.filter((call) => call.startsWith("createAccessToken"))).toHaveLength(1);
  });

  test("recreates the OAuth app when the stored secret is gone", async () => {
    const dir = tempDir();
    const cfg = config();
    const desired = buildDesiredState(cfg);
    const gitea = new FakeGiteaClient();
    gitea.oauthApps = [
      {
        id: 7,
        name: "coolify",
        clientId: "old-client",
        redirectUris: [desired.gitea.oauthApp.redirectUri],
        created: false,
      },
    ];
    await applyPlan(buildPlan(cfg, desired), {
      desired,
      gitea,
      coolify: new FakeCoolifyClient(),
      stateDir: dir,
      generateWebhookSecret: () => "secret",
    });
    expect(gitea.calls).toContain("ensureOAuthApp:coolify:force");
  });
});

describe("Coolify source provisioner", () => {
  test("generates a PHP script that encrypts every secret with Coolify's APP_KEY", () => {
    const php = buildSourcePhp({
      name: "Gitea (platform)",
      htmlUrl: "http://gitea:3000",
      apiUrl: "http://gitea:3000/api/v1",
      clientId: "client",
      clientSecret: "client-secret",
      webhookSecret: "webhook-secret",
      accessToken: "access-token",
    });
    expect(php).toContain("encryptString");
    expect(php).toContain("gitea_apps");
    expect(php).toContain("is_system_wide");
    expect(php).toContain("refresh_token");
    expect(php).toContain("expires_at");
    // The values themselves are base64-encoded, never embedded as plain strings.
    expect(php).not.toContain("client-secret");
    expect(php).not.toContain("webhook-secret");
    expect(php).not.toContain("access-token");
  });

  test("parses Coolify's tinker response and persists the source state", async () => {
    const dir = tempDir();
    const runner = new FakeCommandRunner((command, args) => {
      expect(command).toBe("docker");
      expect(args).toContain("tinker");
      return { stdout: "OK\t42\t1\n" };
    });
    const provisioner = new CoolifySourceProvisioner(runner, dir);
    const result = await provisioner.ensure({
      name: "Gitea (platform)",
      htmlUrl: "http://gitea:3000",
      apiUrl: "http://gitea:3000/api/v1",
      clientId: "client",
      clientSecret: "client-secret",
      webhookSecret: "webhook-secret",
      accessToken: "access-token",
    });
    expect(result).toMatchObject({ id: "42", created: true, webhookSecret: "webhook-secret" });
    expect(JSON.parse(readFileSync(join(dir, "coolify-gitea-source.json"), "utf8"))).toMatchObject({
      sourceId: "42",
      webhookSecret: "webhook-secret",
    });
  });

  test("falls back to the projects table when the API is not usable yet", async () => {
    const dir = tempDir();
    const server = Bun.serve({
      port: 0,
      fetch: () => new Response("not ready", { status: 503 }),
    });
    try {
      const runner = new FakeCommandRunner((_command, args) => {
        expect(args).toContain("tinker");
        return { stdout: "OK\t5\t1\n" };
      });
      const provisioner = new CoolifySourceProvisioner(runner, dir);
      const client = new CoolifyClient(
        { baseUrl: `http://127.0.0.1:${server.port}`, token: "token" },
        provisioner,
      );
      const project = await client.ensureProject("Platform");
      expect(project).toEqual({ id: "5", name: "Platform", created: true });
    } finally {
      server.stop(true);
    }
  });
});
