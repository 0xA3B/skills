import { existsSync } from "node:fs";
import {
  chmod,
  link,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  symlink,
} from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { describe, expect, it } from "vitest";

import { commitFiles, fixtureGitEnvironment, git, tempRepo, writeFiles } from "../git-fixtures.ts";
import { runScript } from "../run-script.ts";
import { tempDir } from "../temp-dir.ts";

const script = path.resolve(
  import.meta.dirname,
  "../../plugins/engineering/scripts/review-workspace.py",
);

function workspace(cwd: string, ...args: string[]) {
  return runScript("python3", ["-I", script, ...args], { cwd, env: fixtureGitEnvironment() });
}

async function create(source: string) {
  const result = await workspace(source, "create");
  expect(result).toMatchObject({ exitCode: 0 });
  return result.stdout.trimEnd();
}

describe.concurrent("review workspace", () => {
  it("copies the working view of a linked checkout without sharing its files or Git state", async () => {
    const repo = await tempRepo();
    const head = await commitFiles(repo, "seed", {
      a: "base",
      obsolete: "",
      ".gitignore": ".local/\n",
    });
    const source = path.join(path.dirname(repo), "topic branch");
    await git(repo, "worktree", "add", "--detach", source, head);
    await writeFiles(source, { a: "index", b: "new" });
    await git(source, "add", "a", "b");
    await rm(path.join(source, "obsolete"));
    await writeFiles(source, {
      a: "worktree",
      "dir/new file": "untracked",
      ".local/private": "ignored",
    });
    const copy = await create(source);
    expect(await git(copy, "rev-parse", "HEAD")).toBe(head);
    expect(await git(copy, "remote")).toBe("");
    expect(await readFile(path.join(copy, "a"), "utf8")).toBe("worktree");
    expect(await readFile(path.join(copy, "b"), "utf8")).toBe("new");
    expect(await readFile(path.join(copy, "dir/new file"), "utf8")).toBe("untracked");
    expect(existsSync(path.join(copy, "obsolete"))).toBe(false);
    expect(existsSync(path.join(copy, ".local/private"))).toBe(false);
    await writeFiles(copy, { a: "mutation" });
    await git(copy, "add", "a");
    expect(await readFile(path.join(source, "a"), "utf8")).toBe("worktree");
    expect(await git(source, "show", ":a")).toBe("index");
  });

  it("detects drift on either side and gives a returning reviewer the fix without old mutations", async () => {
    const source = await tempRepo();
    await commitFiles(source, "seed", { a: "original" });
    await symlink("a", path.join(source, "link"));
    await chmod(path.join(source, "a"), 0o755);
    const one = await create(source);
    const two = await create(source);
    expect((await workspace(source, "verify", one)).exitCode).toBe(0);
    await writeFiles(one, { link: "mutated" });
    expect((await workspace(source, "verify", one)).exitCode).toBe(1);
    expect((await workspace(source, "verify", two)).exitCode).toBe(0);
    await chmod(path.join(source, "a"), 0o644);
    expect((await workspace(source, "verify", two)).exitCode).toBe(1);
    await chmod(path.join(source, "a"), 0o755);
    await writeFiles(source, { a: "fixed" });
    expect((await workspace(source, "verify", two)).exitCode).toBe(1);
    const fresh = await create(source);
    expect(await readFile(path.join(fresh, "link"), "utf8")).toBe("fixed");
    expect((await workspace(source, "verify", fresh)).exitCode).toBe(0);
    await git(source, "commit", "--allow-empty", "-m", "new revision");
    expect((await workspace(source, "verify", fresh)).exitCode).toBe(1);
    expect((await workspace(source, "remove", one)).exitCode).toBe(0);
    expect(existsSync(one)).toBe(false);
    expect(await readFile(path.join(two, "a"), "utf8")).toBe("original");
  });

  it("refuses cleanup of unrelated, substituted or redirected directories", async () => {
    const source = await tempRepo();
    await commitFiles(source, "seed", { a: "original" });
    const copy = await create(source);
    const other = await realpath(await tempRepo());
    for (const target of [source, other]) {
      expect((await workspace(source, "remove", target)).exitCode).toBe(2);
    }
    expect((await workspace(other, "remove", copy)).exitCode).toBe(2);
    await rename(copy, copy + "-moved");
    await symlink(source, copy);
    expect((await workspace(source, "remove", copy)).exitCode).toBe(2);
    await rm(copy);
    await writeFiles(copy, { keep: "unrelated" });
    expect((await workspace(source, "remove", copy)).exitCode).toBe(2);
    expect(await readFile(path.join(copy, "keep"), "utf8")).toBe("unrelated");
    expect(await readFile(path.join(source, "a"), "utf8")).toBe("original");
  });

  it("rejects a copy hard-linked to a source file even when the bytes and modes match", async () => {
    const source = await tempRepo();
    await commitFiles(source, "seed", { a: "original" });
    await link(path.join(source, "a"), path.join(source, "alias"));
    const copy = await create(source);
    expect((await workspace(source, "verify", copy)).exitCode).toBe(0);
    await rm(path.join(copy, "a"));
    await link(path.join(source, "alias"), path.join(copy, "a"));
    const result = await workspace(source, "verify", copy);
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("hard link");
    expect((await workspace(source, "remove", copy)).exitCode).toBe(0);
    expect(await readFile(path.join(source, "a"), "utf8")).toBe("original");
  });

  it.for([0o4000, 0o2000, 0o1000])("refuses special permission bit %i", async (bit, { skip }) => {
    const source = await tempRepo();
    await commitFiles(source, "seed", { a: "fixture" });
    const fixture = path.join(source, "a");
    await chmod(fixture, bit | 0o644);
    if (((await stat(fixture)).mode & bit) === 0) {
      skip("The filesystem or sandbox stripped the requested bit during fixture setup");
    }
    const result = await workspace(source, "create");
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("special permission");
  });

  it("refuses a chain of links to an ignored target missing from the copy", async () => {
    const source = await tempRepo();
    await commitFiles(source, "seed", { ".gitignore": "ignored\n" });
    await writeFiles(source, { ignored: "private" });
    await symlink("ignored", path.join(source, "middle"));
    await symlink("middle", path.join(source, "first"));
    const result = await workspace(source, "create");
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("symlink");
  });

  it("refuses a symlink whose copied target disappears before verification", async () => {
    const source = await tempRepo();
    await commitFiles(source, "seed", { target: "file" });
    await symlink("target", path.join(source, "a"));
    const copy = await create(source);
    await rm(path.join(copy, "target"));
    const result = await workspace(source, "verify", copy);
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("symlink");
  });

  it("refuses links that leave the copy even if they point back inside the source", async () => {
    const source = await tempRepo();
    await commitFiles(source, "seed", { a: "original" });
    await symlink("../repo/a", path.join(source, "escaping"));
    const result = await workspace(source, "create");
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("symlink");
  });

  it("refuses a nested Git checkout instead of silently omitting its files", async () => {
    const source = await tempRepo();
    await commitFiles(source, "seed", { a: "original" });
    await git(source, "init", "--quiet", "nested");
    const result = await workspace(source, "create");
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("nested");
  });

  it("refuses shallow history instead of issuing a copy with missing parents", async () => {
    const repo = await tempRepo();
    await commitFiles(repo, "first", { a: "original" });
    await commitFiles(repo, "second", { a: "new" });
    const shallow = path.join(path.dirname(repo), "shallow");
    await git(path.dirname(repo), "clone", "--depth=1", pathToFileURL(repo).href, shallow);
    const result = await workspace(shallow, "create");
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("shallow");
  });

  it("refuses an ignored temporary directory inside the reviewed source", async () => {
    const source = await tempRepo();
    await commitFiles(source, "seed", { ".gitignore": "tmp/\n" });
    await writeFiles(source, { "tmp/keep": "" });
    const result = await runScript("python3", ["-I", script, "create"], {
      cwd: source,
      env: { ...fixtureGitEnvironment(), TMPDIR: path.join(source, "tmp") },
    });
    expect(result.exitCode).toBe(2);
    expect(await readdir(path.join(source, "tmp"))).toStrictEqual(["keep"]);
  });

  it("refuses sparse entries and cleans up the incomplete workspace", async () => {
    const source = await tempRepo();
    await commitFiles(source, "seed", { a: "original" });
    await git(source, "update-index", "--skip-worktree", "a");
    await rm(path.join(source, "a"));
    const temp = await tempDir();
    const result = await runScript("python3", ["-I", script, "create"], {
      cwd: source,
      env: { ...fixtureGitEnvironment(), TMPDIR: temp },
    });
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("sparse");
    expect(await readdir(temp)).toStrictEqual([]);
  });

  it("verifies the actual files even when the index contains a forced addition", async () => {
    const source = await tempRepo();
    await commitFiles(source, "seed", { ".gitignore": "out/\n" });
    await writeFiles(source, { "out/fixture": "sample" });
    await git(source, "add", "--force", "out/fixture");
    const copy = await create(source);
    expect((await workspace(source, "verify", copy)).exitCode).toBe(0);
    await writeFiles(copy, { "out/leaked": "artifact" });
    expect((await workspace(source, "verify", copy)).exitCode).toBe(1);
  });

  it("respects the author's global excludes without inheriting Git directory overrides", async () => {
    const source = await tempRepo();
    await commitFiles(source, "seed", { a: "original" });
    const parent = path.dirname(source);
    const config = path.join(parent, "global");
    await writeFiles(parent, { excludes: "private-note\n" });
    await git(
      source,
      "config",
      "--file",
      config,
      "core.excludesFile",
      path.join(parent, "excludes"),
    );
    await writeFiles(source, { "private-note": "local" });
    const result = await runScript("python3", ["-I", script, "create"], {
      cwd: source,
      env: { ...fixtureGitEnvironment(), GIT_CONFIG_GLOBAL: config, GIT_DIR: "/missing" },
    });
    expect(result.exitCode).toBe(0);
    expect(existsSync(path.join(result.stdout.trimEnd(), "private-note"))).toBe(false);
  });

  it("refuses a Git directory redirected back to the source", async () => {
    const source = await tempRepo();
    await commitFiles(source, "seed", { a: "original" });
    const copy = await create(source);
    await rename(path.join(copy, ".git"), copy + "-git");
    await symlink(path.join(source, ".git"), path.join(copy, ".git"));
    expect((await workspace(source, "verify", copy)).exitCode).toBe(2);
  });
});
