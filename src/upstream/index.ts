// Upstream adaptation state and third-party notice generation, shared by the plugin linter and
// `pnpm notices:generate`: docs/upstream.yaml parsing and validation, skill-target verification,
// symlink-safe notice reading, deterministic THIRD_PARTY_NOTICES.md rendering, and notice
// reconciliation. CLI argument parsing and diagnostic formatting stay with each consumer.
export {
  findMissingSkillIssues,
  readPluginNotice,
  readUpstreamState,
  renderThirdPartyNotices,
  syncThirdPartyNotices,
  THIRD_PARTY_NOTICES_FILENAME,
  UPSTREAM_STATE_RELATIVE_PATH,
  type ReadPluginNoticeResult,
  type ReadUpstreamStateResult,
  type SyncNoticesResult,
} from "./notices.js";
export {
  parseUpstreamState,
  type AdaptationRow,
  type AdaptationStatus,
  type ParseUpstreamStateResult,
  type UpstreamRepo,
  type UpstreamState,
  type UpstreamStateIssue,
  type UpstreamTarget,
} from "./state.js";
