import { afterEach, describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getEnvValue, setEnvValue } from "../../src/config/write.ts";

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function file(content: string, mode = 0o600): string {
  const dir = mkdtempSync(join(tmpdir(), "platform-env-"));
  dirs.push(dir);
  const path = join(dir, "test.env");
  writeFileSync(path, content, { mode });
  chmodSync(path, mode);
  return path;
}

describe("environment file writeback", () => {
  test("replaces an existing value and keeps the rest", () => {
    const path = file("A=1\nSENTRY_DSN=\nB=2\n");
    setEnvValue(path, "SENTRY_DSN", "https://key@sentry.example/1");
    expect(readFileSync(path, "utf8")).toBe(
      "A=1\nSENTRY_DSN=https://key@sentry.example/1\nB=2\n",
    );
    expect(getEnvValue(path, "SENTRY_DSN")).toBe("https://key@sentry.example/1");
  });

  test("appends a missing key", () => {
    const path = file("A=1\n");
    setEnvValue(path, "SENTRY_DSN", "https://key@sentry.example/1");
    expect(getEnvValue(path, "SENTRY_DSN")).toBe("https://key@sentry.example/1");
    expect(getEnvValue(path, "A")).toBe("1");
  });

  test("does not widen file permissions", () => {
    const path = file("A=1\n", 0o600);
    setEnvValue(path, "A", "2");
    // Windows does not model Unix permission bits; the assertion is meaningful on Linux/CI.
    if (process.platform !== "win32") {
      expect(statSync(path).mode & 0o777).toBe(0o600);
    }
  });
});
