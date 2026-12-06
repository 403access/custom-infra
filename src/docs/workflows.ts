import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { extractMermaidBlocks, normalizeMermaid, validateMermaid } from "./mermaid.ts";
import type { MermaidError } from "./mermaid.ts";

export interface WorkflowEntry {
  id: string;
  title: string;
  file: string;
  /** Index of the mermaid block inside the file (0-based). */
  diagram: number;
  description: string;
  /** Test file that exercises the workflow, relative to the repository root. */
  test: string;
}

export interface WorkflowManifest {
  workflows: WorkflowEntry[];
}

export interface WorkflowProblem {
  id?: string;
  file?: string;
  message: string;
}

export interface WorkflowValidation {
  errors: WorkflowProblem[];
  mermaidErrors: MermaidError[];
  entries: Array<WorkflowEntry & { diagramSource: string }>;
}

const REQUIRED = ["id", "title", "file", "diagram", "description", "test"] as const;

export function loadManifest(path: string): WorkflowManifest {
  const parsed = JSON.parse(readFileSync(path, "utf8")) as WorkflowManifest;
  if (!parsed || !Array.isArray(parsed.workflows)) {
    throw new Error(`${path}: expected { workflows: [] }`);
  }
  return parsed;
}

export function validateWorkflows(root: string, manifest: WorkflowManifest): WorkflowValidation {
  const errors: WorkflowProblem[] = [];
  const mermaidErrors: MermaidError[] = [];
  const entries: WorkflowValidation["entries"] = [];
  const seen = new Set<string>();

  for (const entry of manifest.workflows) {
    for (const key of REQUIRED) {
      if (entry[key] === undefined || entry[key] === "") {
        errors.push({ id: entry.id, message: `missing '${key}'` });
      }
    }
    if (seen.has(entry.id)) errors.push({ id: entry.id, message: "duplicate id" });
    seen.add(entry.id);

    const file = resolve(root, entry.file);
    if (!existsSync(file)) {
      errors.push({ id: entry.id, message: `file not found: ${entry.file}` });
      continue;
    }
    const markdown = readFileSync(file, "utf8");
    const blocks = extractMermaidBlocks(markdown);
    if (blocks.length === 0) {
      errors.push({ id: entry.id, message: "no mermaid block in file" });
      continue;
    }
    const source = blocks[entry.diagram];
    if (!source) {
      errors.push({
        id: entry.id,
        message: `diagram index ${entry.diagram} does not exist (file has ${blocks.length})`,
      });
      continue;
    }
    for (const error of validateMermaid(source, relative(root, file))) mermaidErrors.push(error);
    if (!existsSync(resolve(root, entry.test))) {
      errors.push({ id: entry.id, message: `test file not found: ${entry.test}` });
    }
    if (entry.description.trim().length < 30) {
      errors.push({ id: entry.id, message: "description is too short to be useful" });
    }
    entries.push({ ...entry, diagramSource: normalizeMermaid(source) });
  }

  // Every mermaid diagram in the documentation must be registered.
  for (const file of markdownFiles(join(root, "docs-site", "docs"))) {
    const markdown = readFileSync(file, "utf8");
    const blocks = extractMermaidBlocks(markdown);
    for (const [index, block] of blocks.entries()) {
      const relativeFile = relative(root, file).replace(/\\/g, "/");
      const registered = manifest.workflows.some(
        (entry) => entry.file === relativeFile && entry.diagram === index,
      );
      if (!registered) {
        errors.push({
          file: relativeFile,
          message: `unregistered mermaid block #${index} – add it to docs/workflows/manifest.json`,
        });
      }
      for (const error of validateMermaid(block, relativeFile)) mermaidErrors.push(error);
    }
  }

  return { errors, mermaidErrors, entries };
}

export function markdownFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const result: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) result.push(...markdownFiles(path));
    else if (name.endsWith(".md") || name.endsWith(".mdx")) result.push(path);
  }
  return result.sort();
}

export function snapshotsFor(entries: WorkflowValidation["entries"]): Record<string, string> {
  const snapshots: Record<string, string> = {};
  for (const entry of entries) {
    snapshots[entry.id] = new Bun.CryptoHasher("sha256").update(entry.diagramSource).digest("hex");
  }
  return snapshots;
}
