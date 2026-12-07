import { expect } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadManifest, validateWorkflows } from "../../src/docs/workflows.ts";
import { extractMermaidBlocks, validateMermaid } from "../../src/docs/mermaid.ts";

const root = resolve(import.meta.dir, "../..");
const manifestPath = resolve(root, "docs/workflows/manifest.json");

/**
 * Asserts that a registered diagram is valid and contains the expected content tokens.
 * Returns the containing markdown so callers can assert additional sections.
 */
export function assertDiagram(id: string, expectedTokens: string[]): string {
  const manifest = loadManifest(manifestPath);
  const entry = manifest.workflows.find((workflow) => workflow.id === id);
  expect(entry, `workflow '${id}' is not registered`).toBeDefined();

  const file = resolve(root, entry!.file);
  const markdown = readFileSync(file, "utf8");
  const diagram = extractMermaidBlocks(markdown)[entry!.diagram];
  expect(diagram, `diagram ${entry!.diagram} missing in ${entry!.file}`).toBeDefined();
  expect(validateMermaid(diagram!, entry!.file)).toEqual([]);

  for (const token of expectedTokens) {
    expect(diagram!.toLowerCase()).toContain(token.toLowerCase());
  }
  return markdown;
}

/**
 * Asserts that a workflow is registered, its diagram is valid and the document explains the
 * trigger, the steps and the checks. Expected tokens make the workflow's content testable.
 */
export function assertWorkflow(id: string, expectedTokens: string[]): void {
  const markdown = assertDiagram(id, expectedTokens);

  const manifest = loadManifest(manifestPath);
  const validation = validateWorkflows(root, manifest);
  expect(validation.errors).toEqual([]);
  expect(validation.mermaidErrors).toEqual([]);

  for (const section of ["## Trigger", "## Ablauf", "## Checks"]) {
    expect(markdown).toContain(section);
  }
  expect(markdown.toLowerCase()).toContain("fehlerbilder");
}
