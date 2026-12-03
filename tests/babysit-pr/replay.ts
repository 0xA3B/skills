import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { runScript, withStubsOnPath } from "../run-script.js";
import { tempDir } from "../temp-dir.js";

const here = import.meta.dirname;

export type Snapshot = Record<string, unknown>;
export type Scenario = { snapshots: Snapshot[] };
// A write the fake gh recorded: a GraphQL mutation by name, or a REST call as `<METHOD> <endpoint>`,
// with the fields the script passed, except the GraphQL query itself.
export type Write = { call: string; fields: Record<string, string> };

export function pollScript(name: string): string {
  return path.resolve(here, "../../plugins/git/skills/babysit-pr/scripts", name);
}

export async function recorded(fixture: string): Promise<Scenario> {
  return JSON.parse(await readFile(path.join(here, "fixtures", fixture), "utf8"));
}

// Runs a script against the fake gh. The stub sleep advances the scenario one snapshot. Returns
// the writes the script made, in call order.
export async function replay(
  script: string,
  scenario: Scenario,
  args: string[],
  extraEnv: Record<string, string> = {},
): Promise<{ exitCode: number; stdout: string; writes: Write[] }> {
  const work = await tempDir();
  const bin = path.join(work, "bin");
  await mkdir(bin);
  await writeFile(path.join(work, "scenario.json"), JSON.stringify(scenario));
  await writeFile(
    path.join(bin, "gh"),
    `#!/bin/sh\nexec node "${path.join(here, "fake-gh.mjs")}" "$@"\n`,
  );
  await writeFile(
    path.join(bin, "sleep"),
    '#!/bin/sh\nn=$(cat "$FAKE_GH_DIR/clock" 2>/dev/null || echo 0)\necho $((n + 1)) >"$FAKE_GH_DIR/clock"\n',
  );
  await chmod(path.join(bin, "gh"), 0o755);
  await chmod(path.join(bin, "sleep"), 0o755);
  const { ACK_POLLS: _ackPolls, FAKE_GH_REAL: _real, ...env } = process.env;
  const { exitCode, stdout, stderr } = await runScript(script, args, {
    env: { ...withStubsOnPath(env, bin), FAKE_GH_DIR: work, REPO: "0xA3B/skills", ...extraEnv },
  });
  return {
    exitCode,
    stdout: exitCode === 0 ? stdout : stdout + stderr,
    writes: await readWrites(path.join(work, "writes.jsonl")),
  };
}

async function readWrites(file: string): Promise<Write[]> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch {
    return [];
  }
  return text
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as Write);
}

// Runs a script with an empty PATH, so it finds neither gh nor jq.
export async function runWithoutTools(
  script: string,
): Promise<{ exitCode: number; stdout: string }> {
  const { exitCode, stdout, stderr } = await runScript("/bin/bash", [script, "1"], {
    env: { PATH: await tempDir(), REPO: "0xA3B/skills" },
  });
  return { exitCode, stdout: exitCode === 0 ? stdout : stdout + stderr };
}
