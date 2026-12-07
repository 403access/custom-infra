import type { KumaApplier } from "../apply/engine.ts";
import type { DesiredState } from "../desired/state.ts";
import { runOrThrow } from "../platform/command.ts";
import type { CommandRunner } from "../platform/command.ts";

export interface KumaApplyResult {
  admin: "created" | "existing" | "unknown";
  monitorsCreated: string[];
  monitorsUpdated: string[];
  monitorsExisting: string[];
  notification: "created" | "updated" | "existing" | "none";
  output: string[];
}

export interface KumaClientLike extends KumaApplier {
  probe(): Promise<{ needsSetup: boolean }>;
}

const KUMA_SCRIPT = "/tmp/kuma-setup.js";

export class KumaClient implements KumaClientLike {
  constructor(
    private readonly runner: CommandRunner,
    private readonly scriptPath: string,
    private readonly adminPassword: string,
    private readonly container = "uptime-kuma",
    private readonly internalUrl = "http://127.0.0.1:3001",
  ) {}

  private async runJson(payload: unknown): Promise<string> {
    await runOrThrow(this.runner, "docker", [
      "cp",
      this.scriptPath,
      `${this.container}:${KUMA_SCRIPT}`,
    ]);
    return runOrThrow(
      this.runner,
      "docker",
      ["exec", "-i", this.container, "node", KUMA_SCRIPT],
      { stdin: JSON.stringify(payload) },
    );
  }

  async probe(): Promise<{ needsSetup: boolean }> {
    const output = await this.runJson({ url: this.internalUrl, probe: true });
    return { needsSetup: output.trim() === "true" };
  }

  async apply(desired: DesiredState["kuma"]): Promise<KumaApplyResult> {
    const payload: Record<string, unknown> = {
      url: this.internalUrl,
      username: desired.adminUser,
      password: this.adminPassword,
      monitors: desired.monitors,
    };
    // The password travels as JSON on stdin, never as a process argument.
    if (desired.notification) payload.notification = desired.notification;
    const output = await this.runJson(payload);
    return summarize(output);
  }
}

export function summarize(output: string): KumaApplyResult {
  const lines = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const monitorsCreated: string[] = [];
  const monitorsUpdated: string[] = [];
  const monitorsExisting: string[] = [];
  let notification: KumaApplyResult["notification"] = "none";
  let admin: KumaApplyResult["admin"] = "unknown";
  for (const line of lines) {
    if (line.startsWith("monitor added: ")) monitorsCreated.push(line.slice("monitor added: ".length));
    else if (line.startsWith("monitor updated: ")) monitorsUpdated.push(line.slice("monitor updated: ".length));
    else if (line.startsWith("monitor unchanged: ")) monitorsExisting.push(line.slice("monitor unchanged: ".length));
    else if (line.startsWith("monitor exists: ")) monitorsExisting.push(line.slice("monitor exists: ".length));
    else if (line.startsWith("notification added: ")) notification = "created";
    else if (line.startsWith("notification updated: ")) notification = "updated";
    else if (
      line.startsWith("notification unchanged: ") ||
      line.startsWith("notification exists: ")
    ) {
      notification = "existing";
    }
    else if (line.startsWith("admin '")) admin = "created";
    else if (line === "admin already exists") admin = "existing";
  }
  return { admin, monitorsCreated, monitorsUpdated, monitorsExisting, notification, output: lines };
}

/** Test double: records the desired state and the payload sent to Kuma. */
export class FakeKumaClient implements KumaClientLike {
  readonly applied: DesiredState["kuma"][] = [];
  readonly payloads: Array<Record<string, unknown>> = [];
  needsSetup = false;

  async probe(): Promise<{ needsSetup: boolean }> {
    return { needsSetup: this.needsSetup };
  }

  async apply(desired: DesiredState["kuma"]): Promise<KumaApplyResult> {
    this.applied.push(desired);
    this.payloads.push({ ...desired, password: "***" });
    return {
      admin: "existing",
      monitorsCreated: [],
      monitorsUpdated: [],
      monitorsExisting: desired.monitors.map((monitor) => monitor.name),
      notification: desired.notification ? "existing" : "none",
      output: [],
    };
  }
}
