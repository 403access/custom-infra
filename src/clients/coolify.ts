import { HttpClient } from "../lib/http.ts";
import { runOrThrow } from "../platform/command.ts";
import type { CommandRunner } from "../platform/command.ts";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

export interface CoolifyProject {
  id: number | string;
  name: string;
  created: boolean;
}

export interface CoolifySourceResult {
  id: number | string;
  name: string;
  created: boolean;
  webhookSecret: string;
}

export interface CoolifyClientLike {
  health(): Promise<void>;
  ensureProject(name: string): Promise<CoolifyProject>;
  ensureGiteaSource(input: {
    name: string;
    htmlUrl: string;
    apiUrl: string;
    clientId: string;
    clientSecret: string;
    webhookSecret: string;
    accessToken: string;
  }): Promise<CoolifySourceResult>;
}

interface ProjectListEntry {
  id: number | string;
  name: string;
}

export class CoolifyClient implements CoolifyClientLike {
  private readonly http: HttpClient;
  private readonly baseUrl: string;

  constructor(
    options: { baseUrl: string; token: string },
    private readonly source: CoolifySourceProvisioner,
  ) {
    this.baseUrl = options.baseUrl.replace(/\/$/, "");
    this.http = new HttpClient({
      baseUrl: `${this.baseUrl}/api/v1`,
      bearerToken: options.token,
    });
  }

  async health(): Promise<void> {
    const response = await fetch(`${this.baseUrl}/api/health`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Coolify health check failed with ${response.status}`);
  }

  async ensureProject(name: string): Promise<CoolifyProject> {
    try {
      const list = await this.http.get<ProjectListEntry[]>("/projects");
      const existing = list.body.find((project) => project.name === name);
      if (existing) return { id: existing.id, name: existing.name, created: false };
      const response = await this.http.post<{ id?: number | string; uuid?: string }>(
        "/projects",
        { name },
        [201, 200],
      );
      return {
        id: response.body.id ?? response.body.uuid ?? name,
        name,
        created: true,
      };
    } catch {
      // The API may not be usable before the first dashboard login. The database is the same
      // source of truth the UI uses; the tinker fallback keeps the one-command setup working.
      const fallback = await this.source.ensureProject(name);
      return { id: fallback.id, name, created: fallback.created };
    }
  }

  async ensureGiteaSource(input: {
    name: string;
    htmlUrl: string;
    apiUrl: string;
    clientId: string;
    clientSecret: string;
    webhookSecret: string;
    accessToken: string;
  }): Promise<CoolifySourceResult> {
    return this.source.ensure(input);
  }
}

/**
 * Coolify's public API does not expose the Gitea source lifecycle, but the UI writes a row into
 * `gitea_apps`. This provisioner uses Coolify's own model layer (tinker) so secrets are encrypted
 * with Coolify's APP_KEY exactly like the UI does. It tolerates schema differences between 4.x
 * releases by checking columns before writing optional fields.
 */
export class CoolifySourceProvisioner {
  constructor(
    private readonly runner: CommandRunner,
    private readonly stateDir: string,
    private readonly container = "coolify",
  ) {}

  webhookSecret(): string {
    const file = join(this.stateDir, "coolify-gitea-source.json");
    if (existsSync(file)) {
      try {
        const parsed = JSON.parse(readFileSync(file, "utf8")) as { webhookSecret?: string };
        if (parsed.webhookSecret) return parsed.webhookSecret;
      } catch {
        // regenerate below
      }
    }
    return this.persistSecret(randomBytes(32).toString("hex"));
  }

  /** Returns a persisted API token, creating one for Coolify's root user if necessary. */
  async apiToken(): Promise<string> {
    const file = join(this.stateDir, "coolify-api-token.json");
    if (existsSync(file)) {
      try {
        const parsed = JSON.parse(readFileSync(file, "utf8")) as { token?: string };
        if (parsed.token) return parsed.token;
      } catch {
        // create below
      }
    }
    const php = `
$user = \\App\\Models\\User::find(0);
if (! $user) { echo "ERR\\troot user missing\\n"; return; }
$teamId = $user->current_team_id ?? ($user->teams()->value('teams.id') ?? 0);
$token = $user->createToken('platform-setup', ['*'], null, (int) $teamId);
echo "TOKEN\\t{$token->plainTextToken}\\n";
`.trim();
    const encoded = Buffer.from(php, "utf8").toString("base64");
    const output = await runOrThrow(this.runner, "docker", [
      "exec",
      this.container,
      "php",
      "artisan",
      "tinker",
      "--no-ansi",
      "--execute",
      `eval(base64_decode('${encoded}'));`,
    ]);
    const line = output
      .split(/\r?\n/)
      .map((entry) => entry.trim())
      .find((entry) => entry.startsWith("TOKEN\t") || entry.startsWith("ERR\t"));
    if (!line) throw new Error(`could not create a Coolify API token: ${output.slice(0, 300)}`);
    if (line.startsWith("ERR\t")) throw new Error(line.slice(4));
    const token = line.slice("TOKEN\t".length);
    mkdirSync(this.stateDir, { recursive: true, mode: 0o700 });
    writeFileSync(join(this.stateDir, "coolify-api-token.json"), JSON.stringify({ token }), {
      mode: 0o600,
    });
    return token;
  }

  private persistSecret(secret: string, sourceId?: number | string): string {
    mkdirSync(this.stateDir, { recursive: true, mode: 0o700 });
    const file = join(this.stateDir, "coolify-gitea-source.json");
    const current = existsSync(file)
      ? (JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>)
      : {};
    writeFileSync(
      file,
      JSON.stringify({ ...current, webhookSecret: secret, sourceId }, null, 2),
      { mode: 0o600 },
    );
    return secret;
  }

  /** Fallback when Coolify's API is not reachable yet: insert into the projects table. */
  async ensureProject(name: string): Promise<{ id: number | string; created: boolean }> {
    const config = Buffer.from(JSON.stringify({ name }), "utf8").toString("base64");
    const php = `
$cfg = json_decode(base64_decode('${config}'), true);
$db = '\\Illuminate\\Support\\Facades\\DB';
$schema = '\\Illuminate\\Support\\Facades\\Schema';
$str = '\\Illuminate\\Support\\Str';
if (!$schema::hasTable('projects')) { echo "ERR\\tCoolify has no projects table\\n"; return; }
$row = $db::table('projects')->where('name', $cfg['name'])->first();
if ($row) { echo "OK\\t{$row->id}\\t0\\n"; return; }
$data = ['name' => $cfg['name'], 'description' => 'Platform', 'updated_at' => now(), 'created_at' => now()];
if ($schema::hasColumn('projects', 'uuid')) { $data['uuid'] = (string) $str::uuid(); }
if ($schema::hasColumn('projects', 'team_id')) { $data['team_id'] = 0; }
$id = $db::table('projects')->insertGetId($data);
echo "OK\\t{$id}\\t1\\n";
`.trim();
    const encoded = Buffer.from(php, "utf8").toString("base64");
    const output = await runOrThrow(this.runner, "docker", [
      "exec",
      this.container,
      "php",
      "artisan",
      "tinker",
      "--no-ansi",
      "--execute",
      `eval(base64_decode('${encoded}'));`,
    ]);
    const line = output
      .split(/\r?\n/)
      .map((entry) => entry.trim())
      .find((entry) => entry.startsWith("OK\t") || entry.startsWith("ERR\t"));
    if (!line) throw new Error(`unexpected Coolify tinker output: ${output.slice(0, 300)}`);
    if (line.startsWith("ERR\t")) throw new Error(line.slice(4));
    const [, id, created] = line.split("\t");
    return { id: id ?? name, created: created === "1" };
  }

  async ensure(input: {
    name: string;
    htmlUrl: string;
    apiUrl: string;
    clientId: string;
    clientSecret: string;
    webhookSecret: string;
    accessToken: string;
  }): Promise<CoolifySourceResult> {
    const php = buildSourcePhp(input);
    const encoded = Buffer.from(php, "utf8").toString("base64");
    const execute = `eval(base64_decode('${encoded}'));`;
    const output = await runOrThrow(this.runner, "docker", [
      "exec",
      this.container,
      "php",
      "artisan",
      "tinker",
      "--no-ansi",
      "--execute",
      execute,
    ]);
    const line = output
      .split(/\r?\n/)
      .map((entry) => entry.trim())
      .find((entry) => entry.startsWith("OK\t") || entry.startsWith("ERR\t"));
    if (!line) {
      throw new Error(`unexpected Coolify tinker output: ${output.slice(0, 300)}`);
    }
    if (line.startsWith("ERR\t")) throw new Error(line.slice(4));
    const [, id, created] = line.split("\t");
    this.persistSecret(input.webhookSecret, id);
    return {
      id: id ?? input.name,
      name: input.name,
      created: created === "1",
      webhookSecret: input.webhookSecret,
    };
  }
}

export function buildSourcePhp(input: {
  name: string;
  htmlUrl: string;
  apiUrl: string;
  clientId: string;
  clientSecret: string;
  webhookSecret: string;
  accessToken: string;
}): string {
  const config = Buffer.from(JSON.stringify(input), "utf8").toString("base64");
  return `
$cfg = json_decode(base64_decode('${config}'), true);
$db = '\\Illuminate\\Support\\Facades\\DB';
$schema = '\\Illuminate\\Support\\Facades\\Schema';
$crypt = '\\Illuminate\\Support\\Facades\\Crypt';
$str = '\\Illuminate\\Support\\Str';
if (!$schema::hasTable('gitea_apps')) { echo "ERR\\tCoolify has no gitea_apps table – is this Coolify 4.x?\\n"; return; }
$row = $db::table('gitea_apps')->where('name', $cfg['name'])->first();
$data = [
  'name' => $cfg['name'],
  'html_url' => $cfg['htmlUrl'],
  'api_url' => $cfg['apiUrl'],
  'client_id' => $cfg['clientId'],
  'client_secret' => $crypt::encryptString($cfg['clientSecret']),
  'webhook_secret' => $crypt::encryptString($cfg['webhookSecret']),
  'updated_at' => now(),
];
if ($schema::hasColumn('gitea_apps', 'is_system_wide')) { $data['is_system_wide'] = true; }
if ($schema::hasColumn('gitea_apps', 'team_id')) { $data['team_id'] = 0; }
foreach (['access_token', 'token', 'personal_access_token'] as $column) {
  if ($schema::hasColumn('gitea_apps', $column)) { $data[$column] = $crypt::encryptString($cfg['accessToken']); }
}
// The provisioner uses a Gitea personal access token, not an OAuth refresh flow. Coolify's
// GiteaApp::isConnected() requires both access_token and refresh_token, and refreshGiteaToken()
// refreshes unless expires_at is in the future. Store a marker refresh token and a far-future
// expiry so the source is treated as connected without calling the OAuth refresh endpoint.
if ($schema::hasColumn('gitea_apps', 'refresh_token')) { $data['refresh_token'] = $crypt::encryptString($cfg['accessToken']); }
if ($schema::hasColumn('gitea_apps', 'expires_at')) { $data['expires_at'] = time() + 315360000; }
if ($schema::hasColumn('gitea_apps', 'is_connected')) { $data['is_connected'] = true; }
if ($row) {
  $db::table('gitea_apps')->where('id', $row->id)->update($data);
  echo "OK\\t{$row->id}\\t0\\n";
} else {
  if ($schema::hasColumn('gitea_apps', 'uuid')) { $data['uuid'] = (string) $str::uuid(); }
  $data['created_at'] = now();
  $id = $db::table('gitea_apps')->insertGetId($data);
  echo "OK\\t{$id}\\t1\\n";
}
`.trim();
}

export class FakeCoolifyClient implements CoolifyClientLike {
  readonly projects: string[] = [];
  readonly sources: Array<Record<string, unknown>> = [];
  constructor(private readonly secret = "webhook-secret") {}

  async health(): Promise<void> {}

  async ensureProject(name: string): Promise<CoolifyProject> {
    const existing = this.projects.includes(name);
    if (!existing) this.projects.push(name);
    return { id: this.projects.indexOf(name) + 1, name, created: !existing };
  }

  async ensureGiteaSource(input: {
    name: string;
    htmlUrl: string;
    apiUrl: string;
    clientId: string;
    clientSecret: string;
    webhookSecret: string;
    accessToken: string;
  }): Promise<CoolifySourceResult> {
    const existing = this.sources.find((source) => source.name === input.name);
    if (!existing) this.sources.push({ ...input });
    return {
      id: this.sources.length,
      name: input.name,
      created: !existing,
      webhookSecret: this.secret,
    };
  }
}
