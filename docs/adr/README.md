# Decision records

Each file here records one choice that is hard to reverse, surprising without context, and a real
trade-off: the context, the decision, and the reason. Read the records that touch an area before
changing it. Only a choice that passes all three conditions gets a record in the same change as the
code it explains; most choices fail one and get no record. The `engineering:decision-records` skill
owns these three conditions, the format, and the supersede workflow; without the skill, imitate an
existing record. Files are numbered `NNNN-slug.md`. A replaced record carries
`status: superseded by ADR-NNNN`, and a record with a `status` shows it in the index.

## Index

- [0001 The plugin linter validates local plugin sources only](0001-validate-local-plugin-sources-only.md)
- [0002 The git plugin tidies topic-branch history without asking](0002-git-plugin-tidies-topic-history-autonomously.md)
  — superseded by ADR-0009
- [0003 mise installs and locks the toolchain](0003-mise-installs-and-locks-the-toolchain.md)
- [0004 Compound cases assert the first trigger decision](0004-compound-cases-assert-the-first-trigger-decision.md)
- [0005 create-pr applies review-changes before publishing](0005-create-pr-applies-review-changes-before-publishing.md)
- [0006 ship is one skill in the git plugin with two end points](0006-ship-is-one-git-skill-with-two-end-points.md)
  — superseded by ADR-0011
- [0007 An invocation of ship authorizes the whole delivery](0007-a-ship-invocation-authorizes-the-whole-delivery.md)
- [0008 Antigravity ships a separate target extension without a repository marketplace catalog](0008-antigravity-ships-target-extension-without-catalog.md)
- [0009 Topic branches stay append-only, squash is the default merge, and tidy-history is manual-only](0009-append-only-topic-branches-squash-default-and-manual-tidy-history.md)
- [0010 Effect owns repository command execution](0010-effect-owns-command-execution.md)
- [0011 ship accepts delivery phrases](0011-ship-accepts-delivery-phrases.md)
