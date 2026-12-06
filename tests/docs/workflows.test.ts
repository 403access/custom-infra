import { describe, expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  loadManifest,
  markdownFiles,
  snapshotsFor,
  validateWorkflows,
} from "../../src/docs/workflows.ts";
import { extractMermaidBlocks } from "../../src/docs/mermaid.ts";

const root = resolve(import.meta.dir, "../..");
const manifestPath = resolve(root, "docs/workflows/manifest.json");
const snapshotPath = resolve(root, "tests/docs/snapshots.json");

describe("workflow documentation", () => {
  test("the manifest and every registered diagram are valid", () => {
    const validation = validateWorkflows(root, loadManifest(manifestPath));
    expect(validation.errors).toEqual([]);
    expect(validation.mermaidErrors).toEqual([]);
  });

  test("every mermaid block in the docs is registered in the manifest", () => {
    const manifest = loadManifest(manifestPath);
    const registered = new Set(manifest.workflows.map((entry) => `${entry.file}#${entry.diagram}`));
    const found: string[] = [];
    for (const file of markdownFiles(resolve(root, "docs-site", "docs"))) {
      const blocks = extractMermaidBlocks(readFileSync(file, "utf8"));
      blocks.forEach((_block, index) => {
        found.push(`${file.replace(root, "").replace(/\\/g, "/").replace(/^\//, "")}#${index}`);
      });
    }
    for (const key of found) expect(registered.has(key)).toBe(true);
  });

  test("diagram snapshots are stable (UPDATE_SNAPSHOTS=1 to refresh)", () => {
    const validation = validateWorkflows(root, loadManifest(manifestPath));
    const actual = snapshotsFor(validation.entries);
    if (process.env.UPDATE_SNAPSHOTS === "1") {
      writeFileSync(snapshotPath, `${JSON.stringify({ workflows: actual }, null, 2)}\n`);
    }
    const stored = (
      JSON.parse(readFileSync(snapshotPath, "utf8")) as { workflows: Record<string, string> }
    ).workflows;
    expect(actual).toEqual(stored);
  });

  test("every registered workflow has a title, description and a test file", () => {
    const manifest = loadManifest(manifestPath);
    for (const entry of manifest.workflows) {
      expect(entry.title.length).toBeGreaterThan(3);
      expect(entry.description.length).toBeGreaterThan(30);
      expect(entry.test.startsWith("tests/workflows/")).toBe(true);
    }
  });
});
