# Bundled scripts

Guidance for executable scripts a skill bundles: when to bundle, contract and dependencies, and the
instruction that runs them. A script binds a fragile path so the agent acts on its output instead of
assembling commands.

## When to bundle

- Bundle a script for a fragile path that would otherwise require assembling multiple commands,
  parsing, pagination, or timing.
- Keep a fragile path covered by a single command inline as an exact command line.
- For a batch or destructive fragile step, have the agent write a plan file and validate it with a
  script before applying. Make a passing validation gate the apply, and have each validation error
  name the fix (such as valid field values).

## The script's contract

- Document the contract in the header comment: usage, arguments, environment overrides, defaults
  with their rationale ("11 polls span the ten-minute response timeout", not a bare `11`), and
  outcomes.
- Distinguish every outcome that changes the workflow's next step via separate exit codes or a named
  status in structured output. When routing by exit code, print the code on the final output line so
  captured logs preserve it.
- Separate errors from negative results. When the script cannot run a step or read a source, exit
  with a dedicated error code and name what failed. Handle mechanical retries or pagination inside
  the script; never substitute a default value for a failed read.
- Print what the agent acts on next (identifiers, full bodies, classified states), mark truncated
  output explicitly, and keep progress to one line per iteration.

## Dependencies

- Use `sh` or `bash` and POSIX utilities (`grep`, `sed`, `awk`, `sort`, `find`) by default rather
  than faster or richer alternatives (`bash` over `zsh`, `grep` over `rg`). Add an extra tool only
  when the workflow requires it (`gh`) or no POSIX utility fits (`jq` for JSON), and declare it in
  both the script header and the run instruction.
- Target bash 3.2 (stock macOS) and options shared by BSD and GNU tools so scripts run portably on
  macOS and Linux. Avoid associative arrays, `mapfile`, `grep -P`, and platform-specific `date`
  flags; use `awk` for lookups, `jq` for date arithmetic,
  `while IFS= read -r line || [ -n "$line" ]` for line loops, and `grep -E` with bracket classes
  (`[0-9]`).
- For safe in-place edits that preserve file mode and symlinks (unlike `mv` or `sed -i`), back up
  the original (`cp "$file" "$orig"`, failing fast if that fails), write through a temp file with
  `cat "$tmp" > "$file"`, restore with `cat "$orig" > "$file"` on copy-back failure (exiting with an
  error either way, and naming `$orig` if restore also fails), and delete `$orig` — including in
  traps — only after copy-back or restore succeeds.
- Choose Python over shell when the script parses complex structured data beyond `jq` or tracks
  state across many branches. Write Python scripts as PEP 723 scripts run via `uv`, preferring the
  standard library and declaring `uv` in the run instruction (the shebang declares it in the file):

  ```python
  #!/usr/bin/env -S uv run --quiet --no-python-downloads --script
  # /// script
  # requires-python = ">=3.12"
  # ///
  ```

  `--script` treats the file as PEP 723 regardless of extension and `--quiet` keeps uv output out of
  agent logs (the version number is incidental). Pass `--no-python-downloads` on every `uv` command
  line a skill runs so `uv` fails cleanly as a missing dependency instead of silently downloading a
  managed Python. Set `requires-python` to a lower bound only so any matching local interpreter
  works. If third-party packages are necessary, bound them in `dependencies` to the tested range and
  note that runtime installation requires network access.

- Check each declared external tool at startup and exit naming any missing one so failures surface
  early. `sh`, `bash`, POSIX utilities, and PEP 723 dependencies managed by `uv` need no extra
  check.

## The instruction that runs it

At each pointer to a script, state its mode: run it, read it as reference, or copy and edit it as a
template. For a runnable script, tell the agent to run it instead of assembling separate commands
and state:

- the exact command line, path from `<skill-dir>`, and each placeholder;
- what the run needs and why (network access, unsandboxed credentials, foreground);
- the missing-dependency route: stop and report to the user without installing globally (a
  command-scoped runner such as `uv` above or `npm exec --package` leaves global state unchanged and
  needs no approval);
- the next step for every exit code or structured status, leaving internal mechanics to the header.

```markdown
Wait for the review with `<skill-dir>/scripts/poll.sh <pr-number>` instead of polling with separate
`gh` calls, where `<skill-dir>` is the directory holding this `SKILL.md` and `<pr-number>` is the
pull request's number. Run it unsandboxed, because `gh` reads credentials from the keyring. The
script needs `gh`; if it is missing, stop and report it to the user instead of installing it. Read
the outcome from the final `exit=` line:

- `0`: the review is clean; classify the reviewer `approved`.
- `1`: unresolved threads follow in the output; triage each one.
- `6`: the script could not read the pull request; retry once, then return `blocked`.
```

The example works because it tells the agent to run the script directly, explains the one execution
requirement, routes a missing tool to the user, and maps every exit code to a next step.
