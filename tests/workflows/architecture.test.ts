import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadManifest, validateWorkflows } from "../../src/docs/workflows.ts";
import { extractMermaidBlocks } from "../../src/docs/mermaid.ts";

const root = resolve(import.meta.dir, "../..");
const manifestPath = resolve(root, "docs/workflows/manifest.json");

test("architecture diagram is documented, registered and explained", () => {
  const manifest = loadManifest(manifestPath);
  const entry = manifest.workflows.find((workflow) => workflow.id === "architecture");
  expect(entry, "architecture diagram is not registered").toBeDefined();

  const validation = validateWorkflows(root, manifest);
  expect(validation.errors).toEqual([]);
  expect(validation.mermaidErrors).toEqual([]);

  const markdown = readFileSync(resolve(root, entry!.file), "utf8");
  const diagram = extractMermaidBlocks(markdown)[entry!.diagram];
  expect(diagram, "architecture diagram is missing").toBeDefined();

  for (const token of ["gitea", "coolify", "uptime kuma", "deploy-receiver", "prod", "portal"]) {
    expect(diagram!.toLowerCase()).toContain(token);
  }

  for (const section of ["## Komponenten", "## Vertrauensgrenzen", "## Deploymentpfade"]) {
    expect(markdown).toContain(section);
  }
});
