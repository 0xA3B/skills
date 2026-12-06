import { Writable } from "node:stream";

import { describe, expect, it } from "vitest";

import { runScript, writeStdin } from "./run-script.js";

const node = process.execPath;

describe("runScript", () => {
  it("returns the exit code without an unhandled EPIPE when a child exits before reading input", async () => {
    const result = await runScript(node, ["-e", "process.exit(6)"], {
      env: {},
      input: "x".repeat(1024 * 1024),
    });

    expect(result).toStrictEqual({ exitCode: 6, stdout: "", stderr: "" });
  });

  it("closes stdin when input is omitted", async () => {
    const result = await runScript(
      node,
      ["-e", "process.stdin.resume(); process.stdin.on('end', () => process.stdout.write('eof'))"],
      { env: {} },
    );

    expect(result).toStrictEqual({ exitCode: 0, stdout: "eof", stderr: "" });
  });

  it("delivers input to stdin", async () => {
    const result = await runScript(node, ["-e", "process.stdin.pipe(process.stdout)"], {
      env: {},
      input: "hello\n",
    });

    expect(result).toStrictEqual({ exitCode: 0, stdout: "hello\n", stderr: "" });
  });
});

describe("writeStdin", () => {
  it.each(["EPIPE", "ECONNRESET"])(
    "closes cleanly without an unhandled error when writing emits %s",
    async (code) => {
      const stream = new Writable({
        write(_chunk, _encoding, callback) {
          callback(Object.assign(new Error(`write ${code}`), { code }));
        },
      });
      const closed = new Promise<void>((resolve) => stream.once("close", resolve));

      writeStdin(stream, "payload");

      await expect(closed).resolves.toBeUndefined();
    },
    1_000,
  );

  it("rethrows unexpected stdin errors", () => {
    const stream = new Writable({
      write(_chunk, _encoding, callback) {
        callback();
      },
    });
    writeStdin(stream);

    expect(() => {
      stream.emit("error", Object.assign(new Error("io error"), { code: "EIO" }));
    }).toThrow("io error");
  });
});
