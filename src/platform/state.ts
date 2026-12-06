import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Small JSON state store for values that cannot be read back from an API (OAuth client secret). */
export function readState<T>(dir: string, name: string): T | undefined {
  const file = join(dir, name);
  if (!existsSync(file)) return undefined;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return undefined;
  }
}

export function writeState(dir: string, name: string, value: unknown): void {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, name);
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
}

export function updateState<T extends Record<string, unknown>>(
  dir: string,
  name: string,
  patch: Partial<T>,
): T {
  const current = readState<T>(dir, name) ?? ({} as T);
  const next = { ...current, ...patch } as T;
  writeState(dir, name, next);
  return next;
}
