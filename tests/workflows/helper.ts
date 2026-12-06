import { expect } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadManifest, validateWorkflows } from "../../src/docs/workflows.ts";
import { extractMermaidBlocks, validateMermaid } from "../../src/docs/mermaid.ts";

const root = resolve(import.meta.dir, "../..");
const manifestPath = resolve(root, "docs/workflows/manifest.json");

/**
 * Asserts that a workflow is registered, its diagram is valid and the document explains the
 * trigger, the steps and the checks. Expected tokens make the workflow's content testable.
 */
export function assertWorkflow(id: string, expectedTokens: string[]): void {
  const manifest = loadManifest(manifestPath);
  const entry = manifest.workflows.find((workflow) => workflow.id === id);
  expect(entry, `workflow '${id}' is not registered`).toBeDefined();

  const validation = validateWorkflows(root, manifest);
  expect(validation.errors).toEqual([]);
  expect(validation.mermaidErrors).toEqual([]);

  const file = resolve(root, entry!.file);
  const markdown = readFileSync(file, "utf8");
  const blocks = extractMermaidBlocks(markdown);
  const diagram = blocks[entry!.diagram];
  expect(diagram, `diagram ${entry!.diagram} missing in ${entry!.file}`).toBeDefined();
  expect(validateMermaid(diagram!, entry!.file)).toEqual([]);

  for (const token of expectedTokens) {
    expect(diagram!.toLowerCase()).toContain(token.toLowerCase());
  }

  for (const section of ["## Trigger", "## Ablauf", "## Checks"]) {
    expect(markdown).toContain(section);
  }
  expect(markdown.toLowerCase()).toContain("fehlerbilder");
}
