import type { GiteaClientLike } from "../clients/gitea.ts";
import type { CoolifyClientLike } from "../clients/coolify.ts";
import type { DesiredState } from "../desired/state.ts";
import { readState, updateState, writeState } from "../platform/state.ts";

export interface GiteaCoolifyResult {
  projectCreated: boolean;
  oauthCreated: boolean;
  sourceCreated: boolean;
  userWebhookCreated: boolean;
  orgWebhooks: Array<{ org: string; created: boolean }>;
  repoCreated: boolean;
  filesCreated: string[];
}

const OAUTH_STATE = "gitea-oauth.json";
const SOURCE_STATE = "coolify-gitea-source.json";

export interface GiteaOAuthState {
  clientId: string;
  clientSecret: string;
  appId: number;
}

export function oauthState(dir: string): GiteaOAuthState | undefined {
  return readState<GiteaOAuthState>(dir, OAUTH_STATE);
}

/**
 * Creates (or repairs) the OAuth app and stores the client secret. Gitea never returns an existing
 * secret, so a lost secret means recreating the app. This is deterministic and safe: only Coolify
 * uses the app, and the source is updated in the same run.
 */
export async function ensureOAuthApp(
  gitea: GiteaClientLike,
  desired: DesiredState,
  stateDir: string,
): Promise<{ app: Awaited<ReturnType<GiteaClientLike["ensureOAuthApp"]>>; created: boolean }> {
  const stored = oauthState(stateDir);
  let app = await gitea.ensureOAuthApp(desired.gitea.oauthApp);
  if (!app.created && !app.clientSecret) {
    if (stored?.clientSecret && stored.appId === app.id) {
      app = { ...app, clientSecret: stored.clientSecret };
    } else {
      // Secret is gone: recreate the app so the source can be configured end-to-end.
      app = await gitea.ensureOAuthApp({ ...desired.gitea.oauthApp, force: true });
    }
  }
  if (app.clientSecret) {
    writeState(stateDir, OAUTH_STATE, {
      appId: app.id,
      clientId: app.clientId,
      clientSecret: app.clientSecret,
    } satisfies GiteaOAuthState);
  }
  return { app, created: app.created };
}

export function webhookSecret(stateDir: string): string {
  const state = readState<{ webhookSecret?: string }>(stateDir, SOURCE_STATE);
  if (!state?.webhookSecret) {
    throw new Error("Coolify source state missing – the source must be ensured before webhooks");
  }
  return state.webhookSecret;
}

export async function applyGiteaCoolify(
  desired: DesiredState,
  dependencies: {
    gitea: GiteaClientLike;
    coolify: CoolifyClientLike;
    stateDir: string;
    generateWebhookSecret: () => string;
  },
): Promise<GiteaCoolifyResult> {
  const { gitea, coolify, stateDir } = dependencies;

  const project = await coolify.ensureProject(desired.coolify.projectName);
  const { app: oauth, created: oauthCreated } = await ensureOAuthApp(gitea, desired, stateDir);

  const secret =
    readState<{ webhookSecret?: string }>(stateDir, SOURCE_STATE)?.webhookSecret ??
    dependencies.generateWebhookSecret();
  let accessToken = readState<{ token?: string }>(stateDir, "gitea-access-token.json")?.token;
  if (!accessToken) {
    accessToken = await gitea.createAccessToken({
      username: desired.gitea.adminUser,
      name: "platform-coolify-source",
    });
    writeState(stateDir, "gitea-access-token.json", { token: accessToken });
  }
  const source = await coolify.ensureGiteaSource({
    name: desired.coolify.sourceName,
    htmlUrl: desired.coolify.giteaHtmlUrl,
    apiUrl: desired.coolify.giteaApiUrl,
    clientId: oauth.clientId,
    clientSecret: oauth.clientSecret ?? "",
    webhookSecret: secret,
    accessToken,
  });
  updateState(stateDir, SOURCE_STATE, {
    sourceId: source.id,
    name: source.name,
    webhookSecret: source.webhookSecret,
  });

  const userHook = await gitea.ensureWebhook({
    ...desired.gitea.userWebhook,
    secret: source.webhookSecret,
  });

  const orgWebhooks: Array<{ org: string; created: boolean }> = [];
  if (desired.gitea.organisationSelection === "all") {
    const orgs = await gitea.listOrganisations();
    for (const org of orgs) {
      const hook = await gitea.ensureWebhook({
        ...desired.gitea.userWebhook,
        scope: org,
        secret: source.webhookSecret,
      });
      orgWebhooks.push({ org, created: hook.created });
    }
  } else {
    for (const org of desired.gitea.organisationSelection) {
      const hook = await gitea.ensureWebhook({
        ...desired.gitea.userWebhook,
        scope: org,
        secret: source.webhookSecret,
      });
      orgWebhooks.push({ org, created: hook.created });
    }
  }

  let repoCreated = false;
  const filesCreated: string[] = [];
  if (desired.gitea.testRepo) {
    const repo = await gitea.ensureRepo(desired.gitea.testRepo);
    repoCreated = repo.created;
    for (const file of smokeFiles()) {
      const result = await gitea.ensureFile({
        owner: desired.gitea.testRepo.owner,
        repo: desired.gitea.testRepo.name,
        branch: desired.gitea.testRepo.branch,
        path: file.path,
        content: file.content,
        message: "Platform smoke test",
      });
      if (result.created) filesCreated.push(file.path);
    }
  }

  return {
    projectCreated: project.created,
    oauthCreated,
    sourceCreated: source.created,
    userWebhookCreated: userHook.created,
    orgWebhooks,
    repoCreated,
    filesCreated,
  };
}

export function smokeFiles(): Array<{ path: string; content: string }> {
  return [
    {
      path: "Dockerfile",
      content: "FROM nginx:alpine\nCOPY index.html /usr/share/nginx/html/index.html\n",
    },
    {
      path: "index.html",
      content: "<!doctype html><h1>Platform smoke test</h1>\n",
    },
  ];
}
