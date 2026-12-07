/**
 * Small, dependency-free dotenv parser.
 *
 * Supported syntax:
 *   KEY=value
 *   export KEY=value
 *   KEY="value with spaces"
 *   KEY='literal $value'
 *   # comment
 *
 * Interpolation is intentionally not supported: a configuration value must never be able to
 * expand another secret by accident.
 */
export function parseEnv(text: string): Record<string, string> {
  const values: Record<string, string> = {};
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);

  for (const [index, rawLine] of lines.entries()) {
    const line = rawLine.trim();
    if (line === "" || line.startsWith("#")) continue;

    const withoutExport = line.startsWith("export ") ? line.slice(7).trimStart() : line;
    const eq = withoutExport.indexOf("=");
    if (eq <= 0) {
      throw new EnvParseError(index + 1, "expected KEY=value");
    }

    const key = withoutExport.slice(0, eq).trim();
    if (!/^[A-Z][A-Z0-9_]*$/.test(key)) {
      throw new EnvParseError(index + 1, `invalid variable name '${key}'`);
    }

    let value = withoutExport.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      const quote = value[0];
      value = value.slice(1, -1);
      if (quote === '"') value = value.replace(/\\n/g, "\n").replace(/\\"/g, '"');
      // Shell-style escaped single quotes: 'it'\''s' -> it's. deploy/ops/configure-smtp.sh
      // writes SMTP passwords this way so the same file stays safe for `source` in bash.
      else value = value.split("'\\''").join("'");
    }
    values[key] = value;
  }

  return values;
}

export class EnvParseError extends Error {
  constructor(
    public readonly line: number,
    message: string,
  ) {
    super(`line ${line}: ${message}`);
    this.name = "EnvParseError";
  }
}

/** Reads a value with a default. Empty strings count as unset for optional settings. */
export function str(env: Record<string, string>, key: string, fallback = ""): string {
  const value = env[key];
  return value === undefined ? fallback : value;
}

export function int(env: Record<string, string>, key: string, fallback: number): number {
  const raw = env[key];
  if (raw === undefined || raw.trim() === "") return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed)) {
    throw new Error(`${key} must be an integer (is '${raw}')`);
  }
  return parsed;
}

export function bool(env: Record<string, string>, key: string, fallback: boolean): boolean {
  const raw = env[key];
  if (raw === undefined || raw.trim() === "") return fallback;
  if (raw === "true") return true;
  if (raw === "false") return false;
  throw new Error(`${key} must be true or false (is '${raw}')`);
}

export function list(env: Record<string, string>, key: string): string[] {
  return (env[key] ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}
