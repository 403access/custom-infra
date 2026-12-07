import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "../..");

function read(path: string): string {
  return readFileSync(resolve(root, path), "utf8");
}

describe("operations scripts", () => {
  test("backup covers data, Coolify DB and Sentry volumes", () => {
    const script = read("deploy/ops/backup.sh");
    expect(script).toContain("pg_dumpall");
    expect(script).toContain("data.tar.gz");
    expect(script).toContain("sentry-");
    expect(script).toContain("SHA256SUMS");
    expect(script).toContain("BACKUP_KEEP");
    expect(script).toContain("BACKUP_REMOTE");
    expect(script).toContain("flock");
  });

  test("restore verifies checksums and requires confirmation", () => {
    const script = read("deploy/ops/restore.sh");
    expect(script).toContain("sha256sum -c SHA256SUMS");
    expect(script).toContain("Type 'restore' to continue");
    expect(script).toContain("stop.sh");
    expect(script).toContain("start.sh");
    expect(script).toContain("--with-db-dump");
  });

  test("setup never provisions PROD without the remote marker", () => {
    const script = read("deploy/setup.sh");
    expect(script).toContain("setup-guard.ts");
    expect(script).toContain("PLATFORM_REMOTE_ORIGIN");
    expect(script).toContain("--remote");
    expect(script).toContain("PROD cannot provision itself");
  });

  test("upgrade backs up and records the previous pinned image", () => {
    const script = read("deploy/ops/upgrade.sh");
    for (const variable of ["GITEA_IMAGE", "COOLIFY_IMAGE", "KUMA_IMAGE", "SENTRY_IMAGE"]) {
      expect(script).toContain(variable);
    }
    expect(script).toContain("backup.sh");
    expect(script).toContain("previous-image");
    expect(script).toContain("setup.sh");
    expect(script).toContain("--env \"$ENV_NAME\"");
  });

  test("rollback restores the recorded image and re-applies the environment", () => {
    const script = read("deploy/ops/rollback.sh");
    expect(script).toContain("previous-image");
    expect(script).toContain("backup.sh");
    expect(script).toContain("rollback finished");
  });

  test("Coolify empty environment cleanup is conservative and timed", () => {
    const script = read("deploy/ops/clean-coolify-empty-env.sh");
    expect(script).toContain("SERVICE_NAME_");
    expect(script).toContain("Crypt::decrypt");
    expect(script).toContain("Crypt::encrypt");
    expect(script).toContain("left untouched");
    expect(read("deploy/systemd/coolify-empty-env-cleanup.service")).toContain(
      "clean-coolify-empty-env",
    );
    expect(read("deploy/systemd/coolify-empty-env-cleanup.timer")).toContain(
      "OnUnitActiveSec=30s",
    );
  });

  test("preview check covers HTTPS, certificate, containers and map", () => {
    const script = read("deploy/ops/check-preview.sh");
    for (const needle of [
      "%{http_code}",
      "subjectAltName",
      "pullRequestId",
      "portal-preview-ports.map",
      "<title>",
    ]) {
      expect(script).toContain(needle);
    }
  });

  test("SMTP setup covers only Gitea, Uptime Kuma and Coolify", () => {
    const script = read("deploy/ops/configure-smtp.sh");
    expect(script).toContain("--password-stdin");
    expect(script).toContain("read -r -s -p");
    expect(script).toContain("deploy/steps/30-gitea.sh");
    expect(script).toContain("kuma-setup.js");
    expect(script).toContain("/api/v1/settings/email");
    expect(script).toContain("chmod 600");
    expect(script).not.toContain("postfix");
    expect(script).not.toContain("exim");
  });
});

describe("shell hygiene", () => {
  test("all shell scripts use LF and a shebang", () => {
    const files = readdirSync(resolve(root, "deploy"), { recursive: true })
      .map((entry) => String(entry))
      .filter((entry) => entry.endsWith(".sh"));
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) {
      const content = readFileSync(resolve(root, "deploy", file), "utf8");
      expect(content.includes("\r"), `${file} contains CRLF`).toBe(false);
      expect(content.startsWith("#!/usr/bin/env bash"), `${file} has no bash shebang`).toBe(true);
    }
  });

  test("example environment files contain no committed secrets", () => {
    for (const env of ["dev", "prod"]) {
      const content = read(`config/environments/${env}.example.env`);
      expect(content).toContain("CHANGE_ME");
      expect(content).not.toMatch(/COOLIFY_API_TOKEN=[A-Za-z0-9]{10,}/);
      expect(content).not.toMatch(/SENTRY_API_TOKEN=[A-Za-z0-9]{10,}/);
    }
  });
});
