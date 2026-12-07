import { bool, int, list, str } from "./env.ts";
import type { ConfigError, EnvironmentName, StackConfig, ValidationOptions } from "./types.ts";

const VARIABLES = [
  "ENVIRONMENT",
  "DEPLOY_ORIGIN",
  "PUBLIC_DOMAIN",
  "PUBLIC_SCHEME",
  "SERVER_IP",
  "TIMEZONE",
  "DATA_DIR",
  "DOCKER_ADDRESS_POOL_BASE",
  "DOCKER_ADDRESS_POOL_SIZE",
  "GITEA_IMAGE",
  "GITEA_HTTP_PORT",
  "GITEA_SSH_PORT",
  "GITEA_APP_NAME",
  "GITEA_ADMIN_USER",
  "GITEA_ADMIN_EMAIL",
  "GITEA_ADMIN_PASSWORD",
  "GITEA_DISABLE_REGISTRATION",
  "GITEA_REQUIRE_SIGNIN",
  "GITEA_DEFAULT_BRANCH",
  "GITEA_TEST_REPO",
  "GITEA_WEBHOOK_ORGS",
  "COOLIFY_IMAGE",
  "COOLIFY_PORT",
  "COOLIFY_AUTOUPDATE",
  "COOLIFY_ROOT_USERNAME",
  "COOLIFY_ROOT_EMAIL",
  "COOLIFY_ROOT_PASSWORD",
  "COOLIFY_API_TOKEN",
  "KUMA_IMAGE",
  "KUMA_PORT",
  "KUMA_ADMIN_USER",
  "KUMA_ADMIN_PASSWORD",
  "KUMA_INTERVAL",
  "KUMA_EXTRA_URLS",
  "SENTRY_ENABLED",
  "SENTRY_IMAGE",
  "SENTRY_PORT",
  "SENTRY_ADMIN_EMAIL",
  "SENTRY_ADMIN_PASSWORD",
  "SENTRY_API_TOKEN",
  "SENTRY_ORGANIZATION",
  "SENTRY_PROJECT",
  "SENTRY_TEAM",
  "SENTRY_HOME",
  "SENTRY_DSN",
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_TLS",
  "SMTP_TLS_VERIFY",
  "SMTP_USER",
  "SMTP_PASSWORD",
  "SMTP_FROM",
  "SMTP_FROM_NAME",
  "MAIL_ALERT_TO",
  "BACKUP_DIR",
  "BACKUP_KEEP",
  "BACKUP_REMOTE",
  "PROD_SSH_HOST",
  "PROD_SSH_USER",
  "PROD_SSH_PORT",
  "PROD_DEPLOY_PATH",
  "DEPLOY_PATH",
] as const;

export function toStackConfig(
  env: Record<string, string>,
  sourceFile: string,
): StackConfig {
  const environment = str(env, "ENVIRONMENT", "dev") as EnvironmentName;
  return {
    environment,
    deployOrigin: str(env, "DEPLOY_ORIGIN", "dev") as EnvironmentName,
    publicDomain: str(env, "PUBLIC_DOMAIN", "platform.example.com"),
    publicScheme: str(env, "PUBLIC_SCHEME", "https") === "http" ? "http" : "https",
    serverIp: str(env, "SERVER_IP"),
    timezone: str(env, "TIMEZONE", "UTC"),
    dataDir: str(env, "DATA_DIR", "/data"),
    dockerAddressPoolBase: str(env, "DOCKER_ADDRESS_POOL_BASE", "172.20.0.0/14"),
    dockerAddressPoolSize: int(env, "DOCKER_ADDRESS_POOL_SIZE", 24),
    gitea: {
      image: str(env, "GITEA_IMAGE", "gitea/gitea:1.24"),
      httpPort: int(env, "GITEA_HTTP_PORT", 3000),
      sshPort: int(env, "GITEA_SSH_PORT", 2222),
      appName: str(env, "GITEA_APP_NAME", "Gitea"),
      adminUser: str(env, "GITEA_ADMIN_USER", "platform-admin"),
      adminEmail: str(env, "GITEA_ADMIN_EMAIL"),
      adminPassword: str(env, "GITEA_ADMIN_PASSWORD"),
      disableRegistration: bool(env, "GITEA_DISABLE_REGISTRATION", true),
      requireSignin: bool(env, "GITEA_REQUIRE_SIGNIN", true),
      defaultBranch: str(env, "GITEA_DEFAULT_BRANCH", "main"),
      testRepo: str(env, "GITEA_TEST_REPO", "platform-smoke"),
      webhookOrgs: str(env, "GITEA_WEBHOOK_ORGS", "all"),
    },
    coolify: {
      image: str(env, "COOLIFY_IMAGE", "ghcr.io/coollabsio/coolify:4.5.2"),
      port: int(env, "COOLIFY_PORT", 8000),
      autoUpdate: bool(env, "COOLIFY_AUTOUPDATE", false),
      rootUsername: str(env, "COOLIFY_ROOT_USERNAME", "admin"),
      rootEmail: str(env, "COOLIFY_ROOT_EMAIL"),
      rootPassword: str(env, "COOLIFY_ROOT_PASSWORD"),
      apiToken: str(env, "COOLIFY_API_TOKEN"),
    },
    kuma: {
      image: str(env, "KUMA_IMAGE", "louislam/uptime-kuma:2"),
      port: int(env, "KUMA_PORT", 3001),
      adminUser: str(env, "KUMA_ADMIN_USER", "admin"),
      adminPassword: str(env, "KUMA_ADMIN_PASSWORD"),
      intervalSeconds: int(env, "KUMA_INTERVAL", 60),
      extraMonitorUrls: list(env, "KUMA_EXTRA_URLS"),
    },
    sentry: {
      enabled: bool(env, "SENTRY_ENABLED", true),
      image: str(env, "SENTRY_IMAGE", "getsentry/sentry:24.12.0"),
      port: int(env, "SENTRY_PORT", 9000),
      home: str(env, "SENTRY_HOME", "/opt/sentry-self-hosted"),
      adminEmail: str(env, "SENTRY_ADMIN_EMAIL"),
      adminPassword: str(env, "SENTRY_ADMIN_PASSWORD"),
      apiToken: str(env, "SENTRY_API_TOKEN"),
      organization: str(env, "SENTRY_ORGANIZATION", "platform"),
      project: str(env, "SENTRY_PROJECT", "applications"),
      team: str(env, "SENTRY_TEAM", "platform"),
      dsn: str(env, "SENTRY_DSN"),
    },
    mail: {
      host: str(env, "SMTP_HOST"),
      port: int(env, "SMTP_PORT", 25),
      tls: (str(env, "SMTP_TLS", "none") as StackConfig["mail"]["tls"]) ?? "none",
      verifyTls: bool(env, "SMTP_TLS_VERIFY", true),
      user: str(env, "SMTP_USER"),
      password: str(env, "SMTP_PASSWORD"),
      from: str(env, "SMTP_FROM"),
      fromName: str(env, "SMTP_FROM_NAME", "Platform"),
      alertTo: list(env, "MAIL_ALERT_TO"),
    },
    backup: {
      dir: str(env, "BACKUP_DIR", "/var/backups/platform"),
      keep: int(env, "BACKUP_KEEP", 7),
      remote: str(env, "BACKUP_REMOTE"),
    },
    prodTarget: {
      sshHost: str(env, "PROD_SSH_HOST"),
      sshUser: str(env, "PROD_SSH_USER", "deploy"),
      sshPort: int(env, "PROD_SSH_PORT", 22),
      deployPath: str(env, "PROD_DEPLOY_PATH", "/opt/platform"),
    },
    deployPath: str(env, "DEPLOY_PATH", "/opt/platform"),
    sourceFile,
  };
}

const DOMAIN_RE = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;
const IPV4_RE = /^(\d{1,3}\.){3}\d{1,3}$/;
const STRONG_PASSWORD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,}$/;
const EMAIL_RE = /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/;
const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validateConfig(
  config: StackConfig,
  options: ValidationOptions = {},
): ConfigError[] {
  const errors: ConfigError[] = [];
  const add = (variable: string, message: string) => errors.push({ variable, message });

  if (config.environment !== "dev" && config.environment !== "prod") {
    add("ENVIRONMENT", `must be 'dev' or 'prod' (is '${config.environment}')`);
  }
  if (config.deployOrigin !== "dev") {
    add("DEPLOY_ORIGIN", "deployments may only originate from the DEV server ('dev')");
  }
  if (!IPV4_RE.test(config.serverIp)) add("SERVER_IP", "must be an IPv4 address");
  if (!options.allowInvalidDomain && !DOMAIN_RE.test(config.publicDomain)) {
    add("PUBLIC_DOMAIN", "must be a lowercase DNS name without scheme or path");
  }
  if (!/^\/[A-Za-z0-9._/-]+$/.test(config.dataDir)) {
    add("DATA_DIR", "must be an absolute path without spaces");
  }
  if (!/^(\d{1,3}\.){3}\d{1,3}\/\d{1,2}$/.test(config.dockerAddressPoolBase)) {
    add("DOCKER_ADDRESS_POOL_BASE", "must look like 172.20.0.0/14");
  }
  if (!Number.isInteger(config.dockerAddressPoolSize) || config.dockerAddressPoolSize < 16) {
    add("DOCKER_ADDRESS_POOL_SIZE", "must be an integer >= 16");
  }

  const ports: Array<[string, number]> = [
    ["GITEA_HTTP_PORT", config.gitea.httpPort],
    ["GITEA_SSH_PORT", config.gitea.sshPort],
    ["COOLIFY_PORT", config.coolify.port],
    ["KUMA_PORT", config.kuma.port],
    ...(config.sentry.enabled
      ? [["SENTRY_PORT", config.sentry.port] as [string, number]]
      : []),
  ];
  const seen = new Map<number, string>();
  for (const [name, port] of ports) {
    if (!Number.isInteger(port) || port < 1 || port > 65535) add(name, "must be a port number");
    const previous = seen.get(port);
    if (previous) add(name, `port ${port} is already used by ${previous}`);
    seen.set(port, name);
  }
  for (const reserved of [80, 443, 8080]) {
    const owner = seen.get(reserved);
    if (owner) add(owner, `port ${reserved} is reserved for the Coolify proxy`);
  }

  if (!EMAIL_RE.test(config.gitea.adminEmail)) add("GITEA_ADMIN_EMAIL", "must be an email address");
  if (config.gitea.adminUser === "admin") add("GITEA_ADMIN_USER", "'admin' is reserved in Gitea");
  if (!EMAIL_RE.test(config.coolify.rootEmail)) add("COOLIFY_ROOT_EMAIL", "must be an email address");
  if (config.sentry.enabled && !EMAIL_RE.test(config.sentry.adminEmail)) {
    add("SENTRY_ADMIN_EMAIL", "must be an email address");
  }
  if (!Number.isInteger(config.kuma.intervalSeconds) || config.kuma.intervalSeconds < 20) {
    add("KUMA_INTERVAL", "must be an integer >= 20");
  }
  for (const entry of config.kuma.extraMonitorUrls) {
    const separator = entry.indexOf("=");
    const url = (separator >= 0 ? entry.slice(separator + 1) : entry).trim();
    if (!/^https?:\/\/[^\s]+$/.test(url)) {
      add("KUMA_EXTRA_URLS", `invalid URL '${url}' (expected Name=https://host/path)`);
    }
  }
  if (!Number.isInteger(config.backup.keep) || config.backup.keep < 0) {
    add("BACKUP_KEEP", "must be an integer >= 0");
  }
  if (config.backup.dir.startsWith(config.dataDir)) {
    add("BACKUP_DIR", "must not be inside DATA_DIR");
  }

  if (!options.allowPlaceholders) {
    checkSecret(add, "GITEA_ADMIN_PASSWORD", config.gitea.adminPassword);
    checkSecret(add, "COOLIFY_ROOT_PASSWORD", config.coolify.rootPassword);
    checkSecret(add, "KUMA_ADMIN_PASSWORD", config.kuma.adminPassword);
    if (config.sentry.enabled) {
      checkSecret(add, "SENTRY_ADMIN_PASSWORD", config.sentry.adminPassword);
    }
    // API tokens are optional here: the first run creates them and writes them back to the
    // server-side environment. The apply step verifies their presence before using them.
  }

  if (config.mail.host) {
    if (!EMAIL_RE.test(config.mail.from)) add("SMTP_FROM", "required when SMTP_HOST is set");
    if (config.mail.user && !config.mail.password) {
      add("SMTP_PASSWORD", "required when SMTP_USER is set");
    }
    if (!config.mail.user && config.mail.password) {
      add("SMTP_USER", "required when SMTP_PASSWORD is set");
    }
    if (config.mail.alertTo.some((mail) => !EMAIL_RE.test(mail))) {
      add("MAIL_ALERT_TO", "contains an invalid email address");
    }
  } else if (config.mail.alertTo.length > 0) {
    add("MAIL_ALERT_TO", "requires SMTP_HOST (mail is off without a relay)");
  }
  if (!["none", "starttls", "tls"].includes(config.mail.tls)) {
    add("SMTP_TLS", "must be none, starttls or tls");
  }
  if (config.environment === "dev") {
    if (!options.allowPlaceholders && !config.prodTarget.sshHost) {
      add("PROD_SSH_HOST", "required on DEV to deploy PROD");
    }
    if (!/^[A-Za-z0-9._/-]+$/.test(config.prodTarget.deployPath)) {
      add("PROD_DEPLOY_PATH", "must be an absolute path without spaces");
    }
  }
  if (config.environment === "prod" && config.deployOrigin !== "dev") {
    add("DEPLOY_ORIGIN", "PROD must be deployed from DEV");
  }
  if (
    config.sentry.enabled &&
    config.sentry.organization &&
    !/^[a-z0-9-]+$/.test(config.sentry.organization)
  ) {
    add("SENTRY_ORGANIZATION", "must be lowercase letters, digits and '-'");
  }

  return errors;
}

function checkSecret(
  add: (variable: string, message: string) => void,
  variable: string,
  value: string,
): void {
  if (!value) {
    add(variable, "required");
    return;
  }
  if (!STRONG_PASSWORD_RE.test(value) || value.includes("'")) {
    add(variable, "needs >= 12 chars, upper + lower case, a digit and a symbol (no ')");
  }
}

/** Names of variables that must never be printed. */
export const SECRET_VARIABLES = new Set<string>([
  "GITEA_ADMIN_PASSWORD",
  "COOLIFY_ROOT_PASSWORD",
  "COOLIFY_API_TOKEN",
  "KUMA_ADMIN_PASSWORD",
  "SENTRY_ADMIN_PASSWORD",
  "SENTRY_API_TOKEN",
  "SMTP_PASSWORD",
  "PROD_SSH_KEY",
]);

export { VARIABLES as CONFIG_VARIABLES, GUID_RE };
