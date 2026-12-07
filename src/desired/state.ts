import { deriveEndpoints } from "../config/urls.ts";
import type { Endpoints } from "../config/urls.ts";
import type { StackConfig } from "../config/types.ts";

export interface GiteaWebhookDesired {
  /** "user" or an organisation name. */
  scope: string;
  name: string;
  url: string;
  events: string[];
  /** The secret is read from Coolify's Gitea source at apply time, never stored in the plan. */
  secretSource: "coolify-gitea-source";
}

export interface KumaMonitorDesired {
  name: string;
  type: "http" | "port";
  url?: string;
  hostname?: string;
  port?: number;
  interval: number;
  retryInterval: number;
}

export interface KumaNotificationDesired {
  name: string;
  type: "smtp";
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpIgnoreTLSError: boolean;
  smtpIgnoreSTARTTLS: boolean;
  smtpUsername: string;
  smtpPassword: string;
  smtpFrom: string;
  smtpTo: string;
}

export interface DesiredState {
  environment: StackConfig["environment"];
  endpoints: Endpoints;
  coolify: {
    projectName: string;
    sourceName: string;
    giteaHtmlUrl: string;
    giteaApiUrl: string;
    webhookUrl: string;
  };
  gitea: {
    oauthApp: { name: string; redirectUri: string };
    adminUser: string;
    testRepo: { owner: string; name: string; branch: string; private: boolean } | null;
    userWebhook: GiteaWebhookDesired;
    organisationSelection: "all" | string[];
  };
  kuma: {
    adminUser: string;
    monitors: KumaMonitorDesired[];
    notification: KumaNotificationDesired | null;
  };
  sentry: {
    organization: string;
    project: string;
    team: string;
    alertRule: { name: string; action: "email"; threshold: number };
  };
}

export const OAUTH_APP_NAME = "coolify";
export const COOLIFY_SOURCE_NAME = "Gitea (platform)";
export const COOLIFY_PROJECT_NAME = "Platform";

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

export function buildDesiredState(config: StackConfig): DesiredState {
  const endpoints = deriveEndpoints(config);
  const interval = config.kuma.intervalSeconds;
  const monitors: KumaMonitorDesired[] = [
    {
      name: "Gitea",
      type: "http",
      url: `${endpoints.giteaMonitor}/api/healthz`,
      interval,
      retryInterval: interval,
    },
    {
      name: "Coolify",
      type: "http",
      url: `${endpoints.coolifyMonitor}/api/health`,
      interval,
      retryInterval: interval,
    },
    {
      name: "Coolify realtime",
      type: "port",
      hostname: config.serverIp,
      port: 6001,
      interval,
      retryInterval: interval,
    },
    {
      name: `Portal ${config.environment === "prod" ? "PROD" : "TEST"}`,
      type: "http",
      url: `${endpoints.portalPublic}/`,
      interval,
      retryInterval: interval,
    },
  ];
  for (const entry of config.kuma.extraMonitorUrls) {
    const separator = entry.indexOf("=");
    const url = (separator >= 0 ? entry.slice(separator + 1) : entry).trim();
    const explicitName = separator >= 0 ? entry.slice(0, separator).trim() : "";
    const name = explicitName || `Portal ${hostnameOf(url)}`;
    monitors.push({ name, type: "http", url, interval, retryInterval: interval });
  }
  if (config.sentry.enabled) {
    monitors.push(
      {
        name: "Sentry",
        type: "http",
        url: `${endpoints.sentryMonitor}/_health/`,
        interval,
        retryInterval: interval,
      },
      {
        name: "Sentry login",
        type: "http",
        url: `${endpoints.sentryMonitor}/auth/login/`,
        interval,
        retryInterval: interval,
      },
    );
  }

  const notification: KumaNotificationDesired | null =
    config.mail.host && config.mail.from && config.mail.alertTo.length > 0
      ? {
          name: "Mail (platform)",
          type: "smtp",
          smtpHost: config.mail.host,
          smtpPort: config.mail.port,
          smtpSecure: config.mail.tls === "tls",
          smtpIgnoreTLSError: config.mail.tls === "none" || !config.mail.verifyTls,
          smtpIgnoreSTARTTLS: config.mail.tls === "none",
          smtpUsername: config.mail.user,
          smtpPassword: config.mail.password,
          smtpFrom: `${config.mail.fromName} <${config.mail.from}>`,
          smtpTo: config.mail.alertTo.join(","),
        }
      : null;

  const orgs =
    config.gitea.webhookOrgs.trim() === "all"
      ? ("all" as const)
      : config.gitea.webhookOrgs
          .split(",")
          .map((part) => part.trim())
          .filter(Boolean);

  return {
    environment: config.environment,
    endpoints,
    coolify: {
      projectName: COOLIFY_PROJECT_NAME,
      sourceName: COOLIFY_SOURCE_NAME,
      giteaHtmlUrl: endpoints.giteaContainerUrl,
      giteaApiUrl: endpoints.coolifySourceApi,
      webhookUrl: endpoints.giteaWebhook,
    },
    gitea: {
      oauthApp: {
        name: OAUTH_APP_NAME,
        redirectUri: endpoints.giteaOAuthRedirect,
      },
      adminUser: config.gitea.adminUser,
      testRepo: config.gitea.testRepo
        ? {
            owner: config.gitea.adminUser,
            name: config.gitea.testRepo,
            branch: config.gitea.defaultBranch,
            private: true,
          }
        : null,
      userWebhook: {
        scope: "user",
        name: "Coolify",
        url: endpoints.giteaWebhook,
        events: ["push", "pull_request"],
        secretSource: "coolify-gitea-source",
      },
      organisationSelection: orgs,
    },
    kuma: {
      adminUser: config.kuma.adminUser,
      monitors,
      notification,
    },
    sentry: {
      organization: config.sentry.organization,
      project: config.sentry.project,
      team: config.sentry.team,
      alertRule: { name: "New issue -> email", action: "email", threshold: 1 },
    },
  };
}
