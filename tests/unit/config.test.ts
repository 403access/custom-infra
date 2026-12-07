import { describe, expect, test } from "bun:test";
import { parseEnv, int, bool, list, EnvParseError } from "../../src/config/env.ts";
import { loadConfigFile } from "../../src/config/load.ts";
import { validateConfig, toStackConfig } from "../../src/config/schema.ts";
import { deriveEndpoints } from "../../src/config/urls.ts";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "../..");

test("parses comments, export, quoted values and blank lines", () => {
  const env = parseEnv(`
    # comment
    export FOO=bar
    QUOTED="hello world"
    SINGLE='literal $value'
    ESCAPED='pa'\\''ss$word'
    EMPTY=
    WITH_EQUALS=a=b
  `);
  expect(env).toEqual({
    FOO: "bar",
    QUOTED: "hello world",
    SINGLE: "literal $value",
    ESCAPED: "pa'ss$word",
    EMPTY: "",
    WITH_EQUALS: "a=b",
  });
});

test("rejects malformed lines with a line number", () => {
  expect(() => parseEnv("A=1\nBROKEN\n")).toThrow(EnvParseError);
  try {
    parseEnv("A=1\nBROKEN\n");
  } catch (error) {
    expect((error as EnvParseError).line).toBe(2);
  }
});

test("typed helpers", () => {
  const env = { N: "42", B: "true", L: "a, b,,c" };
  expect(int(env, "N", 0)).toBe(42);
  expect(bool(env, "B", false)).toBe(true);
  expect(list(env, "L")).toEqual(["a", "b", "c"]);
  expect(() => bool({ B: "yes" }, "B", false)).toThrow();
  expect(() => int({ N: "1.5" }, "N", 0)).toThrow();
});

test("loads the DEV example and derives consistent endpoints", () => {
  const config = loadConfigFile(resolve(root, "config/environments/dev.example.env"), {
    expectedEnvironment: "dev",
    allowPlaceholders: true,
  });
  const endpoints = deriveEndpoints(config);
  expect(config.environment).toBe("dev");
  expect(config.deployOrigin).toBe("dev");
  expect(endpoints.giteaPublic).toBe("https://gitea.dev.platform.example.com");
  expect(endpoints.coolifyPublic).toBe("https://coolify.dev.platform.example.com");
  expect(endpoints.kumaPublic).toBe("https://uptime.dev.platform.example.com");
  expect(endpoints.sentryPublic).toBe("https://sentry.dev.platform.example.com");
  expect(endpoints.giteaOAuthRedirect).toBe(
    "https://coolify.dev.platform.example.com/webhooks/source/gitea/redirect",
  );
  expect(endpoints.giteaWebhook).toBe("http://coolify:8080/webhooks/source/gitea/events");
  expect(endpoints.coolifySourceApi).toBe("http://gitea:3000/api/v1");
});

test("loads the PROD example independently", () => {
  const config = loadConfigFile(resolve(root, "config/environments/prod.example.env"), {
    expectedEnvironment: "prod",
    allowPlaceholders: true,
  });
  expect(config.environment).toBe("prod");
  expect(config.publicDomain).toBe("platform.example.com");
  expect(config.dataDir).toBe("/data");
});

test("refuses to load the wrong environment file", () => {
  expect(() =>
    loadConfigFile(resolve(root, "config/environments/dev.example.env"), {
      expectedEnvironment: "prod",
      allowPlaceholders: true,
    }),
  ).toThrow(/declares ENVIRONMENT=dev, expected prod/);
});

test("reports duplicate and reserved ports", () => {
  const env = {
    ENVIRONMENT: "dev",
    SERVER_IP: "10.0.0.1",
    PUBLIC_DOMAIN: "dev.example.com",
    GITEA_HTTP_PORT: "3000",
    COOLIFY_PORT: "3000",
    KUMA_PORT: "80",
    SENTRY_PORT: "9000",
    GITEA_ADMIN_EMAIL: "a@example.com",
    COOLIFY_ROOT_EMAIL: "a@example.com",
    SENTRY_ADMIN_EMAIL: "a@example.com",
  };
  const config = toStackConfig(env, "test.env");
  const errors = validateConfig(config, { allowPlaceholders: true });
  const variables = errors.map((error) => error.variable);
  expect(variables).toContain("COOLIFY_PORT");
  expect(variables).toContain("KUMA_PORT");
});

test("rejects a non-dev deploy origin", () => {
  const config = toStackConfig({ ENVIRONMENT: "prod", DEPLOY_ORIGIN: "prod" }, "test.env");
  const errors = validateConfig(config, { allowPlaceholders: true });
  expect(errors.some((error) => error.variable === "DEPLOY_ORIGIN")).toBe(true);
});

test("requires strong secrets outside example mode", () => {
  const config = toStackConfig(
    {
      ENVIRONMENT: "dev",
      DEPLOY_ORIGIN: "dev",
      SERVER_IP: "10.0.0.1",
      PUBLIC_DOMAIN: "dev.example.com",
      GITEA_ADMIN_EMAIL: "a@example.com",
      COOLIFY_ROOT_EMAIL: "a@example.com",
      SENTRY_ADMIN_EMAIL: "a@example.com",
      GITEA_ADMIN_PASSWORD: "weak",
      COOLIFY_ROOT_PASSWORD: "weak",
      KUMA_ADMIN_PASSWORD: "weak",
      SENTRY_ADMIN_PASSWORD: "weak",
      PROD_SSH_HOST: "10.0.0.2",
    },
    "test.env",
  );
  const errors = validateConfig(config, { allowPlaceholders: false });
  expect(errors.filter((error) => error.variable.endsWith("PASSWORD")).length).toBe(4);
});
