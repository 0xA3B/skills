# Logic prototype

Build one self-contained HTML file — a shareable demo anyone (including a designer, PM, or domain
expert) can open with nothing installed and drive by clicking buttons, written in domain language
rather than code.

## Process

1. Render one paragraph naming the state model and question as a visible intro at the top of the
   demo, not only a comment.
2. Isolate the logic in one `<script>` block written as a small pure module — a disposable model of
   the behavior the real implementation will rebuild:
   - a reducer when actions are discrete events;
   - a state machine when legal actions depend on current state;
   - pure functions over plain data when there is no current state;
   - a small stateful module only when ongoing internal state is essential.
3. Keep the module pure: no DOM access, and no button handlers reaching inside it. The page calls
   into the module; nothing flows the other direction, keeping the demo's answer about behavior
   rather than DOM wiring.
4. Inline all HTML, CSS, and JavaScript in one file with no framework, bundler, or server so it
   opens by double-click and survives sharing.
5. Write every label in domain language, not code.
6. Keep all state in memory unless persistence is the explicit question; if persistence matters, use
   a scratch database or local file clearly marked as prototype data.

## Page shape

Lay the page out top to bottom:

1. **Title and one-line explanation** of the question from step 1.
2. **Current state**: a readable panel with labeled fields rather than raw JSON, re-rendered after
   every click with recent changes called out where helpful.
3. **Free-play buttons**: one per action, always available so anyone can poke at the model in any
   order.
4. **Guided walkthroughs**: one scenario per tab, with a plain-language setup and what to watch for,
   followed by ordered action buttons that perform each step and advance the walkthrough. Starting a
   walkthrough resets to a known initial state for repeatable runs.

Pick scenarios that exercise awkward cases — happy path, tricky edge cases, and actions that should
be illegal — the ones hard to reason about on paper. Keep styling restrained: clean typography,
generous spacing, one accent color, and no distracting animation.

## When done

Treat a reader's "wait, that shouldn't be possible" reaction as a bug in the idea to surface in the
evidence record, and add actions or scenarios the reader asks for. Once the demo answers its
question, capture the evidence record through `SKILL.md ## Completion`: the validated behavior,
demonstrated states and transitions, and the module snippet as the extract. Keep the whole demo —
module included — disposable; `engineering:tdd` implements the behavior fresh.
