import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, Result } from "effect";
import { CliConfig, CliOutput, Command, GlobalFlag } from "effect/cli";

import { causeMessage } from "./error-message.ts";

export type CliIO = {
  cwd: string;
  log: (line: string) => void;
  error: (line: string) => void;
};

// Run commands here so one Node layer supplies all their operations
// (docs/adr/0010-effect-owns-command-execution.md).
export function runCli(
  command: (
    args: readonly string[],
    io: CliIO,
  ) => Effect.Effect<number, never, NodeServices.NodeServices>,
): Promise<number> {
  return Effect.runPromise(
    command(process.argv.slice(2), {
      cwd: process.cwd(),
      log: console.log,
      error: console.error,
    }).pipe(
      Effect.provide(NodeServices.layer),
      Effect.catchCause((cause) =>
        Effect.sync(() => {
          console.error(causeMessage(cause));
          return 1;
        }),
      ),
    ),
  );
}

const formatter = CliOutput.defaultFormatter({ colors: false });
// These repository scripts have no release version and must run without interactive prompts.
const config = CliConfig.make({ builtIns: [GlobalFlag.Help] });

// Effect CLI handles help without invoking the command. Only the handler can set a
// nonzero status for a valid invocation, such as a lint run that found diagnostics.
export function commandRunner<Name extends string, Input, ContextInput, R>(
  command: Command.Command<Name, Input, ContextInput>,
  handle: (input: Input, io: CliIO) => Effect.Effect<number, never, R>,
) {
  return Effect.fnUntraced(function* (args: readonly string[], io: CliIO) {
    let status = 0;
    const program = Command.withHandler(command, (input) =>
      Effect.map(handle(input, io), (code) => {
        status = code;
      }),
    );
    // pnpm forwards its separator, including after the eval scripts' preset flags.
    const argv = args.filter((arg) => arg !== "--");
    const result = yield* Command.runWith(program, { version: "" })(argv).pipe(
      Effect.provideService(CliConfig.CliConfig, config),
      Effect.provideService(CliOutput.Presenter, {
        present: (event) =>
          Effect.sync(() => {
            if (event._tag === "Help") io.log(formatter.formatHelpDoc(event.helpDoc));
            if (event._tag === "InvalidInvocation")
              io.error(formatter.formatErrors(event.errors).trim());
          }),
      }),
      Effect.result,
    );
    return Result.isFailure(result) ? 1 : status;
  });
}
