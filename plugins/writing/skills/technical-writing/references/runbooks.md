# Runbooks

Use this reference for operational runbooks that guide an engineer through incident triage,
mitigation, recovery, or recurring operational procedures under time pressure. Follow the team's
runbook template when one exists. Treat the items below as content checks, not a mandatory template;
`SKILL.md` (`Procedures`) and [formatting.md](formatting.md) still apply, and
[knowledge-bases.md](knowledge-bases.md) applies when the runbook lives inside a multi-page wiki or
knowledge base.

## Content checks

- **Trigger and scope:** state the exact alert name, symptom, metric, or event that leads here and
  how to confirm this runbook applies, linking adjacent runbooks when symptoms overlap.
- **Impact and blast radius:** state what degrades while the issue is active and what the procedure
  itself affects (downtime, elevated error rates, rate limits, or irreversible state changes).
- **Prerequisites and access:** list required roles, credentials, network access, and tools before
  step 1, plus the route to request emergency access when the operator lacks it.
- **Read-only triage before mutation:** put diagnostic checks before mutating steps by default so
  the operator confirms the condition before changing live state; when urgent containment must come
  first, state why and name the minimum signal that authorizes acting immediately.
- **Stage confirmation:** state the expected output, metric, or state change that confirms each
  stage succeeded before the operator continues.
- **Rollback or abort path:** state how to stop safely or revert if a step fails or worsens impact,
  naming any point of no return.
- **Recovery verification:** state how to confirm service health returned to normal (alerts cleared,
  key metrics steady, or smoke checks passing).
- **Escalation and ownership:** link to the owning team, on-call schedule, or escalation channel
  instead of hardcoding individual contacts, and state what diagnostic evidence to include when
  escalating.

## Completion

Done when an unfamiliar on-call engineer with the stated access can confirm the runbook applies,
diagnose safely, execute or roll back each step (using copyable commands where CLI steps apply),
verify recovery, and escalate with the required evidence when a step fails.
