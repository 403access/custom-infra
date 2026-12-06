#!/usr/bin/env bun
/** Read-only security check. Exit code 1 if any error finding fails. */
import { statSync } from "node:fs";
import { loadEnvironment } from "../config/load.ts";
import { BunCommandRunner } from "../platform/command.ts";
import { evaluateSecurity, hasErrors, parseListeningPorts } from "../ops/security.ts";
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

let configMode: number | undefined;
try {
  configMode = statSync(config.sourceFile).mode & 0o777;
} catch {
  configMode = undefined;
}

let publicPorts: number[] | undefined;
try {
  const runner = new BunCommandRunner();
  const result = await runner.run("ss", ["-ltn"]);
  if (result.code === 0) publicPorts = parseListeningPorts(result.stdout);
} catch {
  publicPorts = undefined;
}

const findings = evaluateSecurity({
  config,
  ...(configMode === undefined ? {} : { configMode }),
  ...(publicPorts === undefined ? {} : { publicPorts }),
});

if (args.json) {
  console.log(JSON.stringify({ environment: args.env, findings }, null, 2));
} else {
  for (const finding of findings) {
    console.log(
      `${finding.ok ? "OK  " : finding.severity === "error" ? "FAIL" : "WARN"} ${finding.id}: ${finding.message}`,
    );
  }
}
if (hasErrors(findings)) process.exit(1);
