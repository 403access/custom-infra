import { describe, expect, test } from "bun:test";
import {
  assertSetupAllowed,
  buildRemoteDeployPlan,
  GuardError,
  hostRole,
} from "../../src/deploy/guard.ts";

const dev = { hasDevConfig: true, hasProdConfig: true, prodSshHost: "10.0.0.2" };
const prod = { hasDevConfig: false, hasProdConfig: true };

describe("host role", () => {
  test("detects DEV, PROD and unknown", () => {
    expect(hostRole(dev)).toBe("dev");
    expect(hostRole(prod)).toBe("prod");
    expect(hostRole({ hasDevConfig: false, hasProdConfig: false })).toBe("unknown");
  });
});

describe("setup guards", () => {
  test("DEV may apply DEV", () => {
    expect(() => assertSetupAllowed({ mode: "dev", remote: false, ...dev })).not.toThrow();
  });

  test("DEV may deploy PROD remotely", () => {
    expect(() => assertSetupAllowed({ mode: "prod", remote: false, ...dev })).not.toThrow();
  });

  test("PROD may not provision itself", () => {
    expect(() => assertSetupAllowed({ mode: "prod", remote: false, ...prod })).toThrow(GuardError);
  });

  test("remote PROD requires proof that DEV started it", () => {
    expect(() => assertSetupAllowed({ mode: "prod", remote: true, ...prod })).toThrow(
      /triggered by DEV/,
    );
    expect(() =>
      assertSetupAllowed({ mode: "prod", remote: true, remoteOrigin: "dev", ...prod }),
    ).not.toThrow();
  });

  test("--env all requires DEV and a PROD target", () => {
    expect(() => assertSetupAllowed({ mode: "all", remote: false, ...dev })).not.toThrow();
    expect(() => assertSetupAllowed({ mode: "all", remote: false, ...prod })).toThrow(/DEV server/);
    expect(() =>
      assertSetupAllowed({ mode: "all", remote: false, hasDevConfig: true, hasProdConfig: true }),
    ).toThrow(/PROD_SSH_HOST/);
  });

  test("a non-dev deploy origin is rejected everywhere", () => {
    expect(() =>
      assertSetupAllowed({ mode: "dev", remote: false, deployOrigin: "prod", ...dev }),
    ).toThrow(/DEPLOY_ORIGIN/);
  });
});

describe("remote deployment plan", () => {
  test("never ships the DEV secret file", () => {
    const plan = buildRemoteDeployPlan({
      rootDir: "/repo",
      sshHost: "10.0.0.2",
      sshUser: "deploy",
      sshPort: 2222,
      deployPath: "/opt/platform",
    });
    expect(plan.tar).toContain("--exclude=config/environments/dev.env");
    expect(plan.ssh).toContain("2222");
    expect(plan.remoteCommand).toContain("PLATFORM_REMOTE_ORIGIN=dev");
    expect(plan.remoteCommand).toContain("--env prod --remote");
  });
});
