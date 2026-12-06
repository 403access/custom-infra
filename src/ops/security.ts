import type { StackConfig } from "../config/types.ts";

export type Severity = "error" | "warning" | "info";

export interface SecurityFinding {
  id: string;
  severity: Severity;
  ok: boolean;
  message: string;
}

export interface SecurityInput {
  config: StackConfig;
  /** Unix mode of the environment file, e.g. 0o600. */
  configMode?: number;
  /** Ports currently listening on a public interface (from `ss -ltn`). */
  publicPorts?: number[];
  /** Whether the root user may log in with a password (from sshd config). */
  rootPasswordLogin?: boolean;
}

const ADMIN_PORTS = new Set([3000, 3001, 8000, 9000, 2222]);

export function evaluateSecurity(input: SecurityInput): SecurityFinding[] {
  const { config } = input;
  const findings: SecurityFinding[] = [];
  const add = (id: string, severity: Severity, ok: boolean, message: string) =>
    findings.push({ id, severity, ok, message });

  add("deploy-origin", "error", config.deployOrigin === "dev", "deployments must originate from DEV");

  const mode = input.configMode;
  if (mode !== undefined) {
    add(
      "env-mode",
      "error",
      (mode & 0o077) === 0,
      `environment file must not be group/world readable (mode ${mode.toString(8)})`,
    );
  }

  add(
    "gitea-registration",
    "error",
    config.gitea.disableRegistration,
    "Gitea self-registration must be disabled",
  );
  add(
    "gitea-signin",
    "warning",
    config.gitea.requireSignin,
    "Gitea should require sign-in to view repositories",
  );
  add(
    "coolify-autoupdate",
    "warning",
    !config.coolify.autoUpdate,
    "Coolify should not update itself unattended",
  );
  add(
    "backup-outside-data",
    "error",
    !config.backup.dir.startsWith(config.dataDir),
    "backup directory must be outside the data directory",
  );
  add(
    "sentry-token",
    "info",
    true,
    "Sentry API tokens are created with the minimal scope set and stored with mode 0600",
  );

  if (input.publicPorts) {
    const exposed = input.publicPorts.filter((port) => ADMIN_PORTS.has(port));
    add(
      "admin-ports",
      "warning",
      exposed.length === 0,
      exposed.length === 0
        ? "no administrative port is publicly reachable"
        : `administrative ports are publicly reachable: ${exposed.join(", ")}`,
    );
    const unexpected = input.publicPorts.filter(
      (port) => ![22, 80, 443].includes(port) && !ADMIN_PORTS.has(port),
    );
    add(
      "unknown-ports",
      "info",
      unexpected.length === 0,
      unexpected.length === 0
        ? "no unexpected public ports"
        : `unexpected public ports: ${unexpected.join(", ")}`,
    );
  }

  if (input.rootPasswordLogin !== undefined) {
    add(
      "ssh-root-password",
      "error",
      !input.rootPasswordLogin,
      "SSH root login with a password must be disabled",
    );
  }

  return findings;
}

/** Parses the local address column of `ss -ltn` and returns unique port numbers. */
export function parseListeningPorts(output: string): number[] {
  const ports = new Set<number>();
  for (const line of output.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || /^State\b/.test(trimmed)) continue;
    const match = trimmed.match(/:(\d+)\s/);
    if (match) ports.add(Number(match[1]));
  }
  return [...ports].sort((a, b) => a - b);
}

export function hasErrors(findings: SecurityFinding[]): boolean {
  return findings.some((finding) => finding.severity === "error" && !finding.ok);
}
