import { test } from "bun:test";
import { assertWorkflow } from "./helper.ts";

test("push-to-deploy workflow is documented and wired", () => {
  assertWorkflow("push-to-deploy", ["developer", "gitea", "coolify", "webhook", "application"]);
});
