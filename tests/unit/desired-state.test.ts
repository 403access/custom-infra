import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { loadConfigFile } from "../../src/config/load.ts";
import { buildDesiredState } from "../../src/desired/state.ts";
import { buildPlan } from "../../src/desired/plan.ts";
import { safeJson, secretValues } from "../../src/lib/redact.ts";

const root = resolve(import.meta.dir, "../..");
const example = (env: "dev" | "prod", overrides: Record<string, string> = {}) =>
  loadConfigFile(resolve(root, `config/environments/${env}.example.env`), {
    expectedEnvironment: env,
    allowPlaceholders: true,
    envOverrides: overrides,
  });

describe("desired state", () => {
  test("derives monitors and integration targets for DEV", () => {
    const state = buildDesiredState(example("dev"));
    expect(state.environment).toBe("dev");
    expect(state.coolify.giteaHtmlUrl).toBe("http://gitea:3000");
    expect(state.coolify.webhookUrl).toBe("http://coolify:8080/webhooks/source/gitea/events");
    expect(state.gitea.oauthApp.redirectUri).toBe(
      "https://coolify.dev.platform.example.com/webhooks/source/gitea/redirect",
    );
    expect(state.gitea.userWebhook.secretSource).toBe("coolify-gitea-source");
    expect(state.gitea.organisationSelection).toBe("all");
    expect(state.kuma.monitors.map((monitor) => monitor.name)).toEqual([
      "Gitea",
      "Coolify",
      "Coolify realtime",
      "Portal TEST",
      "Portal PROD",
      "Sentry",
      "Sentry login",
    ]);
    expect(state.kuma.monitors.find((monitor) => monitor.name === "Gitea")?.url).toBe(
      "http://host.docker.internal:3000/api/healthz",
    );
    expect(state.kuma.monitors.find((monitor) => monitor.name === "Coolify")?.url).toBe(
      "http://host.docker.internal:8000/api/health",
    );
    expect(state.kuma.monitors.find((monitor) => monitor.name === "Portal TEST")?.url).toBe(
      "https://dev.platform.example.com/",
    );
    expect(state.kuma.monitors.find((monitor) => monitor.name === "Portal PROD")?.url).toBe(
      "https://platform.example.com/",
    );
    expect(state.kuma.notification).toBeNull();
    expect(state.sentry.organization).toBe("platform");
    expect(state.sentry.project).toBe("applications");
  });

  test("adds a mail notification only when mail is configured", () => {
    const state = buildDesiredState(
      example("dev", {
        SMTP_HOST: "mail.internal",
        SMTP_FROM: "platform@example.com",
        MAIL_ALERT_TO: "ops@example.com,oncall@example.com",
        SMTP_TLS: "starttls",
      }),
    );
    expect(state.kuma.notification).toEqual({
      name: "Mail (platform)",
      type: "smtp",
      smtpHost: "mail.internal",
      smtpPort: 25,
      smtpSecure: false,
      smtpIgnoreTLSError: false,
      smtpIgnoreSTARTTLS: false,
      smtpUsername: "",
      smtpPassword: "",
      smtpFrom: "Platform DEV <platform@example.com>",
      smtpTo: "ops@example.com,oncall@example.com",
    });
  });

  test("passes SMTP authentication to Uptime Kuma and disables STARTTLS for plain SMTP", () => {
    const state = buildDesiredState(
      example("dev", {
        SMTP_HOST: "mail.internal",
        SMTP_PORT: "25",
        SMTP_TLS: "none",
        SMTP_USER: "alerts@example.com",
        SMTP_PASSWORD: "pa'ss$word",
        SMTP_FROM: "platform@example.com",
        MAIL_ALERT_TO: "ops@example.com",
      }),
    );
    expect(state.kuma.notification).toMatchObject({
      smtpIgnoreSTARTTLS: true,
      smtpUsername: "alerts@example.com",
      smtpPassword: "pa'ss$word",
    });
  });

  test("parses an explicit organisation list and disables the test repo", () => {
    const state = buildDesiredState(
      example("dev", { GITEA_WEBHOOK_ORGS: "Platform, Ops", GITEA_TEST_REPO: "" }),
    );
    expect(state.gitea.organisationSelection).toEqual(["Platform", "Ops"]);
    expect(state.gitea.testRepo).toBeNull();
  });

  test("omits Sentry monitors when Sentry is disabled", () => {
    const state = buildDesiredState(example("dev", { SENTRY_ENABLED: "false" }));
    expect(state.kuma.monitors.map((monitor) => monitor.name)).toEqual([
      "Gitea",
      "Coolify",
      "Coolify realtime",
      "Portal TEST",
      "Portal PROD",
    ]);
  });
});

describe("plan", () => {
  test("contains every resource in dependency order", () => {
    const config = example("dev");
    const plan = buildPlan(config);
    expect(plan.actions.map((action) => action.kind)).toEqual([
      "coolify.project.ensure",
      "coolify.gitea-source.ensure",
      "gitea.oauth.ensure",
      "gitea.webhook.ensure",
      "gitea.webhooks.orgs",
      "gitea.repo.ensure",
      "kuma.apply",
      "sentry.organization.ensure",
      "sentry.project.ensure",
      "sentry.alert.ensure",
    ]);
    expect(plan.summary).toEqual({ coolify: 2, gitea: 4, kuma: 1, sentry: 3 });
  });

  test("is deterministic and contains no secrets", () => {
    const config = example("dev");
    const first = safeJson(buildPlan(config), secretValues(config as unknown as Record<string, unknown>));
    const second = safeJson(buildPlan(config), secretValues(config as unknown as Record<string, unknown>));
    expect(first).toBe(second);
    for (const secret of [
      config.gitea.adminPassword,
      config.coolify.rootPassword,
      config.kuma.adminPassword,
      config.sentry.adminPassword,
    ]) {
      expect(first).not.toContain(secret);
    }
    expect(first).not.toContain("CHANGE_ME");
  });

  test("the webhook secret is represented by its source, never by a value", () => {
    const plan = buildPlan(example("prod"));
    const webhook = plan.actions.find((action) => action.kind === "gitea.webhook.ensure");
    expect(webhook && "webhook" in webhook ? webhook.webhook.secretSource : null).toBe(
      "coolify-gitea-source",
    );
  });

  test("drops all Sentry actions when Sentry is disabled", () => {
    const plan = buildPlan(example("dev", { SENTRY_ENABLED: "false" }));
    expect(plan.actions.some((action) => action.system === "sentry")).toBe(false);
    expect(plan.summary.sentry).toBeUndefined();
    expect(plan.summary).toEqual({ coolify: 2, gitea: 4, kuma: 1 });
  });
});
