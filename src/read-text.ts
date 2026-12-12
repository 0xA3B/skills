import { Effect, FileSystem } from "effect";

// Preserve a leading byte-order mark for parsers and byte-sensitive instruction checks.
export const readText = Effect.fnUntraced(function* (filePath: string) {
  const fs = yield* FileSystem.FileSystem;
  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(yield* fs.readFile(filePath));
});
