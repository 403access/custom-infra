import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadManifest, validateWorkflows } from "../../src/docs/workflows.ts";
import { extractMermaidBlocks } from "../../src/docs/mermaid.ts";
import { assertDiagram } from "./helper.ts";

const root = resolve(import.meta.dir, "../..");
const manifestPath = resolve(root, "docs/workflows/manifest.json");

test("production runbook diagram is documented, registered and explained", () => {
  const manifest = loadManifest(manifestPath);
  const entry = manifest.workflows.find((workflow) => workflow.id === "production");
  expect(entry, "production diagram is not registered").toBeDefined();

  const validation = validateWorkflows(root, manifest);
  expect(validation.errors).toEqual([]);
  expect(validation.mermaidErrors).toEqual([]);

  const markdown = readFileSync(resolve(root, entry!.file), "utf8");
  const diagram = extractMermaidBlocks(markdown)[entry!.diagram];
  expect(diagram, "production diagram is missing").toBeDefined();

  for (const token of ["gitea", "receiver", "docker save", "mariadb", "nginx", "portal"]) {
    expect(diagram!.toLowerCase()).toContain(token);
  }

  for (const section of ["## Architektur", "## Deploy: PR-Merge auf `main`", "## Rollback"]) {
    expect(markdown).toContain(section);
  }
  expect(markdown).toContain("Direkte Pushes auf `main`");
});

test("production deploy sequence and data behaviour are documented", () => {
  const markdown = assertDiagram("production-deploy-sequence", [
    "gitea",
    "receiver",
    "docker save",
    "mariadb",
    "127.0.0.1:8088",
    "previous",
  ]);

  expect(markdown).toContain("### Deploy-Sequenz");
  expect(markdown).toContain("### Was passiert mit den Daten?");
  expect(markdown).toContain("Keine Schema-Migration");
  expect(markdown).toContain("Kein Pre-Deploy-Dump");
  expect(markdown).toContain("Code-Rollback schützt keine Daten");
});
