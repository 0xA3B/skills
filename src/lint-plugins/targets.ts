import { EVAL_AGENTS, type Agent } from "../skills/index.js";

export type PluginTarget = "antigravity" | Agent;

export const PLUGIN_TARGETS: readonly PluginTarget[] = ["antigravity", ...EVAL_AGENTS];

const EVAL_LANE_TARGET_SET: ReadonlySet<PluginTarget> = new Set(EVAL_AGENTS);

export type PluginTargets = Record<PluginTarget, boolean>;

export function allPluginTargets(): PluginTargets {
  return {
    antigravity: true,
    claude: true,
    codex: true,
  };
}

// Eval lanes currently implemented by src/trigger-evals/, derived from src/skills/ EVAL_AGENTS.
// Trigger-fixture routing assertions and compound cases only execute on targets with an eval lane.
export function evalLaneTargets(targets: PluginTargets): PluginTargets {
  return Object.fromEntries(
    PLUGIN_TARGETS.map((target) => [target, EVAL_LANE_TARGET_SET.has(target) && targets[target]]),
  ) as PluginTargets;
}

// An unreadable portable manifest leaves Codex presence unknown, not absent.
export type PluginTargetPresence = {
  antigravity: boolean;
  claude: boolean;
  codex: boolean | undefined;
};
