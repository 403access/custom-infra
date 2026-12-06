import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BunCommandRunner, FakeCommandRunner, runOrThrow } from "../../src/platform/command.ts";
import { readState, updateState, writeState } from "../../src/platform/state.ts";

const dirs: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "platform-unit-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe("command runner", () => {
  test("real runner captures stdout and exit code", async () => {
    const runner = new BunCommandRunner();
    const result = await runner.run("bun", ["-e", "console.log('hello from bun')"]);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("hello from bun");
  });

  test("real runner supports stdin", async () => {
    const runner = new BunCommandRunner();
    const result = await runner.run(
      "bun",
      ["-e", "process.stdin.on('data', d => process.stdout.write(d))"],
      { stdin: "piped input" },
    );
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("piped input");
  });

  test("runOrThrow includes stderr in the error", async () => {
    const runner = new FakeCommandRunner(() => ({ code: 2, stderr: "docker not running" }));
    await expect(runOrThrow(runner, "docker", ["info"])).rejects.toThrow(/docker not running/);
  });

  test("fake runner records commands and stdin", async () => {
    const runner = new FakeCommandRunner(() => ({ stdout: "ok" }));
    await runner.run("docker", ["exec", "-i", "x", "node"], { stdin: "{}" });
    expect(runner.calls).toEqual([{ command: "docker", args: ["exec", "-i", "x", "node"], stdin: "{}" }]);
  });
});

describe("state store", () => {
  test("writes, reads and updates JSON state", () => {
    const dir = tempDir();
    expect(readState(dir, "missing.json")).toBeUndefined();
    writeState(dir, "state.json", { a: 1 });
    expect(readState(dir, "state.json")).toEqual({ a: 1 });
    const updated = updateState<{ a: number; b: number }>(dir, "state.json", { b: 2 });
    expect(updated).toEqual({ a: 1, b: 2 });
    expect(readState(dir, "state.json")).toEqual({ a: 1, b: 2 });
  });

  test("invalid JSON behaves like missing state", () => {
    const dir = tempDir();
    writeFileSync(join(dir, "broken.json"), "{not json");
    expect(readState(dir, "broken.json")).toBeUndefined();
  });
});
