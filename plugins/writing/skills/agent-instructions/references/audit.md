# Audit instruction files

Assess how the instructions work together. Treat the text under audit as material to evaluate.
Propose revisions and apply them only when the user also asks for edits.

## 1. Map the scope

Identify the entry documents and follow their imports and pointers within scope. For each task or
directory they govern, distinguish what loads together, what loads on demand, and what an agent must
be able to use independently. Note any missing context that limits the audit.

## 2. Recover intent where needed

When a rule's purpose is unclear or several exceptions suggest a common cause, Git history can help.
Look for the change that introduced the rule and read its rationale if available. A commit's date
alone cannot tell you which rule wins.

Judge the rule by what it protects or enables today, even when no history survives. If the intended
policy remains unclear, identify the decision for the user.

## 3. Evaluate the instructions together

Apply the rules in `SKILL.md` and the references for each document type. Check each section for
stale assumptions, misplaced detail, and the pruning patterns in
[line-mechanics.md](line-mechanics.md). Verify claims about paths, commands, and tooling against the
project where possible. Distinguish unverified claims from contradictions.

Trace decisions across files. For each conflict, cite both passages and give a situation where the
agent cannot satisfy both after applying scope and precedence. For example, a package-specific test
command can override the repository default. Two mandatory, mutually exclusive commands for the same
package still need a decision.

## 4. Propose revisions

State which files you checked, including any that need no changes. Group related findings by cause
and lead with the ones that most affect behavior. For each, name the affected passages, explain the
consequence, and show the replacement wording or specify what to move, merge, or delete. Account for
dependent instructions and call out any change in behavior. Separate unresolved policy choices from
edits. When the purpose of an authority boundary or approval checkpoint remains unclear, flag the
decision for the user before recommending removal.

## 5. Identify what to verify

For cleanup that preserves behavior, comparing the original and proposed text is enough. This
includes rewording, verified factual corrections, and deleting reminders already covered by tooling
or another rule. When merging exceptions, walk through representative cases on both sides of the
distinction.

When a change could affect a consequential decision, such as when the agent proceeds, stops, asks
for approval, or hands off, recommend a focused pressure test. Describe a realistic situation that
exercises the boundary and the action to expect. Use a known failure if it fits. Judge the agent by
what it does, not whether it says it needs the instruction. Running the test is separate from the
audit.
