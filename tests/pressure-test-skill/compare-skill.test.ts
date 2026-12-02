import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, lstat, mkdir, mkdtemp, readFile, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { describe, expect, it } from "vitest";

import { commitFiles, fixtureGitEnvironment, git, writeFiles } from "../git-fixtures.js";

const execFileAsync = promisify(execFile);
const repoRoot = path.resolve(import.meta.dirname, "../..");
const compareSkill = path.join(
  repoRoot,
  ".agents/skills/pressure-test-skill/scripts/compare-skill.sh",
);
const targetSkill = path.join(repoRoot, ".agents/skills/pressure-test-skill");

// A minimal claude stub that emits a valid scoreable stream-json transcript and records calls.
async function stubClaude(): Promise<{ bin: string; callsLog: string }> {
  const bin = await mkdtemp(path.join(tmpdir(), "compare-skill-bin-"));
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

async function runCompareSkill(
  args: string[],
  bin: string,
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const env = fixtureGitEnvironment();
  try {
    const { stdout, stderr } = await execFileAsync(compareSkill, args, {
      cwd: repoRoot,
      env: { ...env, PATH: `${bin}${path.delimiter}${env["PATH"] ?? ""}` },
    });
    return { exitCode: 0, stdout, stderr };
  } catch (caught: unknown) {
    const failure = caught as { code: number; stdout: string; stderr: string };
    return { exitCode: failure.code, stdout: failure.stdout, stderr: failure.stderr };
  }
}

describe("compare-skill.sh", () => {
  it("copies an ordinary workspace into an isolated run and preserves the source", async () => {
    const base = await mkdtemp(path.join(tmpdir(), "compare-ordinary-"));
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
    const base = await mkdtemp(path.join(tmpdir(), "compare-symlink-ws-"));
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
      const base = await mkdtemp(path.join(tmpdir(), "compare-symlink-root-"));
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
    const base = await mkdtemp(path.join(tmpdir(), "compare-rerun-refuse-"));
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
    const base = await mkdtemp(path.join(tmpdir(), "compare-existing-empty-run-"));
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
    const base = await mkdtemp(path.join(tmpdir(), "compare-symlink-run-"));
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
    const base = await mkdtemp(path.join(tmpdir(), "compare-symlink-task-"));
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
});
