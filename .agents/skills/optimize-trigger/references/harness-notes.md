# Eval runner notes

How the eval runner stages skills, classifies invocations, and ends cases.

- **Staging and isolation:** The runner writes reports and Codex homes under `.local/skill-evals/`,
  and creates staged workspaces outside the repository so the parent checkout's live skills never
  leak into the trigger signal. Every run stages the target's deployment context: a plugin skill
  competes against every plugin in the agent's marketplace catalog; a repo-local skill additionally
  competes against every repo-local skill in this checkout. Repo-local skills never stage when the
  target is a plugin skill. On both lanes, staged plugins and the Codex marketplace catalog are
  siblings of the case workspace rather than project files, matching an installed session and
  keeping them out of project reconnaissance. Staged skill copies are byte-identical to committed
  skills, and only the evaluated agent's config surface is written into the workspace (`.claude/`
  for Claude, `.agents/` for Codex). The user's personal skills stay out on both lanes: Claude loads
  project settings only, and each Codex case runs with an empty `HOME`, because Codex reads
  `~/.agents/skills`. Skills bundled with the agent are off on both lanes.
- **Cleanup:** Runtime state is removed as the run progresses: each attempt's Codex home once output
  is captured, and staged workspaces and the run home when the run ends (completed, failed, timed
  out, or canceled). `report.json` and each attempt's `events.jsonl`, `final.txt`, and `stderr.log`
  under `cases/<case-id>/attempt-<n>/` stay. Pass `--keep-runtime` to retain homes and workspaces
  for debugging (`auth.json` is still removed). If the runner cannot remove a directory, it prints a
  warning and continues without failing the run.
- **Workspaces:** Cases with a `workspace` block or `workspace_files` run in an attempt-specific
  copy of the staged workspace. Seeded repositories are built identically on both lanes with a
  runner-owned git identity and signing disabled, insulating runs from machine git config.
- **Early stop and timeouts:** The default per-case timeout is 60 seconds because trigger evals
  measure invocation, not workflow completion. The runner stops every case at the trigger decision,
  or once the decision-item budget completes without an invocation signal (classified as a clean
  skip):
  - Claude lane: 5 items (text-only assistant turns and non-read tool calls; thinking and `Read`,
    `Glob`, or `Grep` reconnaissance consume no budget).
  - Codex lane: 8 items (every non-reasoning completed item, because generic command events do not
    reliably separate read-only reconnaissance and the model inspects seeded workspaces before
    loading a skill).
- **Codex descriptions:** Codex 0.176.0 and later list skills by name only unless
  `omit_skill_descriptions = false` is set under `[features]`. The runner sets it in each attempt's
  Codex home, so a passing case does not show how a session without that setting selects skills.
- **Codex classification:** Because Codex emits no skill event, a successful command printing a
  staged `SKILL.md` from its first line is the invocation signal. When that command runs inside a
  tool call, the trigger decision holds every skill the same tool call loads, because Codex can open
  a workflow skill and its applied helpers with parallel commands that finish in any order. Loads in
  later tool calls do not count. Codex reports some failed commands only as
  `Command denied by sandbox`, because the output it withholds from the event has a word such as
  `sandbox`. The runner counts a skill read in such a command as a load, because the command still
  shows which skill Codex chose. A read of a skill that the case lists under `allow-read` never
  counts, and the report shows it as `allowed reads`. `src/trigger-evals/lanes/skill-reads.ts` owns
  recognized load and inspection forms; through the trigger decision, the runner reports ERROR for a
  command naming a staged `SKILL.md` in an unrecognized form, and classifying that form is a runner
  attribution change. Whole-file reads to answer a question about a skill still count, so inspect
  `events.jsonl` before tuning a conceptual case that fails only on Codex.
- **Claude classification and isolation check:** The runner launches `claude -p` with `Skill`,
  read-only `Read`/`Glob`/`Grep`, and `Agent`, classifying invocation from main-thread `Skill`
  events in `stream-json`. A `Skill` call inside a dispatched sub-agent is not a trigger decision,
  and the sub-agent's events consume no budget; the main thread's `Agent` call counts as one
  decision-bearing item. Plugin skills load via `--plugin-dir`, repo-local skills via
  `.claude/skills/`. Workspaces stage project-only `.claude/settings.json` with
  `disableBundledSkills: true`, and each case checks the init event's `skills` list against the
  staged set (plus the exempt list in `verdict.ts`), reporting an environmental failure if unstaged
  skills leak in.
- **`applies` and `wrong-skill`:** A skill loaded in the same trigger decision as one whose fixture
  lists it under `applies` is dropped as a dependency load regardless of read order (listed after
  `dependency loads`); mutually applying skills both stay invocations. Every staged skill keeps its
  real invocation policy, and each implicitly invokable one is watched. `wrong-skill` names a plugin
  skill as `<plugin>:<skill>` and a repo-local sibling by bare name; it fails an invoke case even
  when the target also fires (simultaneous invocation is overlap) and is surfaced on passing skip
  cases too.
- **Verdicts:** A case passes only when every attempt matches its expected classification. Exec
  errors and timeouts remain in the report. Skip verdicts record how the run ended (natural
  completion, decision-item budget, or timeout); timeout skips are annotated as weak signals because
  the model might have invoked after the cutoff.
- **No nested sandboxes:** Starting a trigger eval inside another sandbox (such as a sandboxed Codex
  session or Bash tool call) kills every case before execution: per-case CLI subprocesses apply
  their own OS sandbox and need network and home-directory access, and macOS refuses to nest a
  second Seatbelt sandbox.
