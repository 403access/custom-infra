import { parseEnv } from "./env.ts";
import { toStackConfig, validateConfig } from "./schema.ts";
import type { EnvironmentName, StackConfig, ValidationOptions } from "./types.ts";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export class ConfigError extends Error {
  constructor(
    message: string,
    public readonly details: Array<{ variable: string; message: string }> = [],
  ) {
    super(message);
    this.name = "ConfigError";
  }
}

export interface LoadOptions extends ValidationOptions {
  /** Environment that the file must declare. Prevents mixing dev and prod files up. */
  expectedEnvironment?: EnvironmentName;
  /** Overlay process env, useful for secrets injected by CI/SSH. */
  envOverrides?: Record<string, string | undefined>;
}

export function loadConfigFile(path: string, options: LoadOptions = {}): StackConfig {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    throw new ConfigError(`configuration file not found: ${path}`);
  }

  let env: Record<string, string>;
  try {
    env = parseEnv(text);
  } catch (error) {
    throw new ConfigError(`cannot parse ${path}: ${(error as Error).message}`);
  }

  if (options.envOverrides) {
    for (const [key, value] of Object.entries(options.envOverrides)) {
      if (value !== undefined) env[key] = value;
    }
  }

  const config = toStackConfig(env, path);
  if (options.expectedEnvironment && config.environment !== options.expectedEnvironment) {
    throw new ConfigError(
      `${path} declares ENVIRONMENT=${config.environment}, expected ${options.expectedEnvironment}. ` +
        `Refusing to apply the wrong configuration to a server.`,
    );
  }

  const errors = validateConfig(config, options);
  if (errors.length > 0) {
    const details = errors.map((error) => `${error.variable}: ${error.message}`).join("; ");
    throw new ConfigError(`${path}: ${details}`, errors);
  }
  return config;
}

/** Resolves `config/environments/<env>.env` relative to the repository root. */
export function environmentFile(env: EnvironmentName, root = process.cwd()): string {
  return resolve(root, "config", "environments", `${env}.env`);
}

export function loadEnvironment(
  env: EnvironmentName,
  root = process.cwd(),
  options: Omit<LoadOptions, "expectedEnvironment"> = {},
): StackConfig {
  return loadConfigFile(environmentFile(env, root), {
    ...options,
    expectedEnvironment: env,
  });
}
