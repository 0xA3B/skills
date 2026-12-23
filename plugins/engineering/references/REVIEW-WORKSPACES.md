# Review workspaces

Use a disposable Git repository for experiments. The source checkout and its diff determine review
scope. A copy isolates file changes, but commands still have the agent's normal permissions.

## Setup

The orchestrating agent owns each workspace until cleanup. From the source checkout root, run
`<plugin>/scripts/review-workspace.py` as shown below, where `<plugin>` is the absolute path of the
installed engineering plugin. Use Git, uv and a local Python 3.12 or newer on macOS or Linux. If the
reviewer has a different writable temporary directory, set `TMPDIR` to an existing scratch directory
outside the source that both agents can already write to. Keep it fixed through cleanup.

The helper copies local HEAD history and current tracked and non-ignored untracked files. The copy
has a detached HEAD and combines staged and unstaged edits as working changes. It omits branch
names, source remotes, hooks and ignored untracked files, including installed dependencies. If
copying the whole project is inappropriate, or the working files do not represent the requested
revision (for example, staged-only review with later edits), use static review. Read the diff in the
source even when experimenting in a copy.

1. Before any reviewer starts, run `"<plugin>/scripts/review-workspace.py" create` once per code or
   test reviewer. On success record the absolute path printed for each reviewer as `WORKSPACE`.
2. Run `"<plugin>/scripts/review-workspace.py" verify "$WORKSPACE"` for each copy before setup or
   experiments. On success pass that path and the project's relevant setup and test commands to its
   reviewer. Keep the source stable through review. If it changes, discard stale results and
   recreate the affected workspaces from the settled revision.
3. For fix verification or a fresh rerun, repeat setup. Even a returning reviewer gets a new path
   and must discard the old one.

Exit 0 means success. On exit 1 (snapshot drift), clean up and recreate from the settled source. On
repeated drift, exit 2 (refusal or error), missing prerequisites or inaccessible paths, use static
review for the affected lane and report why. Never install missing tools or relax sandbox settings
to obtain a workspace.

## Reviewer instructions

- Without an assigned workspace, inspect the diff and available evidence only. State what you could
  not run. Never substitute the source checkout for a missing or failed workspace.
- In every shell call for setup, experiments or restoration, set `WORKSPACE` to the assigned
  absolute path and run `cd "$WORKSPACE" && [ "$(pwd -P)" = "$WORKSPACE" ] || exit 1` before any
  other command. Keep all writes inside that copy, including temporary tests and instrumentation.
- Run only local, bounded experiments within existing permissions. Do not access credentials or live
  services, change shared resources, publish, or apply fixes.
- Use the project's permitted setup inside the copy. If dependencies or isolation are unavailable,
  fall back to static review. Establish a baseline before changing anything. Vary one condition at a
  time, restore the baseline between experiments and stop when the evidence settles the question.
  Include enough detail in the report to repeat the experiment after cleanup.

## Cleanup

Once reviewers finish using their copies and their processes stop, including on failure or
cancellation, run `"<plugin>/scripts/review-workspace.py" remove "$WORKSPACE"` from the source root
for each recorded path. Use only paths returned by your own create calls. On a nonzero exit or
interrupted cleanup, report the remaining path and reason. Never guess a replacement path or force
removal.
