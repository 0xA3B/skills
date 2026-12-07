# Formatting and layout

Document-structure rules in the spirit of the Google developer documentation style guide. Sentence
wording still follows `SKILL.md`, which wins when the two conflict on a sentence.

## Headings

- Use sentence case and do not skip heading levels.
- Start task headings with a bare command verb ("Create an instance", not "Creating an instance" or
  "How to create an instance").
- Put body text between a heading and its first subheading; do not stack headings. If a lead-in
  would be filler, flatten the hierarchy instead of writing throat-clearing prose.

## Document flow

- Lead the document and each section with the point (what it is and why the reader cares) before
  steps or detail.
- Replace vague temporal words with a named version, date, phase, or lifecycle state; use temporal
  language only when a migration, rollout, or deprecation phase changes the instructions.

## Lists

- Use a numbered list when order matters and bullets otherwise.
- Introduce each list with a full sentence ending in a colon, unless a heading directly introduces
  the items (such as `## Requirements`).
- Keep list items parallel in structure: capitalize and end with a period when items are full
  sentences; do neither otherwise.

## Tables

- Use a table for facts sharing attributes across rows; use prose or a list otherwise.
- Give every table a header row, keep cells short, and put explanations in surrounding prose.
- When shared attributes need more width than the prose column offers and the platform supports a
  wide table layout that clears its controls, use it instead of abbreviating cell values; otherwise
  keep one table and move long values into prose below it.

## Links

- Name the destination in link text ("see the configuration reference", never "here" or "click
  here").
- Link the first mention of a resource in a section, not every mention.

## Code samples

- Introduce each code block with a sentence stating what it does or shows, and annotate every fence
  with its language.
- Put commands and their output in separate blocks.
- Mark placeholders consistently (such as `PROJECT_ID`), define each near its first use, omit shell
  prompts (such as `$`), and make every command run as pasted once placeholders are replaced.

## Notices

- Place each note, warning, or caution before the content it affects; never stack notices.
- Reserve warnings for damage or data loss; use notes for useful asides.
- Use the target platform's native alert syntax when known (such as GitHub alerts); otherwise use a
  plain labeled blockquote.

## Rendered review

- Review the rendered artifact, not just the source — line wrapping, table width, and code overflow
  differ between source and platform rendering.
- When you cannot render the artifact, report the rendered review as not done and list the checks
  the user must run.

## Visuals and diagrams

Prefer a visual over prose when structure, flow, or appearance is the point — architecture or
component topology, multi-step request or control flows, state transitions, directory or data
hierarchies, and UI state or visual before-and-after comparisons. When prose starts narrating
topology ("A calls B, which notifies C unless D"), anchor that paragraph with a visual and keep
conditions and exceptions in the prose.

Use the first medium below that fits the content and that the target platform and available tools
support; for small file layouts or short state chains, prefer a compact text tree or sketch (item 3)
even when the target renders diagrams:

1. **Text-based diagrams** (such as Mermaid, PlantUML, or Graphviz) when the target renders them:
   they diff cleanly in version control and stay editable in text.
2. **Generated vector graphics (SVG)** when the target renders images but not text diagrams, or when
   layout and callouts outgrow text-diagram syntax. Keep styling simple, avoid overlapping labels,
   and inspect the rendered SVG when tools allow.
3. **Compact ASCII or Unicode trees and flow sketches** for small file layouts, short state chains,
   or plain-text targets (such as terminals or platforms without diagram rendering) where a few
   lines read faster than an image asset.
4. **Screenshots and raster images** only for real UI state or visual behavior that text cannot
   reproduce faithfully. Prefer text (a code block or table) over an image of text.

Keep every visual grounded and maintained:

- Place each visual next to the sentence it supports and state the key takeaway in surrounding
  prose; do not hide requirements, thresholds, or exceptions only inside an image.
- Write alt text stating the information the visual conveys, not "diagram" or "screenshot".
- Update or remove visuals whenever the behavior or layout they depict changes.
