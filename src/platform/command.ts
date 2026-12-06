/**
 * Command execution boundary. Real runs use Bun.spawn; tests use a recording fake.
 * This keeps Docker/SSH details out of the desired-state logic.
 */
export interface CommandResult {
  code: number;
  stdout: string;
  stderr: string;
}

export interface CommandOptions {
  stdin?: string;
  env?: Record<string, string>;
  cwd?: string;
}

export interface CommandRunner {
  run(command: string, args: string[], options?: CommandOptions): Promise<CommandResult>;
}

export class BunCommandRunner implements CommandRunner {
  async run(command: string, args: string[], options: CommandOptions = {}): Promise<CommandResult> {
    const proc = Bun.spawn([command, ...args], {
      stdin: options.stdin === undefined ? "ignore" : new Blob([options.stdin]),
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, ...options.env },
      ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    return { code, stdout, stderr };
  }
}

export class FakeCommandRunner implements CommandRunner {
  readonly calls: Array<{ command: string; args: string[]; stdin?: string }> = [];
  constructor(
    private readonly handler: (
      command: string,
      args: string[],
      stdin?: string,
    ) => Partial<CommandResult> | void = () => ({}),
  ) {}

  async run(command: string, args: string[], options: CommandOptions = {}): Promise<CommandResult> {
    this.calls.push({ command, args, ...(options.stdin === undefined ? {} : { stdin: options.stdin }) });
    const result = this.handler(command, args, options.stdin) ?? {};
    return { code: result.code ?? 0, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
  }
}

export async function runOrThrow(
  runner: CommandRunner,
  command: string,
  args: string[],
  options?: CommandOptions,
): Promise<string> {
  const result = await runner.run(command, args, options);
  if (result.code !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed (${result.code}): ${result.stderr.trim() || result.stdout.trim()}`,
    );
  }
  return result.stdout;
}
