#!/usr/bin/env -S uv run --quiet --offline --no-config --no-python-downloads --script
# /// script
# requires-python = ">=3.12"
# ///
"""review-brief.py LANE DIRECTORY (uv and local Python >=3.12).

Assemble the fixed instructions for one reviewer from this plugin.
For PROSE-REVIEW pass --writing PLUGIN and the applicable --instructions,
--docs and/or --decision-record. CODEBASE-DESIGN accepts --decision-record
for new records. Other lanes need no flags.
On success print the absolute path of a new private file in DIRECTORY.
The caller supplies run-specific context separately and owns cleanup.
Exit 2 with a diagnostic on invalid arguments or unavailable material.
"""
import argparse
import sys
import tempfile
from pathlib import Path

PLUGIN = Path(__file__).resolve().parents[1]
REVIEW = PLUGIN / "skills/review-changes"
PREFIX = {
    "CODE-REVIEW": "CR",
    "CODEBASE-DESIGN": "CBD",
    "API-SEAM": "API",
    "TEST-REVIEW": "TEST",
    "SPEC-ADHERENCE": "SPEC",
    "PROSE-REVIEW": "PROSE",
}


def read(path):
    text = path.read_text(encoding="utf-8")
    if not text.strip():
        raise ValueError(f"empty review material: {path}")
    return text


def section(path, title):
    heading = f"## {title}\n"
    parts = read(path).split(f"\n{heading}")
    if len(parts) != 2:
        raise ValueError(f"expected one {title} section in {path}")
    body = parts[1].split("\n## ", 1)[0]
    if not body.strip():
        raise ValueError(f"empty {title} section in {path}")
    return heading + body


def materials(args):
    lane = args.lane
    yield f"Review only {lane}. Start finding IDs at {PREFIX[lane]}-1."
    yield section(REVIEW / "SKILL.md", "Finding contract")
    if lane in ("CODE-REVIEW", "TEST-REVIEW"):
        yield section(PLUGIN / "references/REVIEW-WORKSPACES.md", "Reviewer instructions")
    yield read(REVIEW / "references" / f"{lane}.md")
    if lane in ("CODE-REVIEW", "CODEBASE-DESIGN"):
        yield read(PLUGIN / "references/COMMENTS.md")
    if lane == "CODEBASE-DESIGN":
        yield read(REVIEW / "references/FOWLER-SMELLS.md")
    if lane in ("CODEBASE-DESIGN", "API-SEAM"):
        yield read(PLUGIN / "skills/codebase-design/SKILL.md")
    if args.decision_record:
        yield read(PLUGIN / "skills/decision-records/SKILL.md")
    if lane == "PROSE-REVIEW":
        skills = args.writing / "skills"
        if args.instructions:
            yield read(skills / "agent-instructions/SKILL.md")
            yield read(skills / "agent-instructions/references/review-checklist.md")
        if args.docs or args.decision_record:
            yield read(skills / "technical-writing/SKILL.md")
    yield read(REVIEW / "references/review-finding.schema.json")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("lane", choices=PREFIX)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--writing", type=Path)
    parser.add_argument("--instructions", action="store_true")
    parser.add_argument("--docs", action="store_true")
    parser.add_argument("--decision-record", action="store_true")
    args = parser.parse_args()
    if args.lane == "PROSE-REVIEW":
        if not args.writing or not (args.instructions or args.docs or args.decision_record):
            parser.error("PROSE-REVIEW needs --writing PLUGIN and at least one file type")
    elif args.writing or args.instructions or args.docs:
        parser.error("writing options require PROSE-REVIEW")
    elif args.decision_record and args.lane != "CODEBASE-DESIGN":
        parser.error("--decision-record requires CODEBASE-DESIGN or PROSE-REVIEW")

    body = "\n\n".join(materials(args))
    brief = tempfile.NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=args.directory.resolve(strict=True),
        prefix=f"{args.lane}-", suffix=".md", delete=False,
    )
    try:
        with brief:
            brief.write(body)
        print(brief.name, flush=True)
    except BaseException:
        Path(brief.name).unlink(missing_ok=True)
        raise


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, RuntimeError) as error:
        print(f"review-brief: {error}", file=sys.stderr)
        sys.exit(2)
