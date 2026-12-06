#!/usr/bin/env bun
/** Prints the redacted apply plan. No side effects. */
import { loadEnvironment } from "../config/load.ts";
import { buildPlan } from "../desired/plan.ts";
import { safeJson, secretValues } from "../lib/redact.ts";
import type { EnvironmentName } from "../config/types.ts";

function parse(argv: string[]): { env: EnvironmentName; json: boolean } {
  let env: EnvironmentName = "dev";
  let json = false;
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--env") {
      const value = argv[++index];
      if (value !== "dev" && value !== "prod") throw new Error("--env needs dev or prod");
      env = value;
    } else if (argv[index] === "--json") {
      json = true;
    } else {
      throw new Error(`unknown argument '${argv[index]}'`);
    }
  }
  return { env, json };
}

const args = parse(process.argv.slice(2));
const config = loadEnvironment(args.env);
const plan = buildPlan(config);

if (args.json) {
  console.log(safeJson(plan, secretValues(config as unknown as Record<string, unknown>)));
} else {
  console.log(`Plan for ${plan.environment}: ${plan.actions.length} action(s)`);
  for (const action of plan.actions) {
    console.log(`  ${action.system.padEnd(8)} ${action.kind.padEnd(28)} ${action.id}`);
  }
  console.log(
    `Summary: ${Object.entries(plan.summary)
      .map(([system, count]) => `${system}=${count}`)
      .join(" ")}`,
  );
}
