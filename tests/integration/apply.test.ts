import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { loadConfigFile } from "../../src/config/load.ts";
import { buildDesiredState } from "../../src/desired/state.ts";
import { buildPlan } from "../../src/desired/plan.ts";
import { applyPlan } from "../../src/apply/engine.ts";
import { GiteaClient } from "../../src/clients/gitea.ts";
import { CoolifyClient, CoolifySourceProvisioner } from "../../src/clients/coolify.ts";
import { FakeKumaClient } from "../../src/clients/kuma.ts";
import { FakeSentryClient } from "../../src/clients/sentry.ts";
import { FakeCommandRunner } from "../../src/platform/command.ts";
import { startFakeCoolify, startFakeGitea } from "./fake-platform.ts";

const root = resolve(import.meta.dir, "../..");
const dirs: string[] = [];
const servers: Array<{ stop: (force?: boolean) => void }> = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "platform-contract-"));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const server of servers.splice(0)) server.stop(true);
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function config() {
  return loadConfigFile(resolve(root, "config/environments/dev.example.env"), {
    expectedEnvironment: "dev",
    allowPlaceholders: true,
  });
}

describe("full apply against fake platform APIs", () => {
  test("converges both runs and keeps the webhook/source secrets aligned", async () => {
    const giteaFake = startFakeGitea();
    const coolifyFake = startFakeCoolify();
    servers.push(giteaFake.server, coolifyFake.server);
    const stateDir = tempDir();

    const cfg = config();
    const desired = buildDesiredState(cfg);
    const plan = buildPlan(cfg, desired);
    let runnerCalls = 0;
    const runner = new FakeCommandRunner((_command, args) => {
      if (!args.includes("tinker")) return {};
      const created = runnerCalls++ === 0 ? "1" : "0";
      return { stdout: `OK\t7\t${created}\n` };
    });
    const provisioner = new CoolifySourceProvisioner(runner, stateDir);
    const gitea = new GiteaClient({
      baseUrl: giteaFake.baseUrl,
      username: cfg.gitea.adminUser,
      password: cfg.gitea.adminPassword,
    });
    const coolify = new CoolifyClient(
      { baseUrl: coolifyFake.baseUrl, token: "test-token" },
      provisioner,
    );
    const kuma = new FakeKumaClient();
    const sentry = new FakeSentryClient();

    const context = {
      desired,
      gitea,
      coolify,
      stateDir,
      generateWebhookSecret: () => provisioner.webhookSecret(),
      kuma,
      sentry,
      logger: { info: () => {}, warn: () => {} },
    };

    const first = await applyPlan(plan, context);
    expect(first.warnings).toEqual([]);
    expect(first.applied).toHaveLength(plan.actions.length);
    expect(giteaFake.state.oauth).toHaveLength(1);
    expect(giteaFake.state.tokens).toHaveLength(1);
    expect(giteaFake.state.repos).toHaveLength(1);
    expect(giteaFake.state.files.map((file) => file.path).sort()).toEqual(["Dockerfile", "index.html"]);
    expect(giteaFake.state.hooks.map((hook) => hook.scope).sort()).toEqual(["Ops", "Platform", "user"]);
    expect(coolifyFake.projects.map((project) => project.name)).toEqual(["Platform"]);

    const sourceState = JSON.parse(
      readFileSync(join(stateDir, "coolify-gitea-source.json"), "utf8"),
    ) as { webhookSecret: string; sourceId: string };
    expect(giteaFake.state.hooks.every((hook) => hook.secret === sourceState.webhookSecret)).toBe(
      true,
    );
    expect(sourceState.sourceId).toBe("7");

    const second = await applyPlan(plan, context);
    expect(second.warnings).toEqual([]);
    expect(giteaFake.state.oauth).toHaveLength(1);
    expect(giteaFake.state.tokens).toHaveLength(1);
    expect(giteaFake.state.repos).toHaveLength(1);
    expect(giteaFake.state.files).toHaveLength(2);
    expect(coolifyFake.projects).toHaveLength(1);
    expect(giteaFake.state.hooks).toHaveLength(3);
    expect(second.giteaCoolify).toMatchObject({
      projectCreated: false,
      oauthCreated: false,
      sourceCreated: false,
      userWebhookCreated: false,
      repoCreated: false,
    });
  });

  test("reuses the coolify source webhook secret across runs", async () => {
    const stateDir = tempDir();
    const runner = new FakeCommandRunner(() => ({ stdout: "OK\t1\t1\n" }));
    const provisioner = new CoolifySourceProvisioner(runner, stateDir);
    const first = provisioner.webhookSecret();
    const second = provisioner.webhookSecret();
    expect(first).toBe(second);
    expect(first).toHaveLength(64);
  });
});
