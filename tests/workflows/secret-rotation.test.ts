import { test } from "bun:test";
import { assertWorkflow } from "./helper.ts";

test("secret rotation workflow is documented", () => {
  assertWorkflow("secret-rotation", ["administrator", "environment file", "platform cli", "credential"]);
});
