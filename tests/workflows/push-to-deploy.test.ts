import { expect, test } from "bun:test";
import { assertDiagram, assertWorkflow } from "./helper.ts";

test("push-to-deploy workflow is documented and wired", () => {
  assertWorkflow("push-to-deploy", ["developer", "gitea", "coolify", "webhook", "application"]);
});

test("main merge deploy sequence is documented", () => {
  const markdown = assertDiagram("main-deploy-sequence", [
    "gitea",
    "receiver",
    "docker save",
    "127.0.0.1:8088",
    "previous",
  ]);
  expect(markdown).toContain("### Merge auf `main`: Ablauf im Detail");
  expect(markdown).toContain("202 queued");
});

test("main merge documents what happens to production data", () => {
  const markdown = assertDiagram("main-deploy-data", [
    "live-db",
    "/var/lib/bestellportal",
    "live.env",
    "migration",
    "pre-deploy-dump",
  ]);
  expect(markdown).toContain("### Was passiert mit den PROD-Daten?");
  expect(markdown).toContain("Keine Migration und kein Pre-Deploy-Dump");
  expect(markdown).toContain("Rollback umfasst nur den Code");
});
