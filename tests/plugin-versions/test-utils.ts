import { commitFiles, git, setOriginMain, tempRepo } from "../git-fixtures.ts";

export function manifest(version: string): string {
  return `${JSON.stringify({ name: "demo", version }, null, 2)}\n`;
}

// main holds plugins/demo at 1.0.0; the returned repository is on a feature branch from it.
export async function featureBranchRepo(): Promise<string> {
  const repoRoot = await tempRepo();
  const base = await commitFiles(repoRoot, "chore: seed", {
    "plugins/demo/plugin.json": manifest("1.0.0"),
    "plugins/demo/README.md": "# Demo\n",
    "plugins/demo/skills/hello/SKILL.md": "Hello.\n",
    "plugins/demo/skills/hello/evals/triggers.yaml": "version: 1\n",
  });
  await setOriginMain(repoRoot, base);
  await git(repoRoot, "switch", "--quiet", "--create", "feature");
  return repoRoot;
}
