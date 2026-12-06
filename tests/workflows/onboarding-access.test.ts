import { test } from "bun:test";
import { assertWorkflow } from "./helper.ts";

test("onboarding and access workflow is documented", () => {
  assertWorkflow("onboarding-access", ["developer", "gitea", "coolify", "sentry", "ssh"]);
});
