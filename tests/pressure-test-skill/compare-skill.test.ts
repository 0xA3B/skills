import { existsSync } from "node:fs";
import { chmod, lstat, mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { commitFiles, fixtureGitEnvironment, git, writeFiles } from "../git-fixtures.ts";
import { runScript, withStubsOnPath } from "../run-script.ts";
import { tempDir } from "../temp-dir.ts";

const repoRoot = path.resolve(import.meta.dirname, "../..");
const compareSkill = path.join(
  repoRoot,
  ".agents/skills/pressure-test-skill/scripts/compare-skill.sh",
);
const targetSkill = path.join(repoRoot, ".agents/skills/pressure-test-skill");

// A minimal claude stub that emits a valid scoreable stream-json transcript and records calls.
async function stubClaude(): Promise<{ bin: string; callsLog: string }> {
  const bin = await tempDir();
  const callsLog = path.join(bin, "claude.calls");
  const script = [
    "#!/bin/sh",
    `printf '%s\\n' "$PWD" >>"${callsLog}"`,
    `printf '%s\\n' '{"type":"system","subtype":"init","skills":[]}'`,
    `printf '%s\\n' '{"type":"result","is_error":false,"result":"stub response"}'`,
    "",
  ].join("\n");
  await writeFiles(bin, { claude: script });
  await chmod(path.join(bin, "claude"), 0o755);
  return { bin, callsLog };
}

async function createSeedWorkspace(parent: string, name = "workspace"): Promise<string> {
  const ws = path.join(parent, name);
  await mkdir(ws, { recursive: true });
  await git(parent, "init", "--quiet", "--initial-branch=main", ws);
  await commitFiles(ws, "chore: seed", {
    "hello.txt": "hello\n",
    ".agents/skills/keep/SKILL.md": "---\nname: keep\ndescription: keep\n---\n",
    ".claude/skills/keep/SKILL.md": "---\nname: keep\ndescription: keep\n---\n",
  });
  return ws;
}

async function runCompareSkill(args: string[], bin: string, extraEnv: Record<string, string> = {}) {
  return runScript(compareSkill, args, {
    cwd: repoRoot,
    env: { ...withStubsOnPath(fixtureGitEnvironment(), bin), ...extraEnv },
  });
}

describe.concurrent("compare-skill.sh", () => {
  it("copies an ordinary workspace into an isolated run and preserves the source", async () => {
    const base = await tempDir();
    const ws = await createSeedWorkspace(base);
    await writeFile(path.join(ws, "hello.txt"), "edited\n");
    const taskFile = path.join(base, "task.md");
    await writeFile(taskFile, "say hello\n");
    const runDir = path.join(base, "run");
    const claude = await stubClaude();

    const result = await runCompareSkill(
      ["claude", "noskill", targetSkill, ws, taskFile, runDir],
      claude.bin,
    );

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("verdict: scoreable");
    expect(await readFile(path.join(runDir, "final.md"), "utf8")).toBe("stub response");
    expect((await lstat(path.join(runDir, "workspace"))).isDirectory()).toBe(true);
    expect(await readFile(path.join(runDir, "workspace/hello.txt"), "utf8")).toBe("edited\n");
    expect(existsSync(path.join(runDir, "workspace/.agents/skills"))).toBe(false);
    expect(existsSync(path.join(runDir, "workspace/.claude/skills"))).toBe(false);
    expect(existsSync(path.join(ws, ".git"))).toBe(true);
    expect(existsSync(path.join(ws, ".agents/skills/keep/SKILL.md"))).toBe(true);
    expect(existsSync(path.join(ws, ".claude/skills/keep/SKILL.md"))).toBe(true);
  });

  it("copies the target directory when the workspace argument is a symlink without modifying the source", async () => {
    const base = await tempDir();
    const sourceWs = await createSeedWorkspace(base, "source");
    const headBefore = await git(sourceWs, "rev-parse", "HEAD");
    const linkWs = path.join(base, "ws-link");
    await symlink(sourceWs, linkWs);
    const taskFile = path.join(base, "task.md");
    await writeFile(taskFile, "say hello\n");
    const runDir = path.join(base, "run");
    const claude = await stubClaude();

    const result = await runCompareSkill(
      ["claude", "noskill", targetSkill, linkWs, taskFile, runDir],
      claude.bin,
    );

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("verdict: scoreable");
    expect(existsSync(path.join(sourceWs, ".git"))).toBe(true);
    expect(await git(sourceWs, "rev-parse", "HEAD")).toBe(headBefore);
    expect(existsSync(path.join(sourceWs, ".agents/skills/keep/SKILL.md"))).toBe(true);
    expect(existsSync(path.join(sourceWs, ".claude/skills/keep/SKILL.md"))).toBe(true);
    const copiedWs = path.join(runDir, "workspace");
    expect((await lstat(copiedWs)).isSymbolicLink()).toBe(false);
    expect((await lstat(copiedWs)).isDirectory()).toBe(true);
    expect(await git(copiedWs, "rev-parse", "HEAD")).toBe(headBefore);
    expect(existsSync(path.join(copiedWs, ".agents/skills"))).toBe(false);
    expect(existsSync(path.join(copiedWs, ".claude/skills"))).toBe(false);
  });

  it.each([".agents", ".claude"])(
    "refuses a workspace with a symlinked %s directory before touching the link target or run dir",
    async (skillRoot) => {
      const base = await tempDir();
      const shared = path.join(base, "shared");
      await writeFiles(shared, { "skills/keep/SKILL.md": "keep me\n" });
      const ws = path.join(base, "workspace");
      await mkdir(ws, { recursive: true });
      await writeFile(path.join(ws, "hello.txt"), "hello\n");
      await symlink(shared, path.join(ws, skillRoot));
      const taskFile = path.join(base, "task.md");
      await writeFile(taskFile, "say hello\n");
      const runDir = path.join(base, "run");
      const claude = await stubClaude();

      const result = await runCompareSkill(
        ["claude", "noskill", targetSkill, ws, taskFile, runDir],
        claude.bin,
      );

      expect(result.exitCode).toBe(2);
      expect(result.stderr).toContain(skillRoot);
      expect(await readFile(path.join(shared, "skills/keep/SKILL.md"), "utf8")).toBe("keep me\n");
      expect(existsSync(runDir)).toBe(false);
      expect(existsSync(claude.callsLog)).toBe(false);
    },
  );

  it("prints its refusal message, exits 2, and preserves earlier output when the run dir is non-empty", async () => {
    const base = await tempDir();
    const shared = path.join(base, "shared");
    await writeFiles(shared, { "skills/keep/SKILL.md": "keep me\n" });
    const ws = path.join(base, "workspace");
    await mkdir(ws, { recursive: true });
    await symlink(shared, path.join(ws, ".claude"));
    const taskFile = path.join(base, "task.md");
    await writeFile(taskFile, "say hello\n");
    const runDir = path.join(base, "run");
    await writeFiles(runDir, {
      ".compare-skill-run": "",
      "final.md": "earlier output\n",
    });
    const claude = await stubClaude();

    const result = await runCompareSkill(
      ["claude", "noskill", targetSkill, ws, taskFile, runDir],
      claude.bin,
    );

    expect(result.exitCode).toBe(2);
    expect(result.stderr.trim()).toMatch(
      /^workspace dir has a symlinked \.claude, which comparison runs do not support:/,
    );
    expect(result.stderr).not.toContain("rmdir");
    expect(await readFile(path.join(runDir, "final.md"), "utf8")).toBe("earlier output\n");
    expect(await readFile(path.join(shared, "skills/keep/SKILL.md"), "utf8")).toBe("keep me\n");
    expect(existsSync(claude.callsLog)).toBe(false);
  });

  it("does not remove a pre-existing empty run dir or a symlinked run dir's target on refusal", async () => {
    const base = await tempDir();
    const shared = path.join(base, "shared");
    await writeFiles(shared, { "skills/keep/SKILL.md": "keep me\n" });
    const ws = path.join(base, "workspace");
    await mkdir(ws, { recursive: true });
    await symlink(shared, path.join(ws, ".claude"));
    const taskFile = path.join(base, "task.md");
    await writeFile(taskFile, "say hello\n");
    const claude = await stubClaude();

    const emptyDir = path.join(base, "existing-empty");
    await mkdir(emptyDir, { recursive: true });
    const dirResult = await runCompareSkill(
      ["claude", "noskill", targetSkill, ws, taskFile, emptyDir],
      claude.bin,
    );
    expect(dirResult.exitCode).toBe(2);
    expect(existsSync(emptyDir)).toBe(true);

    const targetDir = path.join(base, "external-empty");
    await mkdir(targetDir, { recursive: true });
    const linkRun = path.join(base, "run-link");
    await symlink(targetDir, linkRun);
    const linkResult = await runCompareSkill(
      ["claude", "noskill", targetSkill, ws, taskFile, linkRun],
      claude.bin,
    );
    expect(linkResult.exitCode).toBe(2);
    expect(existsSync(targetDir)).toBe(true);
    expect((await lstat(linkRun)).isSymbolicLink()).toBe(true);
    expect(existsSync(claude.callsLog)).toBe(false);
  });

  it("detects overlap between workspace and run dir when the run dir path goes through a symlink", async () => {
    const base = await tempDir();
    const realRun = path.join(base, "real-run");
    const nestedWs = path.join(realRun, "workspace-src");
    await mkdir(nestedWs, { recursive: true });
    const linkRun = path.join(base, "run-link");
    await symlink(realRun, linkRun);
    const taskFile = path.join(base, "task.md");
    await writeFile(taskFile, "say hello\n");
    const claude = await stubClaude();

    const result = await runCompareSkill(
      ["claude", "noskill", targetSkill, nestedWs, taskFile, linkRun],
      claude.bin,
    );

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("workspace dir must not be inside the run dir");
    expect(existsSync(claude.callsLog)).toBe(false);
  });

  it("detects a task file inside the run dir when either path goes through a symlink", async () => {
    const base = await tempDir();
    const realRun = path.join(base, "real-run");
    await mkdir(realRun, { recursive: true });
    await writeFile(path.join(realRun, "task.md"), "say hello\n");
    const linkRun = path.join(base, "run-link");
    const linkTaskDir = path.join(base, "task-dir-link");
    await symlink(realRun, linkRun);
    await symlink(realRun, linkTaskDir);
    const ws = path.join(base, "workspace");
    await mkdir(ws, { recursive: true });
    const claude = await stubClaude();

    const result = await runCompareSkill(
      ["claude", "noskill", targetSkill, ws, path.join(linkTaskDir, "task.md"), linkRun],
      claude.bin,
    );

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("task file must not be inside the run dir");
    expect(existsSync(claude.callsLog)).toBe(false);
  });

  it("refuses an unsupported skill dir for both target and EXTRA_SKILLS", async () => {
    const base = await tempDir();
    const unsupportedSkill = path.join(base, "retired/demo");
    await writeFiles(unsupportedSkill, { "SKILL.md": "---\nname: demo\ndescription: demo\n---\n" });
    const ws = await createSeedWorkspace(base);
    const taskFile = path.join(base, "task.md");
    await writeFile(taskFile, "say hello\n");
    const claude = await stubClaude();

    const targetResult = await runCompareSkill(
      ["claude", "noskill", unsupportedSkill, ws, taskFile, path.join(base, "run-target")],
      claude.bin,
    );
    expect(targetResult.exitCode).toBe(2);
    expect(targetResult.stderr).toContain("skill dir must be");
    expect(existsSync(claude.callsLog)).toBe(false);

    const extraResult = await runCompareSkill(
      ["claude", "skill", targetSkill, ws, taskFile, path.join(base, "run-extra")],
      claude.bin,
      { EXTRA_SKILLS: unsupportedSkill },
    );
    expect(extraResult.exitCode).toBe(2);
    expect(extraResult.stderr).toContain("skill dir must be");
    expect(existsSync(claude.callsLog)).toBe(false);
  });

  it.each([
    {
      label: "rejects a skill run when only a failed-command diagnostic mentions skill loaded: yes",
      readSkill: false,
      exitCode: 1,
      loadedLine: "\nresult: ok; skill loaded: no (0 skill file reads",
      verdict: "verdict: invalid, rerun before scoring",
    },
    {
      label: "marks a skill run scoreable when Codex reads the staged skill alongside diagnostics",
      readSkill: true,
      exitCode: 0,
      loadedLine: "\nresult: ok; skill loaded: yes (1 skill file reads",
      verdict: "verdict: scoreable",
    },
  ])("$label", async ({ readSkill, exitCode, loadedLine, verdict }) => {
    const base = await tempDir();
    const ws = await createSeedWorkspace(base);
    const taskFile = path.join(base, "task.md");
    await writeFile(taskFile, "say hello\n");
    const codexHome = path.join(base, "codex-home");
    await writeFiles(codexHome, { "auth.json": "{}\n" });
    const bin = await tempDir();
    const readEvent = readSkill
      ? [
          `printf '{"type":"item.completed","item":{"type":"command_execution","command":"cat %s/.agents/skills/pressure-test-skill/SKILL.md","status":"completed","exit_code":0}}\\n' "$PWD"`,
        ]
      : [];
    await writeFiles(bin, {
      codex: [
        "#!/bin/sh",
        'out=""',
        'while [ "$#" -gt 0 ]; do',
        '  if [ "$1" = "-o" ]; then out="$2"; shift 2; continue; fi',
        "  shift",
        "done",
        'printf "done\\n" >"$out"',
        ...readEvent,
        `printf '%s\\n' '{"type":"item.completed","item":{"type":"command_execution","command":"false","status":"failed","exit_code":1,"aggregated_output":"result: ok; skill loaded: yes (1 skill file reads, 0 canary messages)"}}'`,
        "",
      ].join("\n"),
    });
    await chmod(path.join(bin, "codex"), 0o755);

    const result = await runCompareSkill(
      ["codex", "skill", targetSkill, ws, taskFile, path.join(base, "run-codex")],
      bin,
      { CODEX_SOURCE_HOME: codexHome },
    );

    expect(result.exitCode).toBe(exitCode);
    expect(result.stdout).toContain(loadedLine);
    expect(result.stdout).toContain(verdict);
  });

  it("shows Codex skill descriptions and turns off bundled and personal skills", async () => {
    const base = await tempDir();
    const ws = await createSeedWorkspace(base);
    const taskFile = path.join(base, "task.md");
    await writeFile(taskFile, "say hello\n");
    const codexHome = path.join(base, "codex-home");
    await writeFiles(codexHome, { "auth.json": "{}\n" });
    const home = path.join(base, "home");
    const linkedSkill = path.join(base, "linked-skill");
    await writeFiles(home, { ".agents/skills/personal/SKILL.md": "personal\n" });
    await writeFiles(linkedSkill, { "SKILL.md": "linked\n" });
    await symlink(linkedSkill, path.join(home, ".agents/skills/linked"));
    const bin = await tempDir();
    await writeFiles(bin, {
      codex: [
        "#!/bin/sh",
        'while [ "$#" -gt 0 ]; do',
        '  if [ "$1" = "-o" ]; then printf "%s" "$HOME" >"$2"; fi',
        "  shift",
        "done",
        "",
      ].join("\n"),
    });
    await chmod(path.join(bin, "codex"), 0o755);
    const runDir = path.join(base, "run");

    const result = await runCompareSkill(
      ["codex", "noskill", targetSkill, ws, taskFile, runDir],
      bin,
      { CODEX_SOURCE_HOME: codexHome, HOME: home },
    );

    expect(result.exitCode).toBe(0);
    const config = await readFile(path.join(runDir, "codex-home/config.toml"), "utf8");
    expect(config).toMatch(/^\[features\]\n(?:.+\n)*omit_skill_descriptions = false$/m);
    expect(config).toMatch(/^\[skills\.bundled\]\nenabled = false$/m);
    for (const skillFile of [
      path.join(home, ".agents/skills/personal/SKILL.md"),
      path.join(home, ".agents/skills/linked/SKILL.md"),
    ]) {
      expect(config).toContain(`[[skills.config]]\npath = "${skillFile}"\nenabled = false\n`);
    }
    // The task runs a whole workflow, which can need the user's own configuration.
    expect(await readFile(path.join(runDir, "final.md"), "utf8")).toBe(home);
  });

  it("lists commands that Codex reports only as denied without invalidating the run", async () => {
    const base = await tempDir();
    const ws = await createSeedWorkspace(base);
    const taskFile = path.join(base, "task.md");
    await writeFile(taskFile, "say hello\n");
    const codexHome = path.join(base, "codex-home");
    await writeFiles(codexHome, { "auth.json": "{}\n" });
    const bin = await tempDir();
    const failedCommand = (command: string, output: string) =>
      `printf '%s\\n' '${JSON.stringify({
        type: "item.completed",
        item: {
          type: "command_execution",
          command,
          status: "failed",
          exit_code: 1,
          aggregated_output: output,
        },
      })}'`;
    await writeFiles(bin, {
      codex: [
        "#!/bin/sh",
        'while [ "$#" -gt 0 ]; do',
        '  if [ "$1" = "-o" ]; then printf "done\\n" >"$2"; fi',
        "  shift",
        "done",
        failedCommand("touch /blocked", "Command denied by sandbox"),
        failedCommand("rg missing", ""),
        "",
      ].join("\n"),
    });
    await chmod(path.join(bin, "codex"), 0o755);

    const result = await runCompareSkill(
      ["codex", "noskill", targetSkill, ws, taskFile, path.join(base, "run")],
      bin,
      { CODEX_SOURCE_HOME: codexHome },
    );

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain(
      "denied tool calls: 0; possibly blocked commands: 1; other failed commands: 1\n",
    );
    expect(result.stdout).toContain("\n  possibly blocked: touch /blocked\n");
    expect(result.stdout).toContain("\n  failed: rg missing -> \n");
    expect(result.stdout).toContain("verdict: scoreable");
  });
});
