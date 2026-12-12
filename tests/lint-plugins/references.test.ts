import { mkdir, symlink } from "node:fs/promises";
import path from "node:path";

import { NodeServices } from "@effect/platform-node";
import { it } from "@effect/vitest";
import { Effect, FileSystem } from "effect";
import { describe, expect } from "vitest";

import { validateReferenceFiles } from "../../src/lint-plugins/references.ts";
import { lintPlugins } from "../../src/lint-plugins/runner.ts";
import { runEffect } from "../run-effect.ts";
import {
  createTestContext,
  diagnosticByRule,
  ruleIds,
  tempDir,
  writeText,
  writeValidPluginRepo,
} from "./test-utils.ts";

// The rules come from #264: "One check flags a reference longer than 100 lines that has no
// contents list. Another check flags a contents list whose entries no longer match the file's
// `##` headings in order."

// A reference with the given sections and enough filler under the last one to reach lineCount.
function reference(options: { intro?: string[]; sections: string[]; lineCount: number }): string {
  const lines = ["# Reference", "", ...(options.intro ?? [])];
  for (const section of options.sections) {
    lines.push(`## ${section}`, "", "Body.", "");
  }
  while (lines.length < options.lineCount) {
    lines.push("Filler.");
  }
  return `${lines.slice(0, options.lineCount).join("\n")}\n`;
}

async function lintReferences(files: Record<string, string>): Promise<{
  rules: string[];
  message: (ruleId: string) => string | undefined;
}> {
  const repoRoot = await tempDir();
  for (const [name, content] of Object.entries(files)) {
    await writeText(repoRoot, `skills/demo/references/${name}`, content);
  }
  const context = createTestContext(repoRoot);

  await runEffect(validateReferenceFiles(context, `${repoRoot}/skills/demo/references`));

  return {
    rules: ruleIds(context),
    message: (ruleId) => diagnosticByRule(context, ruleId)?.message,
  };
}

describe("reference file validation", () => {
  it("flags a reference longer than 100 lines that has no contents list", async () => {
    const linted = await lintReferences({
      "long.md": reference({ sections: ["First", "Second"], lineCount: 101 }),
    });

    expect(linted.rules).toStrictEqual(["repo/reference-contents-missing"]);
    expect(linted.message("repo/reference-contents-missing")).toContain("101 lines");
  });

  it("accepts a reference of exactly 100 lines without a contents list", async () => {
    const linted = await lintReferences({
      "limit.md": reference({ sections: ["First", "Second"], lineCount: 100 }),
    });

    expect(linted.rules).toStrictEqual([]);
  });

  it("accepts a long reference that opens with a Contents line in heading order, wrapped or not", async () => {
    const linted = await lintReferences({
      "inline.md": reference({
        intro: ["Contents: First section, Second section,", "Third section.", ""],
        sections: ["First section", "Second section", "Third section"],
        lineCount: 120,
      }),
    });

    expect(linted.rules).toStrictEqual([]);
  });

  it("accepts a wrapped Contents line in a file with CRLF line endings", async () => {
    const linted = await lintReferences({
      "crlf.md": reference({
        intro: ["Contents: First section, Second", "section, Third section.", ""],
        sections: ["First section", "Second section", "Third section"],
        lineCount: 120,
      }).replaceAll("\n", "\r\n"),
    });

    expect(linted.rules).toStrictEqual([]);
  });

  it("accepts a Contents section of links and ignores headings inside code fences", async () => {
    const lines = [
      "# Reference",
      "",
      "## Contents",
      "",
      "- [First](#first)",
      "- [A template](#a-template)",
      "",
      "## First",
      "",
      "Body.",
      "",
      "## A template",
      "",
      "```markdown",
      "## Purpose",
      "```",
      "",
      ...Array.from({ length: 100 }, () => "Filler."),
    ];
    const linted = await lintReferences({ "linked.md": `${lines.join("\n")}\n` });

    expect(linted.rules).toStrictEqual([]);
  });

  it.each([
    { name: "omits a heading", contents: "Contents: First, Third." },
    { name: "lists headings out of order", contents: "Contents: Second, First, Third." },
    { name: "names a heading the file no longer has", contents: "Contents: First, Old, Third." },
    { name: "stops before the last heading", contents: "Contents: First, Second." },
  ])("flags a contents list that $name, whatever the file's length", async ({ contents }) => {
    const linted = await lintReferences({
      "drift.md": reference({
        intro: [contents, ""],
        sections: ["First", "Second", "Third"],
        lineCount: 30,
      }),
    });

    expect(linted.rules).toStrictEqual(["repo/reference-contents-order"]);
    expect(linted.message("repo/reference-contents-order")).toContain("First, Second, Third");
  });

  it.each([
    ["an indented heading", "  ## Second"],
    ["a heading with a closing sequence", "## Second ##"],
  ])("reads %s as a section", async (_name, heading) => {
    const content = reference({
      intro: ["Contents: First.", ""],
      sections: ["First"],
      lineCount: 40,
    });
    const linted = await lintReferences({ "form.md": `${content}\n\n${heading}\n\nText.` });

    expect(linted.rules).toStrictEqual(["repo/reference-contents-order"]);
    expect(linted.message("repo/reference-contents-order")).toContain(
      'headings in order are "First, Second"',
    );
  });

  it("accepts a Contents section whose items are plain titles", async () => {
    const linted = await lintReferences({
      "plain.md": reference({
        intro: ["## Contents", "", "- First", "- Second", ""],
        sections: ["First", "Second"],
        lineCount: 120,
      }),
    });

    expect(linted.rules).toStrictEqual([]);
  });

  it("treats a contents list that names nothing, in a file with no sections, as no list", async () => {
    const linted = await lintReferences({
      "empty.md": reference({ intro: ["## Contents", ""], sections: [], lineCount: 120 }),
    });

    expect(linted.rules).toStrictEqual(["repo/reference-contents-missing"]);
  });

  it("flags an empty Contents section above real sections, whatever the file's length", async () => {
    const linted = await lintReferences({
      "unlisted.md": reference({
        intro: ["## Contents", ""],
        sections: ["First", "Second"],
        lineCount: 30,
      }),
    });

    expect(linted.rules).toStrictEqual(["repo/reference-contents-order"]);
    expect(linted.message("repo/reference-contents-order")).toContain(
      'headings in order are "First, Second"',
    );
  });

  it("reads a Contents line below the first section as body text, not as a contents list", async () => {
    const content = reference({ sections: ["First", "Second"], lineCount: 101 });
    const linted = await lintReferences({
      "late.md": content.replace("Body.", "Contents: Second."),
    });

    expect(linted.rules).toStrictEqual(["repo/reference-contents-missing"]);
  });

  it.effect(
    "fails when the references path cannot be listed for a reason other than its absence",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const repoRoot = yield* fs.makeTempDirectoryScoped();
        const referencesPath = path.join(repoRoot, "references");
        yield* fs.writeFileString(referencesPath, "Not a directory.\n");
        const failure = yield* Effect.flip(
          validateReferenceFiles(createTestContext(repoRoot), referencesPath),
        );
        expect(failure).toMatchObject({ _tag: "PlatformError", cause: { code: "ENOTDIR" } });
      }).pipe(Effect.provide(NodeServices.layer)),
  );

  it("reports a symlinked reference instead of following it", async () => {
    const repoRoot = await tempDir();
    const target = await writeText(
      repoRoot,
      "elsewhere/long.md",
      reference({ sections: ["First"], lineCount: 150 }),
    );
    await mkdir(path.join(repoRoot, "skills/demo/references"), { recursive: true });
    await symlink(target, path.join(repoRoot, "skills/demo/references/linked.md"));
    const context = createTestContext(repoRoot);

    await runEffect(validateReferenceFiles(context, path.join(repoRoot, "skills/demo/references")));

    expect(ruleIds(context)).toStrictEqual(["repo/reference-symlink"]);
  });

  it("reports a symlinked references directory instead of listing it", async () => {
    const repoRoot = await tempDir();
    await writeText(
      repoRoot,
      "elsewhere/long.md",
      reference({ sections: ["First"], lineCount: 150 }),
    );
    await mkdir(path.join(repoRoot, "skills/demo"), { recursive: true });
    await symlink(path.join(repoRoot, "elsewhere"), path.join(repoRoot, "skills/demo/references"));
    const context = createTestContext(repoRoot);

    await runEffect(validateReferenceFiles(context, path.join(repoRoot, "skills/demo/references")));

    expect(ruleIds(context)).toStrictEqual(["repo/reference-symlink"]);
  });

  it("checks only Markdown files and reports nothing for a missing directory", async () => {
    const linted = await lintReferences({
      "data.txt": reference({ sections: ["First"], lineCount: 300 }),
    });

    expect(linted.rules).toStrictEqual([]);
    const repoRoot = await tempDir();
    const context = createTestContext(repoRoot);
    await runEffect(validateReferenceFiles(context, `${repoRoot}/skills/none/references`));
    expect(ruleIds(context)).toStrictEqual([]);
  });

  it("runs over a skill's references and a plugin's shared references in a lint run", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    const long = reference({ sections: ["First"], lineCount: 150 });
    const skillReference = await writeText(
      repoRoot,
      "plugins/demo-plugin/skills/hello/references/long.md",
      long,
    );
    const pluginReference = await writeText(
      repoRoot,
      "plugins/demo-plugin/references/SHARED.md",
      long,
    );
    const repoLocalReference = await writeText(
      repoRoot,
      ".agents/skills/local/references/long.md",
      long,
    );
    await writeText(
      repoRoot,
      ".agents/skills/local/SKILL.md",
      "---\nname: local\ndescription: Use when a test needs a repo-local skill.\n---\n\n# Local\n",
    );

    const result = await runEffect(lintPlugins({ repoRoot }));

    expect(
      result.context.diagnostics
        .filter((diagnostic) => diagnostic.ruleId === "repo/reference-contents-missing")
        .map((diagnostic) => diagnostic.filePath)
        .sort(),
    ).toStrictEqual([repoLocalReference, pluginReference, skillReference].sort());
  });
});
