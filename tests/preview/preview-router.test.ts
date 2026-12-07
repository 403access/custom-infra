import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtempSync, rmSync } from "node:fs";
import type { CommandResult, RouterOptions, Runner } from "../../deploy/portal/preview-router.ts";
import { reconcile, renderMap } from "../../deploy/portal/preview-router.ts";

interface FakeOptions {
  prs: Array<{ pr: number; port: number }>;
  mainPort?: number;
  certs?: string[];
  certbotStatus?: number;
}

function makeRunner(
  calls: string[][],
  certBaseDir: string,
  options: FakeOptions,
): Runner {
  const runner: Runner = (command, args): CommandResult => {
    calls.push([command, ...args]);
    if (command === "docker" && args[0] === "ps") {
      const ids = options.prs.map((_, index) => `cid-${index}`);
      if (options.mainPort !== undefined) ids.unshift("cid-main");
      return { status: 0, stdout: ids.join("\n"), stderr: "" };
    }
    if (command === "docker" && args[0] === "inspect") {
      const id = String(args[args.length - 1] ?? "");
      const isMain = id === "cid-main";
      const index = Number(id.split("-")[1]);
      const pr = isMain ? 0 : options.prs[index]?.pr ?? 0;
      if ((args[2] ?? "").includes("pullRequestId")) {
        return { status: 0, stdout: `${pr}\n`, stderr: "" };
      }
      return { status: 0, stdout: isMain ? "app\n" : `app-pr-${pr}\n`, stderr: "" };
    }
    if (command === "docker" && args[0] === "port") {
      const id = String(args[1] ?? "");
      const isMain = id === "cid-main";
      const index = Number(id.split("-")[1]);
      const port = isMain ? options.mainPort ?? 0 : options.prs[index]?.port ?? 0;
      return { status: 0, stdout: `127.0.0.1:${port}\n`, stderr: "" };
    }
    if (command.endsWith("certbot") && args[0] === "certonly") {
      if (options.certbotStatus && options.certbotStatus !== 0) {
        return { status: options.certbotStatus, stdout: "", stderr: "rate limited" };
      }
      const certName = String(args[args.indexOf("--cert-name") + 1] ?? "");
      const dir = join(certBaseDir, certName);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "fullchain.pem"), "cert");
      writeFileSync(join(dir, "privkey.pem"), "key");
      return { status: 0, stdout: "", stderr: "" };
    }
    return { status: 0, stdout: "", stderr: "" };
  };
  return runner;
}

function setup(options: FakeOptions = { prs: [] }) {
  const root = mkdtempSync(join(tmpdir(), "preview-router-"));
  const certBaseDir = join(root, "letsencrypt", "live");
  const mapPath = join(root, "nginx", "conf.d", "portal-preview-ports.map");
  const nginxAvailableDir = join(root, "nginx", "sites-available");
  const nginxEnabledDir = join(root, "nginx", "sites-enabled");
  const statePath = join(root, "state.json");
  const acmeWebroot = join(root, "acme");
  const dataDir = join(root, "data");
  mkdirSync(nginxAvailableDir, { recursive: true });
  mkdirSync(nginxEnabledDir, { recursive: true });
  mkdirSync(dataDir, { recursive: true });
  const calls: string[][] = [];
  const runner = makeRunner(calls, certBaseDir, options);
  const routerOptions: RouterOptions = {
    appUuid: "app-uuid",
    domain: "servicetest.richard-fischer.de",
    mainHost: "servicetest.richard-fischer.de",
    mapPath,
    mainMapPath: join(root, "nginx", "conf.d", "portal-main-port.map"),
    nginxAvailableDir,
    nginxEnabledDir,
    certBaseDir,
    certbot: "/usr/bin/certbot",
    acmeWebroot,
    statePath,
    dataDirs: [{ directory: dataDir, prefix: "db-pr-" }],
    now: 1_000_000,
    certCleanupMinutes: 15,
    dataCleanupMinutes: 60,
    runner,
    nginxReloadCommand: ["systemctl", "reload", "nginx"],
  };
  return { root, certBaseDir, mapPath, mainMapPath: join(root, "nginx", "conf.d", "portal-main-port.map"), nginxAvailableDir, nginxEnabledDir, statePath, dataDir, calls, routerOptions };
}

describe("preview router", () => {
  test("issues a certificate, writes the map and the TLS config", () => {
    const ctx = setup({ prs: [{ pr: 7, port: 32770 }] });
    const result = reconcile(ctx.routerOptions);

    expect(result.errors).toEqual([]);
    expect(result.issued).toEqual(["pr-7.servicetest.richard-fischer.de"]);
    expect(readFileSync(ctx.mapPath, "utf8")).toBe(
      "pr-7.servicetest.richard-fischer.de 32770;\n",
    );
    const config = readFileSync(join(ctx.nginxAvailableDir, "preview-7"), "utf8");
    expect(config).toContain("server_name pr-7.servicetest.richard-fischer.de;");
    expect(config).toContain(`${ctx.certBaseDir}/pr-7.servicetest.richard-fischer.de/fullchain.pem`);
    expect(existsSync(join(ctx.nginxEnabledDir, "preview-7"))).toBe(true);
    expect(ctx.calls.some((call) => (call[0] ?? "").endsWith("certbot") && call[1] === "certonly")).toBe(true);
    expect(ctx.calls.some((call) => call[0] === "nginx" && call[1] === "-t")).toBe(true);
    expect(
      ctx.calls.some(
        (call) => call[0] === "systemctl" && call[1] === "reload" && call[2] === "nginx",
      ),
    ).toBe(true);
    expect(result.active).toEqual({ "7": 32770 });
    rmSync(ctx.root, { recursive: true, force: true });
  });

  test("does not reissue an existing certificate", () => {
    const ctx = setup({ prs: [{ pr: 8, port: 32771 }] });
    const certDir = join(ctx.certBaseDir, "pr-8.servicetest.richard-fischer.de");
    mkdirSync(certDir, { recursive: true });
    writeFileSync(join(certDir, "fullchain.pem"), "cert");
    writeFileSync(join(certDir, "privkey.pem"), "key");

    const result = reconcile(ctx.routerOptions);
    expect(result.errors).toEqual([]);
    expect(result.issued).toEqual(["pr-8.servicetest.richard-fischer.de"]);
    expect(ctx.calls.some((call) => (call[0] ?? "").endsWith("certbot") && call[1] === "certonly")).toBe(false);
    rmSync(ctx.root, { recursive: true, force: true });
  });

  test("removes stale preview certificates and routes", () => {
    const ctx = setup({ prs: [] });
    const certName = "pr-9.servicetest.richard-fischer.de";
    const certDir = join(ctx.certBaseDir, certName);
    mkdirSync(certDir, { recursive: true });
    writeFileSync(join(certDir, "fullchain.pem"), "cert");
    writeFileSync(join(certDir, "privkey.pem"), "key");
    mkdirSync(ctx.nginxAvailableDir, { recursive: true });
    writeFileSync(join(ctx.nginxAvailableDir, "preview-9"), "old");
    symlinkSync(join(ctx.nginxAvailableDir, "preview-9"), join(ctx.nginxEnabledDir, "preview-9"));
    writeFileSync(
      ctx.statePath,
      JSON.stringify({
        previews: {
          "9": {
            port: 32772,
            certName,
            lastSeen: ctx.routerOptions.now - 3600,
            certIssued: true,
          },
        },
      }),
    );

    const result = reconcile(ctx.routerOptions);
    expect(result.errors).toEqual([]);
    expect(result.deleted).toEqual([certName]);
    expect(existsSync(join(ctx.nginxAvailableDir, "preview-9"))).toBe(false);
    expect(
      ctx.calls.some(
        (call) => (call[0] ?? "").endsWith("certbot") && call[1] === "delete" && call.includes(certName),
      ),
    ).toBe(true);
    expect(JSON.parse(readFileSync(ctx.statePath, "utf8")).previews).toEqual({});
    rmSync(ctx.root, { recursive: true, force: true });
  });

  test("does not publish TLS when certbot fails", () => {
    const ctx = setup({ prs: [{ pr: 10, port: 32773 }], certbotStatus: 1 });
    const result = reconcile(ctx.routerOptions);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(existsSync(join(ctx.nginxAvailableDir, "preview-10"))).toBe(false);
    rmSync(ctx.root, { recursive: true, force: true });
  });

  test("maps the main TEST app to its random host port", () => {
    const ctx = setup({ prs: [], mainPort: 32799 });
    const result = reconcile(ctx.routerOptions);
    expect(result.errors).toEqual([]);
    expect(readFileSync(ctx.mainMapPath, "utf8")).toBe(
      "servicetest.richard-fischer.de 32799;\n",
    );
    rmSync(ctx.root, { recursive: true, force: true });
  });

  test("renders an empty map for no previews", () => {
    expect(renderMap(new Map(), "servicetest.richard-fischer.de")).toBe("");
  });
});
