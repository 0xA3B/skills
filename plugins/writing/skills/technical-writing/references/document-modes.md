# Document modes

Diátaxis divides technical documentation into four modes. Choose one dominant mode per document; a
gateway or operational document may mix modes in clearly separated sections when they serve the same
audience and lifecycle. Pick the mode with two questions — action (doing) vs. understanding
(thinking), and learning vs. work:

- Action and learning: **tutorial**.
- Action and work: **how-to**.
- Understanding and work: **reference**.
- Understanding and learning: **explanation**.

Apply these two questions to a whole document or a single paragraph.

## Tutorial: learning by doing

The learner's success is your responsibility. Open with what the learner will build, not what they
will "learn". Give every step an early, visible result and state what they should see (expected
output, prompt change, log line). Keep explanation to one clause plus a link so teaching pauses do
not break the lesson. Stay concrete, write as "we", and issue steps as commands ("First, run x. Now,
run y.").

## How-to: steps to a goal

Solve a problem the reader has rather than listing machine capabilities. Assume competence and skip
teaching: action only, linking background instead of inlining it. Forks and judgment are fine ("If
you want x, do y."). Name the guide with a bare command verb matching [formatting.md](formatting.md)
("Calibrate the radar array", not "Radar array calibration").

## Reference: facts for lookup

Describe and nothing else: no instruction, persuasion, or opinion. State verified facts directly,
marking unknown, version-dependent, implementation-defined, or externally controlled behavior
explicitly instead of hiding uncertainty behind vague qualifiers. Mirror the structure of the thing
described so readers can navigate code and docs together, and generate from code where possible. For
API, CLI, or configuration entries, state each of these that applies: inputs with types and
defaults, return shape or output, error and failure modes, and side effects or idempotency, paired
with a minimal example.

## Explanation: understanding and why

Cover one bounded topic readable away from the product; the title should tolerate an implicit "About
..." in front. Anchor on a real why question and give context: design decisions, history,
constraints, and alternatives. Opinion belongs here and nowhere else.

## Keep each section coherent

Keep each section internally consistent — no tutorial hand-holding inside reference, no argument
inside a how-to. Split a document when modes serve different audiences, lifecycles, or tasks, not
merely because two modes appear. For gateway documents, follow [readme.md](readme.md).
