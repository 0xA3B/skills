import { execFile } from "node:child_process";
import path from "node:path";
import type { Writable } from "node:stream";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type ScriptResult = { exitCode: number; stdout: string; stderr: string };

// Delivers optional input to a child's stdin and closes it, ignoring EPIPE and ECONNRESET when the
// child exits before reading standard input.
export function writeStdin(stdin: Writable | null, input?: string): void {
  if (!stdin) {
    return;
  }
  stdin.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code !== "EPIPE" && error.code !== "ECONNRESET") {
      throw error;
    }
  });
  stdin.end(input || undefined);
}

// Runs an executable to completion with exactly the given environment and reports its exit code
// instead of throwing on a nonzero one. Standard input is `input`, or empty.
export async function runScript(
  file: string,
  args: string[],
  options: { cwd?: string; env: NodeJS.ProcessEnv; input?: string | undefined },
): Promise<ScriptResult> {
  try {
    const running = execFileAsync(file, args, { cwd: options.cwd, env: options.env });
    writeStdin(running.child.stdin, options.input);
    const { stdout, stderr } = await running;
    return { exitCode: 0, stdout, stderr };
  } catch (caught: unknown) {
    const failure = caught as { code: number; stdout: string; stderr: string };
    return { exitCode: failure.code, stdout: failure.stdout, stderr: failure.stderr };
  }
}

// The environment with `bin` searched before every other PATH directory, so a stub executable in
// it replaces the real tool.
export function withStubsOnPath(env: NodeJS.ProcessEnv, bin: string): NodeJS.ProcessEnv {
  return { ...env, PATH: `${bin}${path.delimiter}${env["PATH"] ?? ""}` };
}
