import { buildDesiredState } from "./state.ts";
import type { DesiredState, GiteaWebhookDesired, KumaMonitorDesired, KumaNotificationDesired } from "./state.ts";
import type { StackConfig } from "../config/types.ts";

export type PlanAction =
  | {
      kind: "coolify.project.ensure";
      system: "coolify";
      id: string;
      name: string;
    }
  | {
      kind: "coolify.gitea-source.ensure";
      system: "coolify";
      id: string;
      name: string;
      giteaHtmlUrl: string;
      giteaApiUrl: string;
    }
  | {
      kind: "gitea.oauth.ensure";
      system: "gitea";
      id: string;
      name: string;
      redirectUri: string;
    }
  | {
      kind: "gitea.webhook.ensure";
      system: "gitea";
      id: string;
      webhook: GiteaWebhookDesired;
    }
  | {
      kind: "gitea.webhooks.orgs";
      system: "gitea";
      id: string;
      selection: "all" | string[];
      webhook: GiteaWebhookDesired;
    }
  | {
      kind: "gitea.repo.ensure";
      system: "gitea";
      id: string;
      owner: string;
      name: string;
      branch: string;
      private: boolean;
    }
  | {
      kind: "kuma.apply";
      system: "kuma";
      id: string;
      adminUser: string;
      monitors: KumaMonitorDesired[];
      notification: KumaNotificationDesired | null;
    }
  | {
      kind: "sentry.organization.ensure";
      system: "sentry";
      id: string;
      name: string;
    }
  | {
      kind: "sentry.project.ensure";
      system: "sentry";
      id: string;
      organization: string;
      name: string;
      team: string;
    }
  | {
      kind: "sentry.alert.ensure";
      system: "sentry";
      id: string;
      organization: string;
      project: string;
      team: string;
      name: string;
      threshold: number;
    };

export interface Plan {
  environment: StackConfig["environment"];
  actions: PlanAction[];
  summary: Record<string, number>;
}

export function buildPlan(config: StackConfig, desired: DesiredState = buildDesiredState(config)): Plan {
  const actions: PlanAction[] = [
    {
      kind: "coolify.project.ensure",
      system: "coolify",
      id: `coolify/project/${desired.coolify.projectName}`,
      name: desired.coolify.projectName,
    },
    {
      kind: "coolify.gitea-source.ensure",
      system: "coolify",
      id: `coolify/source/${desired.coolify.sourceName}`,
      name: desired.coolify.sourceName,
      giteaHtmlUrl: desired.coolify.giteaHtmlUrl,
      giteaApiUrl: desired.coolify.giteaApiUrl,
    },
    {
      kind: "gitea.oauth.ensure",
      system: "gitea",
      id: `gitea/oauth/${desired.gitea.oauthApp.name}`,
      name: desired.gitea.oauthApp.name,
      redirectUri: desired.gitea.oauthApp.redirectUri,
    },
    {
      kind: "gitea.webhook.ensure",
      system: "gitea",
      id: `gitea/webhook/${desired.gitea.userWebhook.scope}/${desired.gitea.userWebhook.name}`,
      webhook: desired.gitea.userWebhook,
    },
    {
      kind: "gitea.webhooks.orgs",
      system: "gitea",
      id: "gitea/webhook/orgs",
      selection: desired.gitea.organisationSelection,
      webhook: desired.gitea.userWebhook,
    },
  ];

  if (desired.gitea.testRepo) {
    actions.push({
      kind: "gitea.repo.ensure",
      system: "gitea",
      id: `gitea/repo/${desired.gitea.testRepo.owner}/${desired.gitea.testRepo.name}`,
      ...desired.gitea.testRepo,
    });
  }

  actions.push({
    kind: "kuma.apply",
    system: "kuma",
    id: "kuma/monitors",
    adminUser: desired.kuma.adminUser,
    monitors: desired.kuma.monitors,
    notification: desired.kuma.notification,
  });

  if (config.sentry.enabled) {
    actions.push(
      {
        kind: "sentry.organization.ensure",
        system: "sentry",
        id: `sentry/org/${desired.sentry.organization}`,
        name: desired.sentry.organization,
      },
      {
        kind: "sentry.project.ensure",
        system: "sentry",
        id: `sentry/project/${desired.sentry.organization}/${desired.sentry.project}`,
        organization: desired.sentry.organization,
        name: desired.sentry.project,
        team: desired.sentry.team,
      },
      {
        kind: "sentry.alert.ensure",
        system: "sentry",
        id: `sentry/alert/${desired.sentry.organization}/${desired.sentry.project}`,
        organization: desired.sentry.organization,
        project: desired.sentry.project,
        team: desired.sentry.team,
        name: desired.sentry.alertRule.name,
        threshold: desired.sentry.alertRule.threshold,
      },
    );
  }

  const summary: Record<string, number> = {};
  for (const action of actions) {
    summary[action.system] = (summary[action.system] ?? 0) + 1;
  }
  return { environment: desired.environment, actions, summary };
}
