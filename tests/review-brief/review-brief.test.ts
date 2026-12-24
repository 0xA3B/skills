import { readFile, readdir, realpath, stat } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { runScript } from "../run-script.ts";
import { tempDir } from "../temp-dir.ts";

const engineering = path.resolve(import.meta.dirname, "../../plugins/engineering");
const review = "skills/review-changes";
const script = path.join(engineering, "scripts/review-brief.py");

function source(file: string) {
  return readFile(path.join(engineering, file), "utf8");
}

async function brief(lane: string, ...args: string[]) {
  const output = await tempDir();
  const result = await runScript("python3", ["-I", script, lane, output, ...args], {
    cwd: await tempDir(),
    env: process.env,
  });
  expect(result).toMatchObject({ exitCode: 0, stderr: "" });
  const file = result.stdout.trimEnd();
  expect(path.dirname(file)).toBe(await realpath(output));
  expect((await stat(file)).mode & 0o077).toBe(0);
  return readFile(file, "utf8");
}

describe.concurrent("review brief", () => {
  it("gives code reviewers the complete instructions without the orchestrator's setup and triage steps", async () => {
    const body = await brief("CODE-REVIEW");
    const skill = await source(`${review}/SKILL.md`);
    const workspace = await source("references/REVIEW-WORKSPACES.md");
    expect(body).toContain(await source(`${review}/references/CODE-REVIEW.md`));
    expect(body).toContain(await source("references/COMMENTS.md"));
    expect(body).toContain(await source(`${review}/references/review-finding.schema.json`));
    expect(body).toContain(
      skill
        .slice(skill.indexOf("## Finding contract"), skill.indexOf("## Triage and fixes"))
        .trim(),
    );
    expect(body).toContain(
      workspace
        .slice(workspace.indexOf("## Reviewer instructions"), workspace.indexOf("## Cleanup"))
        .trim(),
    );
    expect(body).toContain("CR-1");
    expect(body).not.toContain("## Triage and fixes");
    expect(body).not.toContain("## Setup");
  });

  it("includes experiment safeguards for test reviewers even when they can only review statically", async () => {
    const body = await brief("TEST-REVIEW");
    expect(body).toContain(await source(`${review}/references/TEST-REVIEW.md`));
    expect(body).toContain("## Reviewer instructions");
    expect(body.split("## Finding contract")[0]).toContain("TEST-1");
    expect(body).not.toContain("# Code comments");
  });

  it("keeps spec adherence read-only and independent of the writing plugin", async () => {
    const body = await brief("SPEC-ADHERENCE");
    expect(body).toContain(await source(`${review}/references/SPEC-ADHERENCE.md`));
    expect(body).toContain("SPEC-1");
    expect(body).not.toContain("## Reviewer instructions");
  });

  it("includes design and comment guidance, smells and decision gates for a new record", async () => {
    const body = await brief("CODEBASE-DESIGN", "--decision-record");
    expect(body).toContain(await source("skills/codebase-design/SKILL.md"));
    expect(body).toContain(await source("references/COMMENTS.md"));
    expect(body).toContain(await source(`${review}/references/FOWLER-SMELLS.md`));
    expect(body).toContain(await source("skills/decision-records/SKILL.md"));
    expect(body).toContain("CBD-1");
  });

  it("gives API reviewers the design skill without the design lane", async () => {
    const body = await brief("API-SEAM");
    expect(body).toContain(await source("skills/codebase-design/SKILL.md"));
    expect(body).toContain("API-1");
    expect(body).not.toContain("# Codebase design lane");
    expect(body).not.toContain("# Fowler smell baseline");
  });

  const writing = path.join(engineering, "../writing");
  it("preserves both writing standards and the checklist verbatim for mixed prose", async () => {
    const body = await brief("PROSE-REVIEW", "--writing", writing, "--instructions", "--docs");
    expect(body).toContain(await source("../writing/skills/agent-instructions/SKILL.md"));
    expect(body).toContain(
      await source("../writing/skills/agent-instructions/references/review-checklist.md"),
    );
    expect(body).toContain(await source("../writing/skills/technical-writing/SKILL.md"));
    expect(body).toContain("PROSE-1");
    expect(body).not.toContain("# Decision records");
  });

  it("pairs decision record rules with technical writing for record prose alone", async () => {
    const body = await brief("PROSE-REVIEW", "--writing", writing, "--decision-record");
    expect(body).toContain(await source("skills/decision-records/SKILL.md"));
    expect(body).toContain(await source("../writing/skills/technical-writing/SKILL.md"));
    expect(body).not.toContain("# Agent instructions");
  });

  it.each([
    ["PROSE-REVIEW", "--writing", writing],
    ["PROSE-REVIEW", "--instructions"],
    ["CODE-REVIEW", "--docs"],
    ["API-SEAM", "--decision-record"],
  ])("refuses invalid options for %s %s without issuing a brief", async (lane, ...args) => {
    const cwd = await tempDir();
    const result = await runScript("python3", ["-I", script, lane, cwd, ...args], {
      cwd,
      env: process.env,
    });
    expect(result).toMatchObject({ exitCode: 2, stdout: "" });
    expect(await readdir(cwd)).toStrictEqual([]);
  });

  it("reports a missing writing source without issuing a partial brief", async () => {
    const cwd = await tempDir();
    const result = await runScript(
      "python3",
      ["-I", script, "PROSE-REVIEW", cwd, "--writing", cwd, "--instructions"],
      { cwd, env: process.env },
    );
    expect(result).toMatchObject({ exitCode: 2, stdout: "" });
    expect(result.stderr).toContain("agent-instructions/SKILL.md");
    expect(await readdir(cwd)).toStrictEqual([]);
  });

  it("removes a partial brief when the filesystem rejects a write", async () => {
    const cwd = await tempDir();
    const limit = `import os, resource, signal, sys
resource.setrlimit(resource.RLIMIT_FSIZE, (512, 512))
signal.signal(signal.SIGXFSZ, signal.SIG_IGN)
os.execv(sys.executable, [sys.executable, "-I", *sys.argv[1:]])`;
    const result = await runScript("python3", ["-I", "-c", limit, script, "CODE-REVIEW", cwd], {
      cwd,
      env: process.env,
    });
    expect(result).toMatchObject({ exitCode: 2, stdout: "" });
    expect(await readdir(cwd)).toStrictEqual([]);
  });
});
