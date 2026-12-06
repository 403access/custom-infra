import { HttpClient, HttpError } from "../lib/http.ts";

export interface GiteaOAuthApp {
  id: number;
  name: string;
  clientId: string;
  clientSecret?: string;
  redirectUris: string[];
  created: boolean;
}

export interface GiteaHook {
  id: number;
  url: string;
  created: boolean;
}

export interface GiteaClientLike {
  health(): Promise<void>;
  version(): Promise<string>;
  listOrganisations(): Promise<string[]>;
  ensureOAuthApp(input: { name: string; redirectUri: string; force?: boolean }): Promise<GiteaOAuthApp>;
  ensureWebhook(input: {
    scope: string;
    name: string;
    url: string;
    secret: string;
    events: string[];
  }): Promise<GiteaHook>;
  ensureRepo(input: {
    owner: string;
    name: string;
    branch: string;
    private: boolean;
  }): Promise<{ created: boolean }>;
  ensureFile(input: {
    owner: string;
    repo: string;
    branch: string;
    path: string;
    content: string;
    message: string;
  }): Promise<{ created: boolean }>;
  createAccessToken(input: { username: string; name: string }): Promise<string>;
}

interface OAuthListEntry {
  id: number;
  name: string;
  client_id: string;
  redirect_uris: string[];
}

interface HookEntry {
  id: number;
  name?: string;
  config: { url?: string };
}

export class GiteaClient implements GiteaClientLike {
  private readonly http: HttpClient;
  private readonly baseUrl: string;

  constructor(options: { baseUrl: string; username: string; password: string }) {
    this.baseUrl = options.baseUrl.replace(/\/$/, "");
    this.http = new HttpClient({
      baseUrl: `${this.baseUrl}/api/v1`,
      basicAuth: { username: options.username, password: options.password },
    });
  }

  async health(): Promise<void> {
    const response = await fetch(`${this.baseUrl}/api/healthz`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Gitea health check failed with ${response.status}`);
  }

  async version(): Promise<string> {
    const response = await this.http.get<{ version: string }>("/version");
    return response.body.version;
  }

  async listOrganisations(): Promise<string[]> {
    const names: string[] = [];
    for (let page = 1; page <= 20; page += 1) {
      let response;
      try {
        response = await this.http.get<Array<{ username: string }>>(
          `/admin/orgs?limit=50&page=${page}`,
        );
      } catch (error) {
        if (error instanceof HttpError && (error.status === 403 || error.status === 404)) {
          response = await this.http.get<Array<{ username: string }>>(
            `/user/orgs?limit=50&page=${page}`,
          );
        } else {
          throw error;
        }
      }
      if (response.body.length === 0) break;
      names.push(...response.body.map((org) => org.username));
      // Gitea returns at most `limit` entries. A short page is the last page.
      if (response.body.length < 50) break;
    }
    return names;
  }

  async ensureOAuthApp(input: { name: string; redirectUri: string; force?: boolean }): Promise<GiteaOAuthApp> {
    const list = await this.http.get<OAuthListEntry[]>("/user/applications/oauth2");
    const existing = list.body.find((app) => app.name === input.name);
    if (existing && !input.force) {
      const sameRedirect =
        existing.redirect_uris.length === 1 && existing.redirect_uris[0] === input.redirectUri;
      if (sameRedirect) {
        return {
          id: existing.id,
          name: existing.name,
          clientId: existing.client_id,
          redirectUris: existing.redirect_uris,
          created: false,
        };
      }
      await this.http.delete(`/user/applications/oauth2/${existing.id}`, [204, 200, 404]);
    } else if (existing) {
      await this.http.delete(`/user/applications/oauth2/${existing.id}`, [204, 200, 404]);
    }

    const response = await this.http.post<{
      id: number;
      name: string;
      client_id: string;
      client_secret: string;
      redirect_uris: string[];
    }>(
      "/user/applications/oauth2",
      {
        name: input.name,
        redirect_uris: [input.redirectUri],
        confidential_client: true,
      },
      [201],
    );
    return {
      id: response.body.id,
      name: response.body.name,
      clientId: response.body.client_id,
      clientSecret: response.body.client_secret,
      redirectUris: response.body.redirect_uris,
      created: true,
    };
  }

  async ensureWebhook(input: {
    scope: string;
    name: string;
    url: string;
    secret: string;
    events: string[];
  }): Promise<GiteaHook> {
    const base = input.scope === "user" ? "/user" : `/orgs/${encodeURIComponent(input.scope)}`;
    const list = await this.http.get<HookEntry[]>(`${base}/hooks?limit=50`);
    const existing =
      list.body.find((hook) => hook.name === input.name) ??
      list.body.find((hook) => hook.config.url === input.url);
    const body = {
      type: "gitea",
      name: input.name,
      active: true,
      events: input.events,
      config: { url: input.url, content_type: "json", secret: input.secret },
    };
    if (existing) {
      await this.http.patch(`${base}/hooks/${existing.id}`, body);
      return { id: existing.id, url: input.url, created: false };
    }
    const response = await this.http.post<{ id: number }>(`${base}/hooks`, body, [201]);
    return { id: response.body.id, url: input.url, created: true };
  }

  async ensureRepo(input: {
    owner: string;
    name: string;
    branch: string;
    private: boolean;
  }): Promise<{ created: boolean }> {
    try {
      await this.http.get(`/repos/${input.owner}/${input.name}`);
      return { created: false };
    } catch (error) {
      if (!(error instanceof HttpError) || error.status !== 404) throw error;
    }
    await this.http.post(
      "/user/repos",
      {
        name: input.name,
        private: input.private,
        auto_init: true,
        default_branch: input.branch,
      },
      [201],
    );
    return { created: true };
  }

  async ensureFile(input: {
    owner: string;
    repo: string;
    branch: string;
    path: string;
    content: string;
    message: string;
  }): Promise<{ created: boolean }> {
    const base = `/repos/${input.owner}/${input.repo}/contents/${input.path}`;
    try {
      await this.http.get(`${base}?ref=${encodeURIComponent(input.branch)}`);
      return { created: false };
    } catch (error) {
      if (!(error instanceof HttpError) || error.status !== 404) throw error;
    }
    await this.http.post(
      base,
      {
        branch: input.branch,
        message: input.message,
        content: Buffer.from(input.content, "utf8").toString("base64"),
      },
      [201],
    );
    return { created: true };
  }

  async createAccessToken(input: { username: string; name: string }): Promise<string> {
    // Gitea only shows a token once. A token with this name is reused only if the caller stored it;
    // otherwise create a new one. The value is consumed immediately by the Coolify source.
    const response = await this.http.post<{ sha1: string }>(
      `/users/${encodeURIComponent(input.username)}/tokens`,
      { name: input.name, scopes: ["write:repository", "read:user"] },
      [201],
    );
    return response.body.sha1;
  }
}

export class FakeGiteaClient implements GiteaClientLike {
  readonly calls: string[] = [];
  oauthApps: GiteaOAuthApp[] = [];
  hooks: Array<{ scope: string; url: string; secret: string; events: string[] }> = [];
  repos: Array<{ owner: string; name: string; branch: string }> = [];
  files: Array<{ repo: string; path: string }> = [];
  orgs: string[] = ["Platform", "Ops"];

  async health(): Promise<void> {}
  async version(): Promise<string> {
    return "1.24.0";
  }

  async listOrganisations(): Promise<string[]> {
    this.calls.push("listOrganisations");
    return this.orgs;
  }

  async ensureOAuthApp(input: { name: string; redirectUri: string; force?: boolean }): Promise<GiteaOAuthApp> {
    this.calls.push(`ensureOAuthApp:${input.name}${input.force ? ":force" : ""}`);
    const existing = this.oauthApps.find((app) => app.name === input.name);
    if (existing && !input.force && existing.redirectUris[0] === input.redirectUri) {
      return { ...existing, created: false };
    }
    const app = {
      id: this.oauthApps.length + 1,
      name: input.name,
      clientId: `client-${this.oauthApps.length + 1}`,
      clientSecret: `secret-${this.oauthApps.length + 1}`,
      redirectUris: [input.redirectUri],
      created: true,
    };
    this.oauthApps = this.oauthApps.filter((entry) => entry.name !== input.name).concat(app);
    return app;
  }

  async ensureWebhook(input: {
    scope: string;
    name: string;
    url: string;
    secret: string;
    events: string[];
  }): Promise<GiteaHook> {
    this.calls.push(`ensureWebhook:${input.scope}`);
    const existing = this.hooks.find((hook) => hook.scope === input.scope && hook.url === input.url);
    if (existing) {
      existing.secret = input.secret;
      existing.events = input.events;
      return { id: this.hooks.indexOf(existing) + 1, url: input.url, created: false };
    }
    this.hooks.push({ ...input });
    return { id: this.hooks.length, url: input.url, created: true };
  }

  async ensureRepo(input: {
    owner: string;
    name: string;
    branch: string;
    private: boolean;
  }): Promise<{ created: boolean }> {
    this.calls.push(`ensureRepo:${input.owner}/${input.name}`);
    const existing = this.repos.find((repo) => repo.owner === input.owner && repo.name === input.name);
    if (existing) return { created: false };
    this.repos.push({ owner: input.owner, name: input.name, branch: input.branch });
    return { created: true };
  }

  async ensureFile(input: {
    owner: string;
    repo: string;
    branch: string;
    path: string;
    content: string;
    message: string;
  }): Promise<{ created: boolean }> {
    this.calls.push(`ensureFile:${input.repo}/${input.path}`);
    const existing = this.files.find((file) => file.repo === input.repo && file.path === input.path);
    if (existing) return { created: false };
    this.files.push({ repo: input.repo, path: input.path });
    return { created: true };
  }

  async createAccessToken(input: { username: string; name: string }): Promise<string> {
    this.calls.push(`createAccessToken:${input.name}`);
    return "gitea-access-token";
  }
}
