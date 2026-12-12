import path from "node:path";

import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Effect, FileSystem } from "effect";

import { listMarketplacePlugins } from "../../src/trigger-evals/marketplace.ts";

layer(NodeServices.layer)("listMarketplacePlugins", (it) => {
  it.effect.each([
    { plugins: {}, expected: "expected a marketplace catalog with a plugins array." },
    {
      plugins: [{ name: "", source: "./plugins/demo" }],
      expected: "plugins[0] is missing a plugin name.",
    },
  ])(
    "rejects malformed catalogs with $expected",
    Effect.fnUntraced(function* ({ plugins, expected }) {
      const fs = yield* FileSystem.FileSystem;
      const root = yield* fs.makeTempDirectoryScoped();
      const catalog = path.join(root, ".claude-plugin", "marketplace.json");
      yield* fs.makeDirectory(path.dirname(catalog));
      yield* fs.writeFileString(catalog, JSON.stringify({ plugins }));
      const failure = yield* Effect.flip(listMarketplacePlugins(root, "claude"));
      expect(failure.message).toBe(`${catalog}: ${expected}`);
    }),
  );

  it.effect("reads the current catalog on each run and locates a malformed entry", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const root = yield* fs.makeTempDirectoryScoped();
      const catalog = path.join(root, ".claude-plugin", "marketplace.json");
      yield* fs.makeDirectory(path.dirname(catalog));
      const valid = { name: "demo", source: "./plugins/demo" };
      yield* fs.writeFileString(catalog, JSON.stringify({ plugins: [valid] }));

      const list = listMarketplacePlugins(root, "claude");
      expect(yield* list).toStrictEqual([
        { pluginName: "demo", pluginPath: path.join(root, "plugins", "demo") },
      ]);

      yield* fs.writeFileString(catalog, JSON.stringify({ plugins: [valid, { name: "other" }] }));
      const failure = yield* Effect.flip(list);
      expect(failure.message).toBe(`${catalog}: plugins[1] is missing a local source path.`);
    }),
  );
});
