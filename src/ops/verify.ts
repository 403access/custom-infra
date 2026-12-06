import type { Endpoints } from "../config/urls.ts";
import type { DesiredState } from "../desired/state.ts";

export type CheckSeverity = "error" | "warning";

export interface CheckDescriptor {
  name: string;
  system: "gitea" | "coolify" | "kuma" | "sentry" | "platform";
  url?: string;
  severity: CheckSeverity;
  description: string;
}

export interface CheckResult extends CheckDescriptor {
  ok: boolean;
  status?: number;
  ms?: number;
  detail?: string;
}

export interface VerifyReport {
  environment: string;
  ok: boolean;
  checks: CheckResult[];
  summary: { total: number; passed: number; failed: number; warnings: number };
}

export function healthChecks(endpoints: Endpoints): CheckDescriptor[] {
  return [
    {
      name: "gitea-health",
      system: "gitea",
      url: endpoints.giteaHealth,
      severity: "error",
      description: "Gitea answers /api/healthz",
    },
    {
      name: "coolify-health",
      system: "coolify",
      url: endpoints.coolifyHealth,
      severity: "error",
      description: "Coolify answers /api/health",
    },
    {
      name: "kuma-health",
      system: "kuma",
      url: endpoints.kumaHealth,
      severity: "error",
      description: "Uptime Kuma answers /",
    },
    {
      name: "sentry-health",
      system: "sentry",
      url: endpoints.sentryHealth,
      severity: "error",
      description: "Sentry answers /_health/",
    },
  ];
}

export function requiredCrossChecks(desired: DesiredState): CheckDescriptor[] {
  return [
    {
      name: "gitea-oauth-app",
      system: "gitea",
      severity: "warning",
      description: `OAuth app '${desired.gitea.oauthApp.name}' exists with the Coolify redirect URI`,
    },
    {
      name: "gitea-webhook",
      system: "gitea",
      severity: "error",
      description: `Webhook to ${desired.coolify.webhookUrl} exists`,
    },
    {
      name: "coolify-source-state",
      system: "coolify",
      severity: "warning",
      description: "Coolify Gitea source was provisioned and its state is present",
    },
    {
      name: "sentry-project",
      system: "sentry",
      severity: "warning",
      description: `Sentry project '${desired.sentry.organization}/${desired.sentry.project}' is reachable`,
    },
  ];
}

export function summarize(environment: string, checks: CheckResult[]): VerifyReport {
  const failed = checks.filter((check) => !check.ok && check.severity === "error").length;
  const warnings = checks.filter((check) => !check.ok && check.severity === "warning").length;
  return {
    environment,
    ok: failed === 0,
    checks,
    summary: {
      total: checks.length,
      passed: checks.filter((check) => check.ok).length,
      failed,
      warnings,
    },
  };
}

export function healthResult(
  descriptor: CheckDescriptor,
  result: { ok: boolean; status?: number; ms?: number; detail?: string },
): CheckResult {
  return {
    ...descriptor,
    ok: result.ok,
    ...(result.status === undefined ? {} : { status: result.status }),
    ...(result.ms === undefined ? {} : { ms: result.ms }),
    ...(result.detail === undefined ? {} : { detail: result.detail }),
  };
}
