# Candidate records

A candidate record captures pending work with a condition attached: a change a workflow proposed and
set aside until a stated trigger fires. Each record has a kind, `architecture` or `tests`, named by
the workflow that applies this reference. A candidate record is not a decision record; a choice that
passes the gates in `engineering:decision-records` gets a record there instead.

## Write

When the project's issue tracker is reachable, record each set-aside candidate as one issue labeled
`candidate:<kind>`:

- Prefer agent-host issue tools that can create and label issues in the project's tracker; otherwise
  use the forge CLI (for GitHub, `gh issue create --label candidate:<kind>`) and run any
  issue-linking tool the agent host requires afterward.
- If the `candidate:<kind>` label is missing, create it first (for GitHub,
  `gh label create candidate:<kind>`); if the session cannot create labels, treat the tracker as
  unreachable.

When the tracker is unreachable, write the same content to one file per candidate under
`candidates/<kind>/` in the repository's ignored scratch directory after confirming the destination
path is ignored (for example with `git check-ignore`); when no ignored convention exists or the path
is not ignored, put the content in the final response. When the candidate already has a record,
update its date, area, reason, and trigger instead of creating a second one.

Each record carries:

- the date written;
- the area: files, modules, or suites involved;
- the evidence it rests on, with command output where a run demonstrates it;
- the reason it was set aside;
- a revisit trigger a later pass can check against history, such as "the manifest layout changes" or
  "a third caller of `parseFixture` appears".

For a candidate the user declined, the trigger is the condition under which the decline reason stops
holding. For due-now work set aside only because it exceeds the current scope, the trigger is the
next pass over its area.

## Read

Before scanning an area, list open candidates of this kind whose area overlaps it from both sources:

- the tracker's open `candidate:<kind>` issues — prefer agent-host issue-listing tools when they
  return all matching open issues for the project, otherwise use the forge CLI (for GitHub,
  `gh issue list --label candidate:<kind> --state open --limit 500 --json number,title,body`);
- every file under `candidates/<kind>/` in the ignored scratch directory when that directory exists.

Check each revisit trigger against the history since the record's date. A candidate whose trigger
fired enters the pass with its recorded evidence. Leave a candidate whose trigger has not fired open
and out of this pass; if this pass finds new evidence for it, add that evidence to its record.

## Close

When this pass implements a candidate, add a closing reference to its record in the change request
(for GitHub, `Closes #<number>` in the description) so the merge closes it; when no change request
carries the implementation, close the record once the implementation lands. When this pass
invalidates a candidate, or declines it for a reason `engineering:decision-records` now holds, close
the record and state the reason in the closing comment. Close a scratch record by deleting its file.
