# Knowledge bases

A knowledge base is a task-oriented page set: a reader lands on one page from search or a link,
needs one answer, and leaves. Its defects are set-level — duplicated facts drift, multi-task pages
fail both tasks, and pages that look fine in source break when rendered. This reference covers the
page set, publishing representation, and rendered review; `SKILL.md`,
[document-modes.md](document-modes.md), and [formatting.md](formatting.md) still govern each page.

## Map the set before drafting a page

Draft a short scratch map (table or list) first and choose pages from it; drafting page by page
duplicates facts on the landing page and merges separate tasks:

1. List each audience and its tasks.
2. Record each fact's authority — a verifiable source (code, config, command) or an external owner
   (support desk, service catalog, platform team). Verify each fact against its authority before
   drafting; when the source or owner is unavailable, mark the fact unknown and name the authority
   (a plausible guess is a defect).
3. Mark facts that change on their own schedule (contacts, limits, versions, maintenance windows) as
   mutable, noting what triggers changes (release, rota, contract, platform decision).
4. Split pages by audience, lifecycle, task ([document-modes.md](document-modes.md)), and fact owner
   — never merely because a page is long (a long reference whose facts change together stays one
   page). Merge pages that serve one task when one reader needs them in one sitting. When one task
   draws on facts from multiple owners, keep the task on one page and link to each owner's page.
5. Assign each mutable fact one owning page naming its authority. Link to that page everywhere else
   instead of restating the fact, with one exception: a procedure step that needs the value to act
   (such as an overlap window or version floor) may state it alongside a link to the owning page so
   the reader acts in place and the copy is visibly derived. Prefer native inclusion by reference
   when the platform supports it.

The map is complete when every task has a page, every fact has an authority, every mutable fact is
marked, and every mutable fact has one owning page.

## Route through one gateway page

Keep the landing page short: state what the set covers and for whom, then route readers by task to
each owning page. A gateway holds no procedures and no mutable facts (in prose or tables), though a
short table of stable facts (such as team-to-component ownership) is fine. Unlike a README, a
knowledge-base gateway links to the page holding the first working result instead of containing it.

## Write pages for search arrival

Make each page work for a reader arriving from search:

- Put literal terms readers search for (exact service names, tool names, and error strings) in
  titles and opening sentences.
- Open each non-gateway page by naming its audience, prerequisites, and closely related pages.
- When replacing or retiring a page, archive it or add a top-of-page deprecation notice linking to
  the replacement so stale pages do not compete in search.

## Define the publishing representation before drafting

Name the target platform before writing. If neither the user nor the project names it, ask; when no
answer is available, use only headings, paragraphs, lists, fenced code blocks, and links, and report
the platform as unknown. Then write to the platform's rules:

- **Native components:** use only source constructs that map to native platform components
  (headings, tables, code blocks, notices or panels, expandable sections, and cross-page links);
  omit unmapped constructs such as raw HTML, nested tables, or footnotes.
- **Line breaks:** if the platform preserves source line breaks, keep each paragraph on one source
  line so wrapped lines do not render as hard breaks.
- **Platform chrome:** keep content clear of sidebars, floating tables of contents, and comment
  gutters at normal reading width; use wide layouts only where controls do not reach.

Platform-specific storage syntax and publishing commands belong in project or tool guidance, not
this reference.

## Write executable examples as interfaces

Apply the code-sample rules in [formatting.md](formatting.md) to every command, request, or form
example, and also state:

- the actor who performs the step when the reader cannot (team, role, or system);
- the request or escalation route when someone else must act, including where to send it and what to
  include.

## Review the rendered result

Inspect each rendered page at normal reading width and one narrower width (such as with a sidebar
open), checking:

- tables: column collisions and long inline-code wrapping;
- code blocks: horizontal overflow and preserved indentation;
- notices, panels, and expandable sections: native component rendering;
- navigation: working cross-page links and gateway routes reaching every page;
- comments, whitespace, and line wrapping: no stray hard breaks or doubled blank lines.

After publishing, read each page back via the platform's structured export or storage format when
available, compare it against the pre-publication draft for dropped, altered, or reordered content,
and repeat the rendered review on the published page. When rendering is unavailable, apply the
fallback in [formatting.md](formatting.md).

## Completion

Done when: the map is complete; the gateway holds no procedures or mutable facts; every example
where the reader cannot act names the actor and request or escalation route; and every page passed
rendered review at both widths (before publication when preview exists, and after publication), or
the omission is reported.
