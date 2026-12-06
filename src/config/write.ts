import { chmodSync, readFileSync, statSync, writeFileSync } from "node:fs";

/**
 * Writes a single KEY=value into an environment file without touching the other lines or the
 * file mode. Used for values that only exist after provisioning (for example the Sentry DSN).
 */
export function setEnvValue(file: string, key: string, value: string): void {
  const current = readFileSync(file, "utf8");
  const line = `${key}=${value}`;
  const pattern = new RegExp(`^${key}=.*$`, "m");
  const next = pattern.test(current)
    ? current.replace(pattern, line)
    : `${current.replace(/\s*$/, "")}\n${line}\n`;
  const mode = statSync(file).mode & 0o777;
  writeFileSync(file, next, { mode });
  chmodSync(file, mode);
}

export function getEnvValue(file: string, key: string): string | undefined {
  const current = readFileSync(file, "utf8");
  const match = current.match(new RegExp(`^${key}=(.*)$`, "m"));
  return match?.[1];
}
