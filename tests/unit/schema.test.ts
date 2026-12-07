import { describe, expect, test } from "bun:test";
import { toStackConfig, validateConfig } from "../../src/config/schema.ts";

function errors(env: Record<string, string>) {
  return validateConfig(toStackConfig(env, "test.env"), { allowPlaceholders: true }).map(
    (error) => error.variable,
  );
}

const base = {
  ENVIRONMENT: "dev",
  DEPLOY_ORIGIN: "dev",
  SERVER_IP: "10.0.0.10",
  PUBLIC_DOMAIN: "dev.example.com",
  GITEA_ADMIN_EMAIL: "admin@example.com",
  COOLIFY_ROOT_EMAIL: "admin@example.com",
  SENTRY_ADMIN_EMAIL: "admin@example.com",
  PROD_SSH_HOST: "10.0.0.11",
};

describe("schema validation", () => {
  test("accepts a minimal valid configuration", () => {
    expect(errors(base)).toEqual([]);
  });

  test("rejects invalid IPv4 and domain", () => {
    expect(errors({ ...base, SERVER_IP: "10.0.0" })).toContain("SERVER_IP");
    expect(errors({ ...base, PUBLIC_DOMAIN: "https://x" })).toContain("PUBLIC_DOMAIN");
  });

  test("rejects a backup directory inside the data directory", () => {
    expect(errors({ ...base, BACKUP_DIR: "/data/backup" })).toContain("BACKUP_DIR");
  });

  test("rejects mail without sender", () => {
    expect(errors({ ...base, SMTP_HOST: "mail" })).toContain("SMTP_FROM");
    expect(errors({ ...base, MAIL_ALERT_TO: "ops@example.com" })).toContain("MAIL_ALERT_TO");
  });

  test("rejects an invalid SMTP TLS mode", () => {
    expect(errors({ ...base, SMTP_TLS: "ssl" })).toContain("SMTP_TLS");
  });

  test("requires a password when SMTP authentication is enabled", () => {
    expect(
      errors({ ...base, SMTP_HOST: "mail", SMTP_FROM: "p@example.com", SMTP_USER: "u@example.com" }),
    ).toContain("SMTP_PASSWORD");
    expect(
      errors({ ...base, SMTP_HOST: "mail", SMTP_FROM: "p@example.com", SMTP_PASSWORD: "secret" }),
    ).toContain("SMTP_USER");
  });

  test("rejects weak secrets when placeholders are not allowed", () => {
    const config = toStackConfig(
      {
        ...base,
        GITEA_ADMIN_PASSWORD: "short",
        COOLIFY_ROOT_PASSWORD: "short",
        KUMA_ADMIN_PASSWORD: "short",
        SENTRY_ADMIN_PASSWORD: "short",
      },
      "test.env",
    );
    const found = validateConfig(config, { allowPlaceholders: false }).map(
      (error) => error.variable,
    );
    expect(found).toContain("GITEA_ADMIN_PASSWORD");
    expect(found).toContain("COOLIFY_ROOT_PASSWORD");
    expect(found).toContain("KUMA_ADMIN_PASSWORD");
    expect(found).toContain("SENTRY_ADMIN_PASSWORD");
  });

  test("rejects reserved user name and invalid Sentry org", () => {
    expect(errors({ ...base, GITEA_ADMIN_USER: "admin" })).toContain("GITEA_ADMIN_USER");
    expect(errors({ ...base, SENTRY_ORGANIZATION: "Platform Org" })).toContain(
      "SENTRY_ORGANIZATION",
    );
  });

  test("PROD requires DEPLOY_ORIGIN=dev", () => {
    expect(
      errors({ ...base, ENVIRONMENT: "prod", DEPLOY_ORIGIN: "prod" }),
    ).toContain("DEPLOY_ORIGIN");
  });

  test("disabled Sentry no longer requires its email or password", () => {
    const config = toStackConfig(
      {
        ...base,
        SENTRY_ENABLED: "false",
        SENTRY_ADMIN_EMAIL: "",
        SENTRY_ADMIN_PASSWORD: "",
      },
      "test.env",
    );
    const found = validateConfig(config, { allowPlaceholders: false }).map(
      (error) => error.variable,
    );
    expect(found).not.toContain("SENTRY_ADMIN_EMAIL");
    expect(found).not.toContain("SENTRY_ADMIN_PASSWORD");
  });
});
