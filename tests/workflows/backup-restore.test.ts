import { test } from "bun:test";
import { assertWorkflow } from "./helper.ts";

test("backup and restore workflow is documented", () => {
  assertWorkflow("backup-restore", ["backup", "data archive", "offsite", "restore", "verify"]);
});
