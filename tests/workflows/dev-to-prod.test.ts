import { test } from "bun:test";
import { assertWorkflow } from "./helper.ts";

test("dev-to-prod workflow is documented and guarded", () => {
  assertWorkflow("dev-to-prod", ["developer", "ssh", "prod", "remote"]);
});
