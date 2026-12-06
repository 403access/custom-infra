import { test } from "bun:test";
import { assertWorkflow } from "./helper.ts";

test("incident response workflow is documented", () => {
  assertWorkflow("incident-response", ["alert", "triage", "rollback", "hotfix", "postmortem"]);
});
