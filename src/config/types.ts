/**
 * The complete, typed configuration model.
 *
 * Secrets are part of the runtime configuration but are never serialised. They live only in the
 * environment file on the server (mode 0600) or in the process environment.
 */
export type EnvironmentName = "dev" | "prod";

export interface MailConfig {
  host: string;
  port: number;
  /** none = plain SMTP, starttls = upgrade, tls = implicit TLS */
  tls: "none" | "starttls" | "tls";
  verifyTls: boolean;
  /** SMTP login, usually the full mail address. Empty means an unauthenticated relay. */
  user: string;
  password: string;
  from: string;
  fromName: string;
  alertTo: string[];
}

export interface StackConfig {
  environment: EnvironmentName;
  /** The server that is allowed to trigger deployments. Always "dev". */
  deployOrigin: EnvironmentName;
  /** Public DNS suffix, e.g. platform.example.com. */
  publicDomain: string;
  publicScheme: "https" | "http";
  serverIp: string;
  timezone: string;
  dataDir: string;
  dockerAddressPoolBase: string;
  dockerAddressPoolSize: number;

  gitea: {
    image: string;
    httpPort: number;
    sshPort: number;
    appName: string;
    adminUser: string;
    adminEmail: string;
    adminPassword: string;
    disableRegistration: boolean;
    requireSignin: boolean;
    defaultBranch: string;
    testRepo: string;
    webhookOrgs: string;
  };

  coolify: {
    image: string;
    port: number;
    autoUpdate: boolean;
    rootUsername: string;
    rootEmail: string;
    rootPassword: string;
    apiToken: string;
  };

  kuma: {
    image: string;
    port: number;
    adminUser: string;
    adminPassword: string;
    intervalSeconds: number;
    /**
     * Additional HTTP targets for this Kuma instance, as "Name=URL" entries. Used to monitor
     * another environment from the same Kuma, e.g. the PROD portal from TEST.
     */
    extraMonitorUrls: string[];
  };

  sentry: {
    /** When false, Sentry is neither deployed nor verified. */
    enabled: boolean;
    image: string;
    port: number;
    home: string;
    adminEmail: string;
    adminPassword: string;
    apiToken: string;
    organization: string;
    project: string;
    team: string;
    /** Public DSN is written back by the provisioning run; empty before first apply. */
    dsn: string;
  };

  mail: MailConfig;

  backup: {
    dir: string;
    keep: number;
    remote: string;
  };

  /** Only set in the DEV configuration: how to reach the PROD server. */
  prodTarget: {
    sshHost: string;
    sshUser: string;
    sshPort: number;
    deployPath: string;
  };

  /** Only set in the PROD configuration: the path this bundle is deployed to. */
  deployPath: string;

  /** Raw file the configuration was loaded from (never contains secret values in logs). */
  sourceFile: string;
}

export interface ConfigError {
  variable: string;
  message: string;
}

export interface ValidationOptions {
  /** Example files intentionally contain placeholders; skip secret-strength checks. */
  allowPlaceholders?: boolean;
  /** Skip DNS/domain checks for local tests. */
  allowInvalidDomain?: boolean;
}
