// Records a poll script's GitHub reads from a real pull request as a replay fixture for the
// babysit-pr poll tests. The script runs as usual, with real sleeps, while the fake gh passes each
// call to the real gh and saves one snapshot per elapsed sleep.
//
// Usage: node --import tsx tests/babysit-pr/record-poll.ts <fixture.json> <poll-script> <script-args...>
//   Example: REPO=0xA3B/skills node --import tsx tests/babysit-pr/record-poll.ts \
//     tests/babysit-pr/fixtures/codex-clean.json \
//     plugins/git/skills/babysit-pr/scripts/poll-codex.sh 293 60 3
// Run unsandboxed: the real gh needs the keyring. The fixture holds public pull-request data
// trimmed to the fields the scripts read; review it before committing. Exits with the script's
// status, so a recording whose run ended in an observation failure (6) does not pass as clean.
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { startFakeGh } from "./fake-gh.js";

const [out, script, ...scriptArgs] = process.argv.slice(2);
if (out === undefined || script === undefined) {
  console.error("usage: record-poll.ts <fixture.json> <poll-script> <script-args...>");
  process.exit(2);
}

function realPath(tool: string): string {
  return execFileSync("/bin/sh", ["-c", `command -v ${tool}`], { encoding: "utf8" }).trim();
}

const work = mkdtempSync(path.join(tmpdir(), "record-poll-"));
const fake = await startFakeGh(
  work,
  { snapshots: [] },
  { gh: realPath("gh"), sleep: realPath("sleep") },
);
// The script must run asynchronously, because this process answers its gh calls.
const exitCode = await new Promise<number>((resolve) => {
  const child = spawn(script, scriptArgs, {
    stdio: "inherit",
    env: { ...process.env, PATH: `${fake.bin}${path.delimiter}${process.env["PATH"] ?? ""}` },
  });
  child.on("error", (error) => {
    console.error(`cannot run ${script}: ${error.message}`);
    resolve(127);
  });
  child.on("exit", (code) => resolve(code ?? 1));
});
fake.close();
writeFileSync(out, `${JSON.stringify(fake.scenario, null, 2)}\n`);
rmSync(work, { force: true, recursive: true });
console.log(`recorded ${out}; the script exited ${exitCode}`);
process.exit(exitCode);
