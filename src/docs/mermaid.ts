/**
 * A deliberately small Mermaid validator.
 *
 * It does not try to render Mermaid. It catches the mistakes that break diagrams in practice:
 * empty blocks, unknown diagram types, tabs, dangling arrows and malformed participant lines.
 * Rendering itself is covered by the Docusaurus build.
 */
export interface MermaidError {
  file: string;
  line: number;
  message: string;
}

const DIAGRAM_START = /^(flowchart|graph|sequenceDiagram|stateDiagram-v2|classDiagram|erDiagram)\b/;

export function extractMermaidBlocks(markdown: string): string[] {
  const blocks: string[] = [];
  const lines = markdown.split(/\r?\n/);
  let inBlock = false;
  let current: string[] = [];
  let fence = "";
  for (const line of lines) {
    const trimmed = line.trim();
    if (!inBlock && trimmed.startsWith("```")) {
      fence = trimmed.slice(3).trim().split(/\s+/)[0] ?? "";
      if (fence === "mermaid") {
        inBlock = true;
        current = [];
      }
      continue;
    }
    if (inBlock && trimmed === "```") {
      blocks.push(current.join("\n"));
      inBlock = false;
      current = [];
      continue;
    }
    if (inBlock) current.push(line);
  }
  if (inBlock) blocks.push(current.join("\n"));
  return blocks;
}

export function validateMermaid(source: string, file = "<inline>"): MermaidError[] {
  const errors: MermaidError[] = [];
  const lines = source.split(/\r?\n/);
  const first = lines.find((line) => line.trim() !== "" && !line.trim().startsWith("%%"));
  if (!first) {
    return [{ file, line: 1, message: "empty mermaid block" }];
  }
  const type = first.trim().split(/\s+/)[0] ?? "";
  if (!DIAGRAM_START.test(first.trim())) {
    errors.push({ file, line: 1, message: `unsupported diagram type '${type}'` });
  }
  if (!/^(flowchart|graph|sequenceDiagram|stateDiagram-v2|classDiagram|erDiagram)\b/.test(first.trim())) {
    return errors;
  }

  const body = lines.slice(lines.indexOf(first) + 1);
  const isFlow = /^(flowchart|graph)\b/.test(first.trim());
  const isSequence = type === "sequenceDiagram";

  for (const [index, raw] of body.entries()) {
    const lineNumber = lines.indexOf(first) + index + 2;
    const line = raw.trim();
    if (line === "" || line.startsWith("%%")) continue;
    if (raw.includes("\t")) {
      errors.push({ file, line: lineNumber, message: "tab character is not allowed" });
    }
    if (isFlow) {
      // Dangling arrows such as "A -->" or "--> B" are a common copy/paste mistake.
      const dangling = line.match(/(?:-->|-.->|==>|---)\s*$/);
      if (dangling) errors.push({ file, line: lineNumber, message: "arrow without target" });
      if (/^(?:-->|-.->|==>|---)/.test(line)) {
        errors.push({ file, line: lineNumber, message: "arrow without source" });
      }
    }
    if (isSequence) {
      if (/^(?:participant|actor)\b/.test(line) && !/^(?:participant|actor)\s+\S+/.test(line)) {
        errors.push({ file, line: lineNumber, message: "participant without a name" });
      }
      if (/(?:->>|-->>|->|-->)\s*$/.test(line)) {
        errors.push({ file, line: lineNumber, message: "message arrow without target" });
      }
    }
  }

  if (body.filter((line) => line.trim() && !line.trim().startsWith("%%")).length === 0) {
    errors.push({ file, line: 1, message: "diagram has no body" });
  }
  return errors;
}

export function normalizeMermaid(source: string): string {
  return source
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}
