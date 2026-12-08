import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadManifest, validateWorkflows } from "../../src/docs/workflows.ts";
import { extractMermaidBlocks } from "../../src/docs/mermaid.ts";

const root = resolve(import.meta.dir, "../..");
const manifestPath = resolve(root, "docs/workflows/manifest.json");

test("migration runbook diagram is registered, valid and explained", () => {
  const manifest = loadManifest(manifestPath);
  const entry = manifest.workflows.find((workflow) => workflow.id === "migration-test-consolidation");
  expect(entry, "migration diagram is not registered").toBeDefined();

  const validation = validateWorkflows(root, manifest);
  expect(validation.errors).toEqual([]);
  expect(validation.mermaidErrors).toEqual([]);

  const markdown = readFileSync(resolve(root, entry!.file), "utf8");
  const diagram = extractMermaidBlocks(markdown)[entry!.diagram];
  expect(diagram, "migration diagram is missing").toBeDefined();

  for (const token of ["intern", "gitea", "coolify", "receiver", "builder", "test", "prod"]) {
    expect(diagram!.toLowerCase()).toContain(token);
  }

  for (const section of ["## Zielbild", "## Phasen", "## Rollback", "## Datenmigration"]) {
    expect(markdown).toContain(section);
  }
  expect(markdown).toContain("servicetest");
  expect(markdown).toContain("synthetische Testdaten");
});
