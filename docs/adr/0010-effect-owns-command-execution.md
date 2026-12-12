# Effect owns repository command execution

The plugin linter needs to report several problems in one run, while a trigger eval must release
temporary files and child processes even if an attempt fails. Repository commands use Effect v4 for
I/O, failures, and resource lifetimes so the caller can compose operations and close each scope
without maintaining a separate cleanup registry. A diagnostic stays a value so one invalid field
does not stop the plugin linter from checking the rest of the repository.

## Consequences

Each CLI supplies Node services once. Tests can replace a service for one run, but a caller that
needs the result in a promise must run the Effect at that boundary.

Effect's concurrent traversal normally interrupts siblings on failure. The trigger eval runner
captures each attempt's exit inside the traversal so active attempts can finish writing their
artifacts before the run releases their shared workspace.
