import { SECRET_VARIABLES } from "../config/schema.ts";

const KEY_RE = /(password|passwd|secret|token|api[_-]?key|authorization)/i;

const PLACEHOLDER = "***";

/** Replaces known secret variable values and common token shapes. */
export function redact(
  value: unknown,
  secrets: Iterable<string> = [],
): unknown {
  const known = [...secrets].filter((secret) => secret.length >= 6);
  const visit = (input: unknown): unknown => {
    if (typeof input === "string") {
      let output = input;
      for (const secret of known) output = output.split(secret).join(PLACEHOLDER);
      output = output.replace(
        /((?:password|passwd|secret|token|api[_-]?key|authorization)(?:["']?\s*[:=]\s*))([^\s,;"'}]+)/gi,
        "$1***",
      );
      output = output.replace(/(Bearer\s+)([A-Za-z0-9._~+/=-]{8,})/g, "$1***");
      output = output.replace(/(Basic\s+)([A-Za-z0-9+/=]{8,})/g, "$1***");
      return output;
    }
    if (Array.isArray(input)) return input.map(visit);
    if (input && typeof input === "object") {
      return Object.fromEntries(
        Object.entries(input as Record<string, unknown>).map(([key, entry]) => [
          key,
          SECRET_VARIABLES.has(key) || KEY_RE.test(key) ? PLACEHOLDER : visit(entry),
        ]),
      );
    }
    return input;
  };
  return visit(value);
}

export function secretValues(config: Record<string, unknown>): string[] {
  const found: string[] = [];
  const walk = (value: unknown): void => {
    if (typeof value === "string") {
      if (value.length >= 6 && !value.startsWith("http")) found.push(value);
      return;
    }
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    if (value && typeof value === "object") {
      for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
        if (
          (SECRET_VARIABLES.has(key) || KEY_RE.test(key)) &&
          typeof entry === "string" &&
          entry.length >= 6
        ) {
          found.push(entry);
        } else {
          walk(entry);
        }
      }
    }
  };
  walk(config);
  return found;
}

/** Log-safe JSON. */
export function safeJson(value: unknown, secrets: Iterable<string> = []): string {
  return JSON.stringify(redact(value, secrets), null, 2);
}
