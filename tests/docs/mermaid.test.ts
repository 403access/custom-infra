import { describe, expect, test } from "bun:test";
import {
  extractMermaidBlocks,
  normalizeMermaid,
  validateMermaid,
} from "../../src/docs/mermaid.ts";

describe("mermaid extraction", () => {
  test("extracts fenced mermaid blocks and ignores other code fences", () => {
    const markdown = [
      "# Doc",
      "```bash",
      "echo hi",
      "```",
      "```mermaid",
      "flowchart LR",
      "  A --> B",
      "```",
      "text",
      "```mermaid",
      "sequenceDiagram",
      "  A->>B: hello",
      "```",
    ].join("\n");
    const blocks = extractMermaidBlocks(markdown);
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toContain("flowchart LR");
    expect(blocks[1]).toContain("sequenceDiagram");
  });
});

describe("mermaid validation", () => {
  test("accepts a flowchart", () => {
    expect(
      validateMermaid("flowchart LR\n  Dev[Developer] -->|push| Git[Gitea]\n  Git --> CI[Coolify]"),
    ).toEqual([]);
  });

  test("accepts a sequence diagram", () => {
    expect(
      validateMermaid(
        "sequenceDiagram\n  participant Dev\n  participant Gitea\n  Dev->>Gitea: git push\n  Gitea-->>Dev: ok",
      ),
    ).toEqual([]);
  });

  test("rejects an empty block", () => {
    expect(validateMermaid("   \n")).toEqual([
      { file: "<inline>", line: 1, message: "empty mermaid block" },
    ]);
  });

  test("rejects an unsupported type", () => {
    const errors = validateMermaid("pie\n  title x");
    expect(errors[0]?.message).toContain("unsupported diagram type");
  });

  test("rejects dangling arrows", () => {
    const errors = validateMermaid("flowchart LR\n  A -->\n  --> B");
    expect(errors.map((error) => error.message)).toContain("arrow without target");
    expect(errors.map((error) => error.message)).toContain("arrow without source");
  });

  test("rejects tabs", () => {
    const errors = validateMermaid("flowchart LR\n\tA --> B");
    expect(errors.some((error) => error.message.includes("tab"))).toBe(true);
  });

  test("rejects an unnamed participant", () => {
    const errors = validateMermaid("sequenceDiagram\n  participant\n  A->>B: x");
    expect(errors.some((error) => error.message.includes("participant"))).toBe(true);
  });

  test("normalizes whitespace for stable snapshots", () => {
    expect(normalizeMermaid("  flowchart LR  \n\n  A --> B  \n")).toBe("flowchart LR\nA --> B");
  });
});
