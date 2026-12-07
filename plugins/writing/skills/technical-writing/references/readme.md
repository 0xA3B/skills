# README

A README is a gateway: it orients the reader, gets them to a first working result, and links to
deeper material. Keep it short and user-facing — move maintainer detail to `CONTRIBUTING` and deep
reference to separate docs, linking to both. When documentation grows into a page set (docs
directory or wiki), plan the set with [knowledge-bases.md](knowledge-bases.md); the README keeps
this gateway model and links to the set's gateway page.

## Section order

This order fits a project README where readers install and run something. For an internal service or
application README, use this order instead: what the service is responsible for, owning team and
channel, local setup and tests, deployment environments and dashboards, then links to runbooks and
architecture docs. For a catalog or subdirectory README (plugin list, package index), keep the
gateway shape — orient, list contents, then requirements and pointers — and omit sections that do
not apply.

Include a section only when it has real content:

1. Title, followed by one sentence stating what the project does and for whom.
2. Problem solved (three sentences or fewer) and, when seeing the tool clarifies it faster than
   prose, a short preview snippet, command with output, or visual before installation. State scope
   or non-goals briefly when readers might confuse it with alternatives.
3. Requirements needed before installation.
4. Installation, smallest supported path first.
5. Usage: smallest runnable example with expected output first, then common tasks.
6. Configuration as an options table, when meaningful configuration exists.
7. Pointers to full documentation, contributing guide, and license.

## Rules

- The reader must reach a first working result using only the README and its links.
- Keep the roadmap, changelog, and full API out of the README; link to them instead.
- Move any section that develops its own audience, lifecycle, or maintenance owner into a dedicated
  document and link to it.
- Keep badges few and informative (build status, published version, license).
- Omit empty ceremony sections, such as a "Contributing" heading that only says "contributions
  welcome".

## Completion

Done when a new reader can state what the project does, install it, and complete one task using only
this file and its links.
