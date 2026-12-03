import { readFile } from "node:fs/promises";
import path from "node:path";

import { runScript, withStubsOnPath } from "../run-script.js";
import { tempDir } from "../temp-dir.js";
import { startFakeGh, type Scenario, type Write } from "./fake-gh.js";

export type { Scenario, Snapshot, Write } from "./fake-gh.js";

const here = import.meta.dirname;

export function pollScript(name: string): string {
  return path.resolve(here, "../../plugins/git/skills/babysit-pr/scripts", name);
}

export async function recorded(fixture: string): Promise<Scenario> {
  return JSON.parse(await readFile(path.join(here, "fixtures", fixture), "utf8"));
}

// Runs a script against a fake gh that answers from the scenario. The stub sleep advances the
// scenario one snapshot. Returns the writes the script made, in call order.
export async function replay(
  script: string,
  scenario: Scenario,
  args: string[],
  extraEnv: Record<string, string> = {},
): Promise<{ exitCode: number; stdout: string; writes: Write[] }> {
  const fake = await startFakeGh(await tempDir(), scenario);
  try {
    const { ACK_POLLS: _ackPolls, ...env } = process.env;
    const { exitCode, stdout, stderr } = await runScript(script, args, {
      env: { ...withStubsOnPath(env, fake.bin), REPO: "0xA3B/skills", ...extraEnv },
    });
    return { exitCode, stdout: exitCode === 0 ? stdout : stdout + stderr, writes: fake.writes };
  } finally {
    fake.close();
  }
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
