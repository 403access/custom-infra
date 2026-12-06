import { test } from "bun:test";
import { assertWorkflow } from "./helper.ts";

test("sentry error triage workflow is documented", () => {
  assertWorkflow("sentry-error-triage", ["application", "sentry", "issue", "gitea", "coolify"]);
});
