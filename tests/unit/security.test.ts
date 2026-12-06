import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { loadConfigFile } from "../../src/config/load.ts";
import { evaluateSecurity, hasErrors, parseListeningPorts } from "../../src/ops/security.ts";

const root = resolve(import.meta.dir, "../..");

function config(overrides: Record<string, string> = {}) {
  return loadConfigFile(resolve(root, "config/environments/dev.example.env"), {
    expectedEnvironment: "dev",
    allowPlaceholders: true,
    envOverrides: overrides,
  });
}

describe("security evaluation", () => {
  test("a good configuration has no errors", () => {
    const findings = evaluateSecurity({ config: config(), configMode: 0o600, publicPorts: [22, 80, 443] });
    expect(hasErrors(findings)).toBe(false);
    expect(findings.find((finding) => finding.id === "env-mode")?.ok).toBe(true);
  });

  test("world-readable environment files are an error", () => {
    const findings = evaluateSecurity({ config: config(), configMode: 0o644 });
    expect(findings.find((finding) => finding.id === "env-mode")?.ok).toBe(false);
    expect(hasErrors(findings)).toBe(true);
  });

  test("public admin ports are a warning", () => {
    const findings = evaluateSecurity({
      config: config(),
      configMode: 0o600,
      publicPorts: [22, 80, 443, 8000, 3001],
    });
    const ports = findings.find((finding) => finding.id === "admin-ports");
    expect(ports?.ok).toBe(false);
    expect(ports?.message).toContain("8000");
    expect(ports?.message).toContain("3001");
    expect(hasErrors(findings)).toBe(false);
  });

  test("registration must be disabled", () => {
    const findings = evaluateSecurity({
      config: config({ GITEA_DISABLE_REGISTRATION: "false" }),
      configMode: 0o600,
    });
    expect(hasErrors(findings)).toBe(true);
  });

  test("backup inside data is rejected", () => {
    const cfg = config();
    cfg.backup.dir = "/data/backup";
    const findings = evaluateSecurity({ config: cfg, configMode: 0o600 });
    expect(findings.find((finding) => finding.id === "backup-outside-data")?.ok).toBe(false);
  });

  test("root password login is an error", () => {
    const findings = evaluateSecurity({
      config: config(),
      configMode: 0o600,
      rootPasswordLogin: true,
    });
    expect(findings.find((finding) => finding.id === "ssh-root-password")?.ok).toBe(false);
  });
});

describe("ss parsing", () => {
  test("extracts unique ports from ss -ltn output", () => {
    const output = [
      "State  Recv-Q Send-Q Local Address:Port Peer Address:Port",
      "LISTEN 0      4096   0.0.0.0:22         0.0.0.0:*",
      "LISTEN 0      4096   0.0.0.0:80         0.0.0.0:*",
      "LISTEN 0      4096   127.0.0.1:8000     0.0.0.0:*",
      "LISTEN 0      4096   [::]:443           [::]:*",
      "LISTEN 0      4096   0.0.0.0:80         0.0.0.0:*",
    ].join("\n");
    expect(parseListeningPorts(output)).toEqual([22, 80, 443, 8000]);
  });
});
