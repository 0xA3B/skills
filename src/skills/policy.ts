import { Data, Effect, Schema } from "effect";
import { parse as parseYaml, YAMLParseError } from "yaml";

import { readText } from "../read-text.ts";
import { parseSkillDocument } from "./document.ts";
import type { Skill } from "./layout.ts";

// Agent runtimes that have a trigger eval lane. Every eval agent is also a plugin target; targets
// without an eval lane (such as Antigravity) stay outside this list.
export const EVAL_AGENTS = ["claude", "codex"] as const;
export type Agent = (typeof EVAL_AGENTS)[number];

const allowsCodex = Schema.is(
  Schema.Struct({
    policy: Schema.Struct({ allow_implicit_invocation: Schema.Literal(true) }),
  }),
);
const disablesClaude = Schema.is(
  Schema.Struct({ "disable-model-invocation": Schema.Literal(true) }),
);

class SkillMetadataError extends Data.TaggedError("SkillMetadataError")<{
  message: string;
  cause: unknown;
}> {}

// Codex requires explicit opt-in in agents/openai.yaml. Claude defaults to implicit invocation.
// The plugin linter checks parity on dual-target skills.
export const readAllowImplicitInvocation = Effect.fn("readAllowImplicitInvocation")(function* (
  skill: Skill,
  agent: Agent,
) {
  if (agent === "claude") return yield* readSkillFileAllowImplicitInvocation(skill.skillFilePath);
  const content = yield* readText(skill.metadataPath).pipe(
    Effect.mapError(
      (cause) =>
        new SkillMetadataError({
          message: `${skill.metadataPath} is missing or unreadable; Codex trigger evals require agents/openai.yaml. Use --agent claude for Claude-only plugins.`,
          cause,
        }),
    ),
  );
  const metadata = yield* Effect.try({
    try: (): unknown => parseYaml(content),
    catch: yamlError,
  });
  if (metadata === null) {
    return yield* new SkillMetadataError({
      message: `${skill.metadataPath} contains no Codex metadata.`,
      cause: metadata,
    });
  }
  return allowsCodex(metadata);
});

// Frontmatter is also used when staging skills that ship without Codex metadata.
// Invalid YAML must fail the run instead of defaulting to implicit invocation.
export const readSkillFileAllowImplicitInvocation = Effect.fn(
  "readSkillFileAllowImplicitInvocation",
)(function* (skillFilePath: string) {
  const document = parseSkillDocument(yield* readText(skillFilePath));
  if (document.status === "invalid-yaml") return yield* Effect.fail(yamlError(document.error));
  return document.status === "missing-frontmatter" || !disablesClaude(document.frontmatter);
});

function yamlError(cause: unknown) {
  return cause instanceof YAMLParseError
    ? cause
    : new SkillMetadataError({ message: String(cause), cause });
}
