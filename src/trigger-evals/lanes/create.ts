import type { Agent } from "../../skills/index.ts";
import { createClaudeLane } from "./claude.ts";
import { createCodexLane } from "./codex.ts";
import type { AgentLane } from "./lane.ts";

export type CreateLaneOptions = {
  sourceCodexHome?: string;
  claudeConfigDir?: string;
};

export function createLane(agent: Agent, options: CreateLaneOptions = {}): AgentLane {
  if (agent === "claude") {
    return createClaudeLane(
      options.claudeConfigDir === undefined ? {} : { configDir: options.claudeConfigDir },
    );
  }

  return createCodexLane(
    options.sourceCodexHome === undefined ? {} : { sourceCodexHome: options.sourceCodexHome },
  );
}
