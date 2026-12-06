import type { GiteaClientLike } from "../clients/gitea.ts";
import type { CoolifyClientLike } from "../clients/coolify.ts";
import type { Plan } from "../desired/plan.ts";
import type { DesiredState } from "../desired/state.ts";
import { applyGiteaCoolify } from "../integrations/gitea-coolify.ts";
import type { GiteaCoolifyResult } from "../integrations/gitea-coolify.ts";

export interface ApplyLogger {
  info(message: string): void;
  warn(message: string): void;
}

export const consoleLogger: ApplyLogger = {
  info: (message) => console.log(`  ${message}`),
  warn: (message) => console.warn(`  WARN ${message}`),
};

export interface KumaApplier {
  apply(desired: DesiredState["kuma"]): Promise<Record<string, unknown>>;
}

export interface SentryApplier {
  apply(desired: DesiredState["sentry"]): Promise<Record<string, unknown>>;
}

export interface ApplyContext {
  desired: DesiredState;
  gitea: GiteaClientLike;
  coolify: CoolifyClientLike;
  stateDir: string;
  generateWebhookSecret: () => string;
  kuma?: KumaApplier;
  sentry?: SentryApplier;
  logger?: ApplyLogger;
}

export interface ApplyResult {
  applied: string[];
  warnings: string[];
  giteaCoolify?: GiteaCoolifyResult;
  kuma?: Record<string, unknown>;
  sentry?: Record<string, unknown>;
}

export async function applyPlan(plan: Plan, context: ApplyContext): Promise<ApplyResult> {
  const logger = context.logger ?? consoleLogger;
  const result: ApplyResult = { applied: [], warnings: [] };

  const infrastructureActions = plan.actions.filter(
    (action) => action.system === "gitea" || action.system === "coolify",
  );
  if (infrastructureActions.length > 0) {
    logger.info("Gitea ↔ Coolify");
    result.giteaCoolify = await applyGiteaCoolify(context.desired, {
      gitea: context.gitea,
      coolify: context.coolify,
      stateDir: context.stateDir,
      generateWebhookSecret: context.generateWebhookSecret,
    });
    result.applied.push(...infrastructureActions.map((action) => action.id));
    const summary = result.giteaCoolify;
    logger.info(
      `project ${summary.projectCreated ? "created" : "ok"}, ` +
        `oauth ${summary.oauthCreated ? "created" : "ok"}, ` +
        `source ${summary.sourceCreated ? "created" : "ok"}, ` +
        `webhooks user=${summary.userWebhookCreated ? "created" : "ok"} orgs=${summary.orgWebhooks.length}, ` +
        `repo ${summary.repoCreated ? "created" : "ok"}`,
    );
  }

  const kumaActions = plan.actions.filter((action) => action.kind === "kuma.apply");
  if (kumaActions.length > 0) {
    if (context.kuma) {
      logger.info("Uptime Kuma");
      result.kuma = await context.kuma.apply(context.desired.kuma);
      result.applied.push(...kumaActions.map((action) => action.id));
    } else {
      result.warnings.push("Uptime Kuma applier not configured – monitors were not applied");
      logger.warn(result.warnings.at(-1)!);
    }
  }

  const sentryActions = plan.actions.filter((action) => action.system === "sentry");
  if (sentryActions.length > 0) {
    if (context.sentry) {
      logger.info("Sentry");
      result.sentry = await context.sentry.apply(context.desired.sentry);
      result.applied.push(...sentryActions.map((action) => action.id));
    } else {
      result.warnings.push("Sentry applier not configured – project/DSN were not applied");
      logger.warn(result.warnings.at(-1)!);
    }
  }

  return result;
}
