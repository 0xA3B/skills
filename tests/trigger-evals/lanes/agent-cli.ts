import * as NodeServices from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { Context, Effect, Layer, Sink, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import type { Agent } from "../../../src/skills/index.ts";

// Each agent run reads the current stdout and exits successfully with empty stderr.
// The call history excludes Git and the separate Codex version probe.
export class AgentCli extends Context.Service<
  AgentCli,
  {
    calls: ChildProcess.StandardCommand[];
    stdout: string;
  }
>()("tests/AgentCli") {}

// Each test owns its output and call history. Only Git runs for real, to stage workspace seeds.
export function laneTests(agent: Agent, stdout: string) {
  const services = Layer.effectContext(
    Effect.gen(function* () {
      const real = yield* ChildProcessSpawner.ChildProcessSpawner;
      const cli = AgentCli.of({ calls: [], stdout });
      const spawner = ChildProcessSpawner.make((command) => {
        if (!ChildProcess.isStandardCommand(command)) return Effect.die("Unexpected pipeline");
        if (command.command === "git") return real.spawn(command);
        if (command.command !== agent) return Effect.die(`Unexpected command: ${command.command}`);
        if (agent === "codex" && command.args.length === 1 && command.args[0] === "--version") {
          return Effect.succeed(completed("codex-cli 0.159.3\n"));
        }
        cli.calls.push(command);
        return Effect.succeed(completed(cli.stdout));
      });
      return Context.make(AgentCli, cli).pipe(
        Context.add(ChildProcessSpawner.ChildProcessSpawner, spawner),
      );
    }),
  ).pipe(Layer.provideMerge(NodeServices.layer));
  return layer(services, { buildPerTest: true });
}

function completed(text: string) {
  const code = ChildProcessSpawner.ExitCode(0);
  const stdout = Stream.make(Buffer.from(text));
  return ChildProcessSpawner.makeHandle({
    pid: ChildProcessSpawner.ProcessId(1),
    exitCode: Effect.succeed(code),
    exitStatus: Effect.succeed({ _tag: "Exited", code }),
    isRunning: Effect.succeed(false),
    kill: () => Effect.void,
    stdin: Sink.drain,
    stdout,
    stderr: Stream.empty,
    all: stdout,
    getInputFd: () => Sink.drain,
    getOutputFd: () => Stream.empty,
    unref: Effect.succeed(Effect.void),
  });
}
