import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

// A new, empty directory for one test. The setup file temp-root.ts removes it when the test file
// finishes, so no test cleans up after itself.
export async function tempDir(): Promise<string> {
  return mkdtemp(path.join(tmpdir(), "test-"));
}
