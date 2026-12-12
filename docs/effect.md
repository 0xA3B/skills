# Work on the repository commands

`lint:plugins`, `lint:plugin-versions`, `notices:generate`, and `eval:trigger` use Effect v4 to
manage I/O, failures, and cleanup. Start with the
[plugin version runner](../src/plugin-versions/runner.ts) for a small example that reads Git history
and reports a result.

## Add an operation

Use the `.ts` extension for relative imports. Node runs the TypeScript 7 source directly.

Keep calculations such as [verdict selection](../src/trigger-evals/verdict.ts) in plain functions.
For work that needs a service or can fail, return an Effect and compose it with `yield*`. The
[shared CLI](../src/cli.ts) provides `NodeServices.layer` and runs the program. The
[trigger eval CLI](../src/trigger-evals/cli.ts) handles signals itself so it can write a partial
report before exiting.

Use `FileSystem.FileSystem` for files and [the Git helper](../src/git.ts) for Git commands.
[readText](../src/read-text.ts) preserves a leading byte-order mark when the parser or a comparison
must see the original text. The Git helper preserves trailing whitespace and NUL separators. Trim
only at a call site that knows what the output means.

## Add a command option

Define flags and positional arguments with `Flag` and `Argument` from `effect/cli`. Put descriptions
on the definitions so `--help` stays current. Use `Command.validate` for rules that depend on
several inputs. For a flag users can omit or repeat, use `Flag.atLeast(0)` as the
[trigger eval command](../src/trigger-evals/cli-options.ts) does for `--case`.

Use [commandRunner](../src/cli.ts) to connect the command to its handler. This helper removes pnpm's
`--` separator and sends help to stdout and usage errors to stderr. Run `pnpm <script> -- --help` to
check the generated help text.

## Decide how to report a failure

A malformed field in a portable manifest is a diagnostic. Use a Schema check at the field boundary
and add the diagnostic to the validation context so the plugin linter can report the other fields
too. The [manifest checks](../src/lint-plugins/manifests/validate.ts) show how checks share a
context.

A Git command that fails to read history prevents the version check from finishing. Fail the Effect
with an error the caller can recognize, such as `GitError`. Use `Effect.result` where the caller can
recover or turn that failure into a message and an exit code. Use
[errorMessage](../src/error-message.ts) to preserve Node's error code and file path in that message.

## Choose a resource lifetime

The [trigger eval runner](../src/trigger-evals/runner.ts) opens one scope for the staged deployment
and one per attempt for resources such as a temporary Codex home. Register cleanup in the owning
scope before the next operation can fail. The run waits for active attempts before releasing the
deployment. Even with `--keep-runtime`, the Codex lane removes its copy of `auth.json`.

See [decision record 0010](./adr/0010-effect-owns-command-execution.md) for the failure and cleanup
trade-offs.

## Verify a change

Use `it.effect` from `@effect/vitest` for an Effect test. When an existing async fixture needs a
promise, [runEffect](../tests/run-effect.ts) provides the real Node services.
[The skill layout tests](../tests/skills/layout.test.ts) show how to override directory ordering for
one test.

Run `mise exec -- pnpm run check` for the full local gate. Trigger evals remain opt-in.

`pnpm typecheck` selects the compiler in `@effect/tsgo` that matches the installed TypeScript 7
version. If that version is unavailable, update the pair together. The
[compiler configuration](../tsconfig.json) treats unused Effects and missing service or error types
as errors. Suggestions about unstable APIs stay out of the command's output.
