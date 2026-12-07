import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { loadConfigFile } from "../../src/config/load.ts";
import { buildDesiredState } from "../../src/desired/state.ts";
import { buildPlan } from "../../src/desired/plan.ts";
import { applyPlan } from "../../src/apply/engine.ts";
import { FakeGiteaClient } from "../../src/clients/gitea.ts";
import { FakeCoolifyClient } from "../../src/clients/coolify.ts";
import { FakeCommandRunner } from "../../src/platform/command.ts";
import { FakeKumaClient, KumaClient, summarize } from "../../src/clients/kuma.ts";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = resolve(import.meta.dir, "../..");

function config(overrides: Record<string, string> = {}) {
  return loadConfigFile(resolve(root, "config/environments/dev.example.env"), {
    expectedEnvironment: "dev",
    allowPlaceholders: true,
    envOverrides: overrides,
  });
}

describe("Uptime Kuma client", () => {
  test("sends monitors and notification as JSON on stdin, never as argv", async () => {
    const desired = buildDesiredState(
      config({
        SMTP_HOST: "mail.internal",
        SMTP_USER: "alerts@example.com",
        SMTP_PASSWORD: "pa'ss$word",
        SMTP_FROM: "platform@example.com",
        MAIL_ALERT_TO: "ops@example.com",
      }),
    ).kuma;
    let stdin = "";
    const runner = new FakeCommandRunner((command, args, input) => {
      if (args.includes("exec")) stdin = input ?? "";
      return { stdout: "monitor added: Gitea\nnotification added: Mail (platform)\n" };
    });
    const client = new KumaClient(runner, "/repo/kuma-setup.js", "S3cret-Password!");
    const result = await client.apply(desired);
    const payload = JSON.parse(stdin);
    expect(payload.username).toBe("admin");
    expect(payload.password).toBe("S3cret-Password!");
    expect(payload.monitors.map((monitor: { name: string }) => monitor.name)).toContain("Sentry");
    expect(payload.notification.smtpHost).toBe("mail.internal");
    expect(payload.notification.smtpUsername).toBe("alerts@example.com");
    expect(payload.notification.smtpPassword).toBe("pa'ss$word");
    expect(JSON.stringify(runner.calls.map((call) => call.args))).not.toContain("S3cret-Password!");
    expect(stdin).toContain("S3cret-Password!");
    expect(result.monitorsCreated).toContain("Gitea");
    expect(result.notification).toBe("created");
  });

  test("does not send a notification when mail is off", async () => {
    const desired = buildDesiredState(config()).kuma;
    let stdin = "";
    const runner = new FakeCommandRunner((_command, args, input) => {
      if (args.includes("exec")) stdin = input ?? "";
      return { stdout: "admin already exists\nmonitor exists: Gitea\n" };
    });
    const client = new KumaClient(runner, "/repo/kuma-setup.js", "pw");
    const result = await client.apply(desired);
    expect(JSON.parse(stdin).notification).toBeUndefined();
    expect(result.monitorsExisting).toEqual(["Gitea"]);
    expect(result.admin).toBe("existing");
  });

  test("summarizes setup output", () => {
    const result = summarize(
      "admin 'admin' created\nnotification updated: Mail\nmonitor added: A\nmonitor updated: B\nmonitor unchanged: C\n",
    );
    expect(result).toMatchObject({
      admin: "created",
      monitorsCreated: ["A"],
      monitorsUpdated: ["B"],
      monitorsExisting: ["C"],
      notification: "updated",
    });
  });

  test("probe detects an open setup page", async () => {
    const runner = new FakeCommandRunner((_command, args) =>
      args.includes("exec") ? { stdout: "true\n" } : {},
    );
    const client = new KumaClient(runner, "/repo/kuma-setup.js", "pw");
    expect(await client.probe()).toEqual({ needsSetup: true });
  });
});

describe("apply routing", () => {
  test("routes the kuma action to the Kuma applier", async () => {
    const dir = mkdtempSync(join(tmpdir(), "platform-kuma-"));
    try {
      const cfg = config();
      const desired = buildDesiredState(cfg);
      const kuma = new FakeKumaClient();
      const result = await applyPlan(buildPlan(cfg, desired), {
        desired,
        gitea: new FakeGiteaClient(),
        coolify: new FakeCoolifyClient(),
        stateDir: dir,
        generateWebhookSecret: () => "secret",
        kuma,
        logger: { info: () => {}, warn: () => {} },
      });
      expect(result.applied).toContain("kuma/monitors");
      expect(result.warnings.some((warning) => warning.includes("Uptime Kuma"))).toBe(false);
      expect(kuma.applied).toHaveLength(1);
      expect(kuma.applied[0]?.monitors).toHaveLength(7);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
