import path from "node:path";

import { Effect } from "effect";

import {
  comparePluginNotice,
  findMissingSkillIssues,
  readPluginNotice,
  readUpstreamState,
  THIRD_PARTY_NOTICES_FILENAME,
  UPSTREAM_STATE_RELATIVE_PATH,
} from "../upstream/index.ts";
import { error, type ValidationContext } from "./diagnostics.ts";
import type { PluginRepository } from "./repository.ts";

// Validates docs/upstream.yaml and each plugin's THIRD_PARTY_NOTICES.md against it. A repository
// without docs/upstream.yaml passes unless a plugin ships an orphan THIRD_PARTY_NOTICES.md; read
// or schema failures stop before skill and notice checks, while missing-skill diagnostics still
// check notice parity in the same pass.
export const validateUpstreamState = Effect.fn("validateUpstreamState")(function* (
  context: ValidationContext,
  repository: PluginRepository,
) {
  const statePath = path.join(context.repoRoot, UPSTREAM_STATE_RELATIVE_PATH);
  const loaded = yield* readUpstreamState(context.repoRoot);

  if (loaded.status === "missing") {
    for (const plugin of repository.plugins) {
      const pluginName = path.basename(plugin.pluginPath);
      const noticePath = path.join(plugin.pluginPath, THIRD_PARTY_NOTICES_FILENAME);
      const notice = yield* readPluginNotice(context.repoRoot, pluginName);
      if (notice.status !== "missing") {
        error(
          context,
          "upstream/missing-state",
          noticePath,
          `Found ${THIRD_PARTY_NOTICES_FILENAME} without ${UPSTREAM_STATE_RELATIVE_PATH}.`,
        );
      }
    }
    return;
  }

  if (loaded.status === "invalid") {
    for (const issue of loaded.issues) {
      error(context, issue.ruleId, statePath, issue.message, issue.pointer);
    }
    return;
  }

  for (const issue of yield* findMissingSkillIssues(context.repoRoot, loaded.state)) {
    error(context, issue.ruleId, statePath, issue.message, issue.pointer);
  }

  for (const plugin of repository.plugins) {
    const pluginName = path.basename(plugin.pluginPath);
    const noticePath = path.join(plugin.pluginPath, THIRD_PARTY_NOTICES_FILENAME);
    const drift = yield* comparePluginNotice(context.repoRoot, loaded.state, pluginName);

    if (drift.status === "unsafe") {
      error(
        context,
        "upstream/unsafe-notice-path",
        noticePath,
        `${THIRD_PARTY_NOTICES_FILENAME} must be a regular file within the repository: ${drift.message}`,
      );
    } else if (drift.status === "unexpected") {
      error(
        context,
        "upstream/unexpected-notices",
        noticePath,
        `Plugin "${pluginName}" has no adapted skills in ${UPSTREAM_STATE_RELATIVE_PATH}; remove ${THIRD_PARTY_NOTICES_FILENAME} by running "pnpm notices:generate".`,
      );
    } else if (drift.status === "missing") {
      error(
        context,
        "upstream/missing-notices",
        noticePath,
        `Missing ${THIRD_PARTY_NOTICES_FILENAME} for adapted plugin "${pluginName}"; run "pnpm notices:generate".`,
      );
    } else if (drift.status === "stale") {
      error(
        context,
        "upstream/stale-notices",
        noticePath,
        `${THIRD_PARTY_NOTICES_FILENAME} does not match ${UPSTREAM_STATE_RELATIVE_PATH}; run "pnpm notices:generate".`,
      );
    }
  }
});
