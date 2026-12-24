import path from "node:path";

import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Effect, FileSystem } from "effect";

import { prepareCodexHome } from "../../../src/trigger-evals/lanes/codex-home.ts";
import { tempDir } from "../../temp-dir.ts";

layer(NodeServices.layer)("prepareCodexHome", (it) => {
  it.effect(
    "refuses to run without the source credential file",
    Effect.fn(function* () {
      const fs = yield* FileSystem.FileSystem;
      const error = yield* Effect.flip(
        prepareCodexHome({
          codexHome: yield* fs.makeTempDirectoryScoped(),
          sourceCodexHome: yield* fs.makeTempDirectoryScoped(),
          workspacePath: "/tmp/workspace",
          model: "gpt-6-luna",
          effort: "medium",
        }),
      );
      expect(error.message).toContain("Unable to copy required Codex auth.json");
    }),
  );

  it.effect(
    "builds an eval config when the source config is missing",
    Effect.fn(function* () {
      const fs = yield* FileSystem.FileSystem;
      const sourceCodexHome = yield* Effect.promise(tempDir);
      const codexHome = yield* Effect.promise(tempDir);
      yield* fs.writeFileString(path.join(sourceCodexHome, "auth.json"), "{}");

      yield* fs.writeFileString(path.join(sourceCodexHome, "installation_id"), "test-installation");
      yield* prepareCodexHome({
        codexHome,
        sourceCodexHome,
        workspacePath: "/tmp/workspace",
        model: "gpt-6-luna",
        effort: "medium",
        marketplaceName: "trigger-eval",
        pluginNames: ["demo-plugin", "other-plugin"],
      });

      expect(yield* fs.readFileString(path.join(codexHome, "auth.json"))).toBe("{}");
      expect(yield* fs.readFileString(path.join(codexHome, "installation_id"))).toBe(
        "test-installation",
      );
      const config = yield* fs.readFileString(path.join(codexHome, "config.toml"));
      expect(config).toContain('[marketplaces."trigger-eval"]');
      expect(config).toContain('[plugins."demo-plugin@trigger-eval"]');
      expect(config).toContain('[plugins."other-plugin@trigger-eval"]');
      expect(config).toContain('model = "gpt-6-luna"');
      expect(config).toContain('model_reasoning_effort = "medium"');
      expect(config).toMatch(/^\[features\]\n(?:.+\n)*omit_skill_descriptions = false$/m);
      expect(config).toMatch(/^\[skills\.bundled\]\nenabled = false$/m);
    }),
  );

  it.effect(
    "pins the eval model instead of inheriting it from the source config",
    Effect.fn(function* () {
      const fs = yield* FileSystem.FileSystem;
      const sourceCodexHome = yield* Effect.promise(tempDir);
      const codexHome = yield* Effect.promise(tempDir);
      yield* fs.makeDirectory(sourceCodexHome, { recursive: true });
      yield* fs.writeFileString(path.join(sourceCodexHome, "auth.json"), "{}");
      yield* fs.writeFileString(
        path.join(sourceCodexHome, "config.toml"),
        [
          'model = "gpt-5.5"',
          'model_reasoning_effort = "xhigh"',
          'web_search = "enabled"',
          'unknown_setting = "ignored"',
          "",
          "[features]",
          "plugins = false",
          "",
          "[profiles.fast]",
          'web_search = "disabled"',
          "",
        ].join("\n"),
      );

      yield* prepareCodexHome({
        codexHome,
        sourceCodexHome,
        workspacePath: "/tmp/workspace",
        model: "gpt-6-luna",
        effort: "medium",
        marketplaceName: "trigger-eval",
        pluginNames: ["demo-plugin"],
      });

      const config = yield* fs.readFileString(path.join(codexHome, "config.toml"));
      expect(config).toContain('model = "gpt-6-luna"');
      expect(config).toContain('model_reasoning_effort = "medium"');
      expect(config).not.toContain('model = "gpt-5.5"');
      expect(config).not.toContain('model_reasoning_effort = "xhigh"');
      expect(config).toContain('web_search = "enabled"');
      // An allowlisted key inside a table belongs to that table, so it is never lifted to the top.
      expect(config).not.toContain('web_search = "disabled"');
      expect(config).not.toContain("unknown_setting");
      expect(config).toContain("plugins = true");
    }),
  );

  it.effect(
    "omits marketplace config when evaluating repo-local skills",
    Effect.fn(function* () {
      const fs = yield* FileSystem.FileSystem;
      const sourceCodexHome = yield* Effect.promise(tempDir);
      const codexHome = yield* Effect.promise(tempDir);
      yield* fs.writeFileString(path.join(sourceCodexHome, "auth.json"), "{}");

      yield* prepareCodexHome({
        codexHome,
        sourceCodexHome,
        workspacePath: "/tmp/workspace",
        model: "gpt-6-luna",
        effort: "medium",
      });

      const config = yield* fs.readFileString(path.join(codexHome, "config.toml"));
      expect(config).toContain('[projects."/tmp/workspace"]');
      expect(config).not.toContain("[marketplaces.");
      expect(config).not.toContain("[plugins.");
    }),
  );
});
