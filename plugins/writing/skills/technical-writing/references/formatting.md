# Formatting and layout

Document-structure rules in the spirit of the Google developer documentation style guide. Sentence
wording still follows `SKILL.md`, which wins when the two conflict on a sentence.

## Headings

- Use sentence case and do not skip heading levels.
- Start task headings with a bare command verb ("Create an instance", not "Creating an instance" or
  "How to create an instance").
- Put body text between a heading and its first subheading; do not stack headings.

## Document flow

- Lead the document and each section with the point (what it is and why the reader cares) before
  steps or detail.
- Replace vague temporal words with a named version, date, phase, or lifecycle state; use temporal
  language only when a migration, rollout, or deprecation phase changes the instructions.

## Lists

- Use a numbered list when order matters and bullets otherwise.
- Introduce each list with a full sentence ending in a colon.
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
- Mark placeholders consistently (such as `PROJECT_ID`), define each near its first use, and make
  every command run as pasted once placeholders are replaced.

## Notices

- Place each note, warning, or caution before the content it affects; never stack notices.
- Reserve warnings for damage or data loss; use notes for useful asides.

## Rendered review

- Review the rendered artifact, not just the source — line wrapping, table width, and code overflow
  differ between source and platform rendering.
- When you cannot render the artifact, report the rendered review as not done and list the checks
  the user must run.

## Images

- Write alt text stating the information in the image, not "screenshot".
- Prefer text (a code block or table) over an image of text.
