import { test } from "bun:test";
import { assertWorkflow } from "./helper.ts";

test("monitoring and alerting workflow is documented", () => {
  assertWorkflow("monitoring-alerting", ["uptime kuma", "gitea", "coolify", "sentry", "alert", "mail"]);
});
