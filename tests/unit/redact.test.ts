import { describe, expect, test } from "bun:test";
import { redact, safeJson, secretValues } from "../../src/lib/redact.ts";

describe("redaction", () => {
  test("replaces known secret values", () => {
    const output = redact("token=super-secret-value", ["super-secret-value"]);
    expect(output).toBe("token=***");
  });

  test("redacts password and bearer patterns", () => {
    const output = redact("password=hunter2 Bearer abcdefghijklmnop");
    expect(output).not.toContain("hunter2");
    expect(output).not.toContain("abcdefghijklmnop");
    expect(output).toContain("***");
  });

  test("redacts secret-typed object keys recursively", () => {
    const value = {
      coolify: { rootPassword: "p", apiToken: "t" },
      list: [{ GITEA_ADMIN_PASSWORD: "x" }],
    };
    const output = safeJson(value);
    expect(output).not.toContain('"p"');
    expect(output).not.toContain('"t"');
    expect(output).not.toContain('"x"');
    expect(output).toContain("***");
  });

  test("collects secret values but ignores URLs", () => {
    const values = secretValues({
      GITEA_ADMIN_PASSWORD: "same-secret",
      coolify: { apiToken: "token-value" },
      url: "https://example.com",
    });
    expect(values).toContain("same-secret");
    expect(values).toContain("token-value");
    expect(values).not.toContain("https://example.com");
  });
});
