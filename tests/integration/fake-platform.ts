/**
 * In-memory Gitea API used by contract tests. It implements exactly the endpoints the platform
 * client touches, so the client's request/response handling is exercised for real.
 */
export interface FakeGiteaState {
  oauth: Array<{ id: number; name: string; client_id: string; client_secret: string; redirect_uris: string[] }>;
  hooks: Array<{ id: number; scope: string; url: string; secret: string; events: string[] }>;
  repos: Array<{ owner: string; name: string; private: boolean; branch: string }>;
  files: Array<{ owner: string; repo: string; path: string }>;
  tokens: string[];
}

export function startFakeGitea() {
  const state: FakeGiteaState = { oauth: [], hooks: [], repos: [], files: [], tokens: [] };
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      const path = url.pathname;
      const method = request.method;
      const auth = request.headers.get("authorization") ?? "";
      if (!auth.startsWith("Basic ") && path !== "/api/healthz") {
        return Response.json({ message: "unauthorized" }, { status: 401 });
      }

      if (method === "GET" && path === "/api/healthz") return new Response("ok");
      if (method === "GET" && path === "/api/v1/version") return Response.json({ version: "1.24.0" });

      if (method === "GET" && path === "/api/v1/admin/orgs") {
        return Response.json([{ username: "Platform" }, { username: "Ops" }]);
      }

      if (method === "GET" && path === "/api/v1/user/applications/oauth2") {
        return Response.json(state.oauth);
      }
      if (method === "POST" && path === "/api/v1/user/applications/oauth2") {
        const body = (await request.json()) as { name: string; redirect_uris: string[] };
        const entry = {
          id: state.oauth.length + 1,
          name: body.name,
          client_id: `client-${state.oauth.length + 1}`,
          client_secret: `secret-${state.oauth.length + 1}`,
          redirect_uris: body.redirect_uris,
        };
        state.oauth.push(entry);
        return Response.json(entry, { status: 201 });
      }
      const oauthDelete = path.match(/^\/api\/v1\/user\/applications\/oauth2\/(\d+)$/);
      if (method === "DELETE" && oauthDelete) {
        state.oauth = state.oauth.filter((app) => app.id !== Number(oauthDelete[1]));
        return new Response(null, { status: 204 });
      }

      const hookMatch = path.match(/^\/api\/v1\/(user|orgs\/([^/]+))\/hooks(?:\/(\d+))?$/);
      if (hookMatch) {
        const scope = hookMatch[1] === "user" ? "user" : hookMatch[2]!;
        if (method === "GET" && !hookMatch[3]) {
          return Response.json(
            state.hooks
              .filter((hook) => hook.scope === scope)
              .map((hook) => ({
                id: hook.id,
                config: { url: hook.url, secret: hook.secret, content_type: "json" },
                events: hook.events,
              })),
          );
        }
        if (method === "POST") {
          const body = (await request.json()) as {
            config: { url: string; secret: string };
            events: string[];
          };
          const entry = {
            id: state.hooks.length + 1,
            scope,
            url: body.config.url,
            secret: body.config.secret,
            events: body.events,
          };
          state.hooks.push(entry);
          return Response.json(entry, { status: 201 });
        }
        if (method === "PATCH" && hookMatch[3]) {
          const body = (await request.json()) as { config: { secret: string }; events: string[] };
          const hook = state.hooks.find((entry) => entry.id === Number(hookMatch[3]));
          if (!hook) return Response.json({ message: "not found" }, { status: 404 });
          hook.secret = body.config.secret;
          hook.events = body.events;
          return Response.json(hook);
        }
      }

      const repoMatch = path.match(/^\/api\/v1\/repos\/([^/]+)\/([^/]+)$/);
      if (method === "GET" && repoMatch) {
        const repo = state.repos.find(
          (entry) => entry.owner === repoMatch[1] && entry.name === repoMatch[2],
        );
        return repo ? Response.json(repo) : Response.json({ message: "not found" }, { status: 404 });
      }
      if (method === "POST" && path === "/api/v1/user/repos") {
        const body = (await request.json()) as { name: string; private: boolean; default_branch: string };
        state.repos.push({
          owner: "platform-admin",
          name: body.name,
          private: body.private,
          branch: body.default_branch,
        });
        return Response.json({ name: body.name }, { status: 201 });
      }

      const contentMatch = path.match(/^\/api\/v1\/repos\/([^/]+)\/([^/]+)\/contents\/(.+)$/);
      if (contentMatch) {
        const [, owner, repo, file] = contentMatch;
        if (method === "GET") {
          const found = state.files.find(
            (entry) => entry.owner === owner && entry.repo === repo && entry.path === file,
          );
          return found
            ? Response.json({ path: file, content: "AA==" })
            : Response.json({ message: "not found" }, { status: 404 });
        }
        if (method === "POST") {
          state.files.push({ owner: owner!, repo: repo!, path: file! });
          return Response.json({ content: {} }, { status: 201 });
        }
      }

      const tokenMatch = path.match(/^\/api\/v1\/users\/([^/]+)\/tokens$/);
      if (method === "POST" && tokenMatch) {
        state.tokens.push(tokenMatch[1]!);
        return Response.json({ id: state.tokens.length, sha1: `token-${state.tokens.length}` }, { status: 201 });
      }

      return Response.json({ message: `unhandled ${method} ${path}` }, { status: 500 });
    },
  });
  return { server, state, baseUrl: `http://127.0.0.1:${server.port}` };
}

export function startFakeCoolify() {
  const projects: Array<{ id: number; name: string }> = [];
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      if (url.pathname === "/api/health") return new Response("OK");
      if (request.headers.get("authorization") !== "Bearer test-token") {
        return Response.json({ message: "unauthorized" }, { status: 401 });
      }
      if (url.pathname === "/api/v1/projects" && request.method === "GET") {
        return Response.json(projects);
      }
      if (url.pathname === "/api/v1/projects" && request.method === "POST") {
        const body = (await request.json()) as { name: string };
        const project = { id: projects.length + 1, name: body.name };
        projects.push(project);
        return Response.json(project, { status: 201 });
      }
      return Response.json({ message: `unhandled ${request.method} ${url.pathname}` }, { status: 500 });
    },
  });
  return { server, projects, baseUrl: `http://127.0.0.1:${server.port}` };
}
