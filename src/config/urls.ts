import type { StackConfig } from "./types.ts";

/**
 * Every address used by a component. Keeping the derivation in one place avoids the classic
 * "works in the browser, fails in the container" class of bugs.
 *
 * Browser/public URLs use the public domain. Container-to-container URLs use Docker DNS.
 * Webhooks from Gitea to Coolify use the server IP because Gitea runs on the host network path
 * that always resolves, even when split DNS is not available to containers.
 */
export interface Endpoints {
  giteaPublic: string;
  giteaInternal: string;
  giteaHealth: string;
  coolifyPublic: string;
  coolifyInternal: string;
  coolifyHealth: string;
  kumaPublic: string;
  kumaInternal: string;
  kumaHealth: string;
  /**
   * Uptime Kuma runs in its own container, so 127.0.0.1 there is the Kuma container itself.
   * The host ports are reachable through the Docker host gateway (see extra_hosts in the
   * uptime-kuma compose file). These URLs are only valid from inside the Kuma container.
   */
  kumaHostGateway: string;
  giteaMonitor: string;
  coolifyMonitor: string;
  sentryMonitor: string;
  /** The portal is served on the apex domain, not on a service subdomain. */
  portalPublic: string;
  sentryPublic: string;
  sentryInternal: string;
  sentryHealth: string;
  giteaOAuthRedirect: string;
  giteaWebhook: string;
  coolifySourceApi: string;
  giteaContainerUrl: string;
  coolifyContainerUrl: string;
  sentryContainerUrl: string;
}

export function host(prefix: string, domain: string): string {
  return `${prefix}.${domain}`;
}

export function deriveEndpoints(config: StackConfig): Endpoints {
  const scheme = config.publicScheme;
  const domain = config.publicDomain;
  const giteaPublic = `${scheme}://gitea.${domain}`;
  const coolifyPublic = `${scheme}://coolify.${domain}`;
  const kumaPublic = `${scheme}://uptime.${domain}`;
  const sentryPublic = `${scheme}://sentry.${domain}`;
  const giteaInternal = `http://127.0.0.1:${config.gitea.httpPort}`;
  const coolifyInternal = `http://127.0.0.1:${config.coolify.port}`;
  const kumaInternal = `http://127.0.0.1:${config.kuma.port}`;
  const sentryInternal = `http://127.0.0.1:${config.sentry.port}`;
  // Monitors run inside the Uptime Kuma container. The Docker host gateway is the only stable
  // address for services published on the host; 127.0.0.1 would hit the Kuma container itself.
  const kumaHostGateway = "http://host.docker.internal";
  const giteaMonitor = `${kumaHostGateway}:${config.gitea.httpPort}`;
  const coolifyMonitor = `${kumaHostGateway}:${config.coolify.port}`;
  const sentryMonitor = `${kumaHostGateway}:${config.sentry.port}`;
  const portalPublic = `${scheme}://${domain}`;

  return {
    giteaPublic,
    giteaInternal,
    giteaHealth: `${giteaInternal}/api/healthz`,
    coolifyPublic,
    coolifyInternal,
    coolifyHealth: `${coolifyInternal}/api/health`,
    kumaPublic,
    kumaInternal,
    kumaHealth: `${kumaInternal}/`,
    kumaHostGateway,
    giteaMonitor,
    coolifyMonitor,
    sentryMonitor,
    portalPublic,
    sentryPublic,
    sentryInternal,
    sentryHealth: `${sentryInternal}/_health/`,
    giteaOAuthRedirect: `${coolifyPublic}/webhooks/source/gitea/redirect`,
    // Container-to-container path used for webhooks. Gitea and Coolify share the `coolify`
    // network, so this works without exposing Coolify's admin port to the internet.
    giteaWebhook: "http://coolify:8080/webhooks/source/gitea/events",
    coolifySourceApi: `http://gitea:3000/api/v1`,
    giteaContainerUrl: "http://gitea:3000",
    coolifyContainerUrl: "http://coolify:8080",
    sentryContainerUrl: "http://sentry:9000",
  };
}

/** Stable, redacted summary used in logs and tests. */
export function describeEndpoints(endpoints: Endpoints): Record<string, string> {
  return { ...endpoints };
}
