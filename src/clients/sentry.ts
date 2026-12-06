import { HttpClient, HttpError } from "../lib/http.ts";
import type { SentryApplier } from "../apply/engine.ts";
import type { DesiredState } from "../desired/state.ts";
import { runOrThrow } from "../platform/command.ts";
import type { CommandRunner } from "../platform/command.ts";
import { readState, writeState } from "../platform/state.ts";

export interface SentryProvisionResult {
  organization: { slug: string; created: boolean };
  team: { slug: string; created: boolean };
  project: { slug: string; created: boolean };
  dsn: { value: string; created: boolean };
  alert: { name: string; created: boolean; error?: string };
}

export interface SentryClientLike extends SentryApplier {
  ensureOrganization(name: string): Promise<{ slug: string; created: boolean }>;
  ensureTeam(org: string, team: string): Promise<{ slug: string; created: boolean }>;
  ensureProject(org: string, team: string, name: string): Promise<{ slug: string; created: boolean }>;
  ensureDsn(org: string, project: string): Promise<{ value: string; created: boolean }>;
  ensureAlertRule(
    org: string,
    project: string,
    team: string,
    name: string,
    threshold: number,
  ): Promise<{ name: string; created: boolean }>;
}

interface ProjectKey {
  id: string;
  name: string;
  dsn: { public: string };
}

interface Rule {
  id: string;
  name: string;
}

export class SentryClient implements SentryClientLike {
  private readonly http: HttpClient;

  constructor(options: { baseUrl: string; token: string }) {
    this.http = new HttpClient({
      baseUrl: options.baseUrl,
      bearerToken: options.token,
      headers: { "Content-Type": "application/json" },
    });
  }

  async ensureOrganization(name: string): Promise<{ slug: string; created: boolean }> {
    const slug = slugify(name);
    const existing = await this.http.request<unknown>("GET", `/api/0/organizations/${slug}/`, {
      expect: [404],
    });
    if (existing.status !== 404) return { slug, created: false };
    await this.http.post("/api/0/organizations/", { name, slug });
    return { slug, created: true };
  }

  async ensureTeam(org: string, team: string): Promise<{ slug: string; created: boolean }> {
    const slug = slugify(team);
    const existing = await this.http.request<unknown>("GET", `/api/0/teams/${org}/${slug}/`, {
      expect: [404],
    });
    if (existing.status !== 404) return { slug, created: false };
    await this.http.post(`/api/0/organizations/${org}/teams/`, {
      name: team,
      slug,
    });
    return { slug, created: true };
  }

  async ensureProject(
    org: string,
    team: string,
    name: string,
  ): Promise<{ slug: string; created: boolean }> {
    const slug = slugify(name);
    const existing = await this.http.request<unknown>("GET", `/api/0/projects/${org}/${slug}/`, {
      expect: [404],
    });
    if (existing.status !== 404) return { slug, created: false };
    await this.http.post(`/api/0/teams/${org}/${slugify(team)}/projects/`, { name, slug });
    return { slug, created: true };
  }

  async ensureDsn(org: string, project: string): Promise<{ value: string; created: boolean }> {
    const keys = await this.http.get<ProjectKey[]>(`/api/0/projects/${org}/${project}/keys/`);
    if (keys.body.length > 0) {
      return { value: keys.body[0]!.dsn.public, created: false };
    }
    const created = await this.http.post<ProjectKey>(
      `/api/0/projects/${org}/${project}/keys/`,
      { name: "Default" },
    );
    return { value: created.body.dsn.public, created: true };
  }

  async ensureAlertRule(
    org: string,
    project: string,
    team: string,
    name: string,
    threshold: number,
  ): Promise<{ name: string; created: boolean }> {
    const rules = await this.http.get<Rule[]>(`/api/0/projects/${org}/${project}/rules/`);
    if (rules.body.some((rule) => rule.name === name)) return { name, created: false };
    await this.http.post(`/api/0/projects/${org}/${project}/rules/`, {
      name,
      actionMatch: "any",
      filterMatch: "all",
      frequency: 30,
      conditions: [
        {
          id: "sentry.rules.conditions.first_seen_event.FirstSeenEventCondition",
          ...(threshold > 1 ? { threshold } : {}),
        },
      ],
      actions: [
        {
          id: "sentry.mail.actions.NotifyEmailAction",
          targetType: "Team",
          targetIdentifier: team,
        },
      ],
    });
    return { name, created: true };
  }

  async apply(desired: DesiredState["sentry"]): Promise<Record<string, unknown>> {
    const organization = await this.ensureOrganization(desired.organization);
    const team = await this.ensureTeam(organization.slug, desired.team);
    const project = await this.ensureProject(organization.slug, team.slug, desired.project);
    const dsn = await this.ensureDsn(organization.slug, project.slug);
    let alert: SentryProvisionResult["alert"];
    try {
      alert = await this.ensureAlertRule(
        organization.slug,
        project.slug,
        team.slug,
        desired.alertRule.name,
        desired.alertRule.threshold,
      );
    } catch (error) {
      // An alert rule is useful but must not block the whole platform setup. The issue remains
      // visible in the result and the Sentry UI can create the rule manually.
      alert = {
        name: desired.alertRule.name,
        created: false,
        error: (error as Error).message.slice(0, 300),
      };
    }
    const result: SentryProvisionResult = { organization, team, project, dsn, alert };
    return result as unknown as Record<string, unknown>;
  }
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
}

/**
 * Creates a Sentry API token once, using the official self-hosted compose project. The token is
 * stored with mode 0600 under /data/.platform; it is never passed on a command line.
 */
export class SentryTokenBootstrap {
  constructor(
    private readonly runner: CommandRunner,
    private readonly home: string,
    private readonly stateDir: string,
    private readonly adminEmail: string,
  ) {}

  async token(): Promise<string> {
    const stored = readState<{ token?: string }>(this.stateDir, "sentry-api-token.json")?.token;
    if (stored) return stored;

    const python = `
from sentry.models.apitoken import ApiToken
from sentry.models.user import User
user = User.objects.get(email='${this.adminEmail.replace(/'/g, "")}')
token = ApiToken.objects.create(
    user=user,
    scope_list=[
        'org:read', 'org:write',
        'team:read', 'team:write',
        'project:read', 'project:write', 'project:admin',
        'member:read',
    ],
)
print('TOKEN\\t' + token.token)
`.trim();
    const compose = [
      "compose",
      "--env-file",
      `${this.home}/.env`,
      "-f",
      `${this.home}/docker-compose.yml`,
      "exec",
      "-T",
      "web",
    ];
    let output: string;
    try {
      output = await runOrThrow(this.runner, "docker", [
        ...compose,
        "sentry",
        "shell",
        "-c",
        python,
      ]);
    } catch {
      // Some Sentry releases do not expose `sentry shell -c`; Django itself always can run it.
      const bootstrap =
        "import os, django; os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'sentry.conf.server'); django.setup();\n" +
        python;
      output = await runOrThrow(this.runner, "docker", [...compose, "python", "-c", bootstrap]);
    }
    const line = output
      .split(/\r?\n/)
      .map((entry) => entry.trim())
      .find((entry) => entry.startsWith("TOKEN\t"));
    if (!line) throw new Error(`could not create a Sentry API token: ${output.slice(0, 300)}`);
    const token = line.slice("TOKEN\t".length);
    writeState(this.stateDir, "sentry-api-token.json", { token });
    return token;
  }
}

export class FakeSentryClient implements SentryClientLike {
  readonly calls: string[] = [];
  readonly applied: DesiredState["sentry"][] = [];
  constructor(private readonly dsn = "https://key@sentry.example.com/1") {}

  private created = new Set<string>();

  private once(key: string): boolean {
    if (this.created.has(key)) return false;
    this.created.add(key);
    return true;
  }

  async ensureOrganization(name: string) {
    this.calls.push(`org:${name}`);
    return { slug: slugify(name), created: this.once(`org:${name}`) };
  }

  async ensureTeam(org: string, team: string) {
    this.calls.push(`team:${org}/${team}`);
    return { slug: slugify(team), created: this.once(`team:${org}/${team}`) };
  }

  async ensureProject(org: string, team: string, name: string) {
    this.calls.push(`project:${org}/${team}/${name}`);
    return { slug: slugify(name), created: this.once(`project:${org}/${name}`) };
  }

  async ensureDsn(org: string, project: string) {
    this.calls.push(`dsn:${org}/${project}`);
    return { value: this.dsn, created: this.once(`dsn:${org}/${project}`) };
  }

  async ensureAlertRule(
    org: string,
    project: string,
    team: string,
    name: string,
    _threshold: number,
  ) {
    this.calls.push(`rule:${org}/${project}/${team}/${name}`);
    return { name, created: this.once(`rule:${org}/${project}/${name}`) };
  }

  async apply(desired: DesiredState["sentry"]): Promise<Record<string, unknown>> {
    this.applied.push(desired);
    const organization = await this.ensureOrganization(desired.organization);
    const team = await this.ensureTeam(organization.slug, desired.team);
    const project = await this.ensureProject(organization.slug, team.slug, desired.project);
    const dsn = await this.ensureDsn(organization.slug, project.slug);
    const alert = await this.ensureAlertRule(
      organization.slug,
      project.slug,
      team.slug,
      desired.alertRule.name,
      desired.alertRule.threshold,
    );
    return { organization, team, project, dsn, alert };
  }
}

export { HttpError };
