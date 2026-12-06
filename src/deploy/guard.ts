/**
 * Deployment guards. These are pure functions so the safety rules can be tested without a server.
 *
 * The important invariant: a PROD-only host may never start PROD by itself. Production changes
 * originate on the DEV server. The remote flag is set by the DEV->PROD SSH call and carries a
 * proof string that the caller is DEV.
 */
export type SetupMode = "dev" | "prod" | "all";
export type HostRole = "dev" | "prod" | "unknown";

export interface GuardContext {
  mode: SetupMode;
  /** true when setup.sh runs inside the SSH command started by DEV. */
  remote: boolean;
  /** Set by the SSH caller; must be "dev" for remote PROD runs. */
  remoteOrigin?: string;
  hasDevConfig: boolean;
  hasProdConfig: boolean;
  prodSshHost?: string;
  deployOrigin?: string;
}

export class GuardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GuardError";
  }
}

export function hostRole(context: Pick<GuardContext, "hasDevConfig" | "hasProdConfig">): HostRole {
  if (context.hasDevConfig) return "dev";
  if (context.hasProdConfig) return "prod";
  return "unknown";
}

export function assertSetupAllowed(context: GuardContext): void {
  const role = hostRole(context);
  if (context.deployOrigin && context.deployOrigin !== "dev") {
    throw new GuardError("DEPLOY_ORIGIN must be 'dev'; production may only be deployed from DEV");
  }

  if (context.mode === "all") {
    if (role !== "dev") throw new GuardError("--env all must run on the DEV server");
    if (!context.hasProdConfig) throw new GuardError("--env all needs config/environments/prod.env on DEV");
    if (!context.prodSshHost) throw new GuardError("--env all needs PROD_SSH_HOST on DEV");
    return;
  }

  if (context.mode === "dev") {
    if (role === "prod") throw new GuardError("refusing to apply the DEV environment on a PROD-only host");
    if (!context.hasDevConfig) throw new GuardError("config/environments/dev.env is missing");
    return;
  }

  // mode === "prod"
  if (context.remote) {
    if (context.remoteOrigin !== "dev") {
      throw new GuardError("remote PROD setup must be triggered by DEV (PLATFORM_REMOTE_ORIGIN=dev)");
    }
    if (!context.hasProdConfig) throw new GuardError("config/environments/prod.env is missing on PROD");
    return;
  }

  if (role === "prod") {
    throw new GuardError(
      "PROD cannot provision itself. Run `bash deploy/setup.sh --env prod` on the DEV server.",
    );
  }
  if (!context.hasDevConfig) throw new GuardError("DEV configuration missing – cannot reach PROD");
  if (!context.hasProdConfig) throw new GuardError("config/environments/prod.env is missing on DEV");
  if (!context.prodSshHost) throw new GuardError("PROD_SSH_HOST is required on DEV");
}

export interface RemoteDeployPlan {
  ssh: string[];
  tar: string[];
  remoteCommand: string;
}

export function buildRemoteDeployPlan(options: {
  rootDir: string;
  sshHost: string;
  sshUser: string;
  sshPort: number;
  deployPath: string;
}): RemoteDeployPlan {
  const { rootDir, sshHost, sshUser, sshPort, deployPath } = options;
  return {
    ssh: [
      "ssh",
      "-p",
      String(sshPort),
      "-o",
      "BatchMode=yes",
      "-o",
      "StrictHostKeyChecking=accept-new",
      `${sshUser}@${sshHost}`,
    ],
    tar: [
      "tar",
      "-C",
      rootDir,
      "-czf",
      "-",
      "--exclude=.git",
      "--exclude=node_modules",
      "--exclude=docs-site/node_modules",
      "--exclude=docs-site/build",
      "--exclude=docs-site/.docusaurus",
      "--exclude=config/environments/dev.env",
      ".",
    ],
    remoteCommand:
      `mkdir -p '${deployPath}' && tar -xzf - -C '${deployPath}' && ` +
      `cd '${deployPath}' && sudo PLATFORM_ENV=prod PLATFORM_REMOTE_ORIGIN=dev ` +
      `bash deploy/setup.sh --env prod --remote`,
  };
}
