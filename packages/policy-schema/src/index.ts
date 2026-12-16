import { z } from "zod";

export const AgeBandSchema = z.enum(["4-7", "8-12", "13-16"]);
export type AgeBand = z.infer<typeof AgeBandSchema>;

export const AccessModeSchema = z.enum(["strict", "guided", "flexible"]);
export type AccessMode = z.infer<typeof AccessModeSchema>;

export const CapabilityStateSchema = z.enum([
  "active",
  "partially_active",
  "needs_permission",
  "unsupported",
  "paused",
  "error",
  "stale_policy",
]);
export type CapabilityState = z.infer<typeof CapabilityStateSchema>;

export const PlatformSchema = z.enum([
  "youtube_web",
  "child_web_player",
  "android",
  "ios",
  "chrome_extension",
  "firefox_extension",
  "router_dns",
]);
export type Platform = z.infer<typeof PlatformSchema>;

export const DecisionActionSchema = z.enum([
  "allow",
  "block",
  "warn",
  "hold_for_parent",
  "unknown",
]);
export type DecisionAction = z.infer<typeof DecisionActionSchema>;

export const RuleActionSchema = z.enum([
  "hard_block",
  "hold_for_parent",
  "warn",
  "allow",
]);
export type RuleAction = z.infer<typeof RuleActionSchema>;

export const AiOriginLabelSchema = z.enum([
  "disclosed_ai",
  "reputation_synthetic_spam",
  "verified_human",
  "unknown",
]);
export type AiOriginLabel = z.infer<typeof AiOriginLabelSchema>;

export const SafetyCategorySchema = z.enum([
  "csam",
  "self_harm",
  "explicit_adult",
  "malware_phishing",
  "violence_graphic",
  "gambling",
  "substance_use",
  "hate_harassment",
  "unverified_social",
]);
export type SafetyCategory = z.infer<typeof SafetyCategorySchema>;

export const MANDATORY_EMERGENCY_CATEGORIES: readonly SafetyCategory[] = [
  "csam",
  "self_harm",
  "explicit_adult",
  "malware_phishing",
] as const;

export const PolicyRuleSchema = z.object({
  id: z.string().min(1),
  dimension: z.enum(["domain", "channel", "topic", "app", "surface", "category"]),
  value: z.string().min(1),
  action: RuleActionSchema,
  author_guardian_id: z.string().min(1).optional(),
  author_role: z.enum(["owner", "co_parent"]).default("owner"),
  owner_override: z.boolean().default(false),
  enabled: z.boolean().default(true),
  note: z.string().max(240).optional(),
});
export type PolicyRule = z.infer<typeof PolicyRuleSchema>;

export const ScheduleWindowSchema = z.object({
  timezone: z.string().default("America/Toronto"),
  bedtime_start_hour: z.number().int().min(0).max(23).default(20),
  bedtime_end_hour: z.number().int().min(0).max(23).default(7),
  daily_limit_minutes: z.number().int().min(5).max(720).default(60),
  break_interval_minutes: z.number().int().min(5).max(120).default(20),
});
export type ScheduleWindow = z.infer<typeof ScheduleWindowSchema>;

export const CalmExperienceConfigSchema = z.object({
  disable_autoplay: z.boolean().default(true),
  hide_shorts: z.boolean().default(true),
  disable_infinite_scroll: z.boolean().default(true),
  suppress_non_essential_notifications: z.boolean().default(true),
});
export type CalmExperienceConfig = z.infer<typeof CalmExperienceConfigSchema>;

export const AiOriginPolicySchema = z.object({
  disclosed_ai_action: z.enum(["block", "hold_for_parent", "warn", "allow"]),
  allow_approved_educational_exceptions: z.boolean().default(true),
  block_synthetic_spam_reputation: z.boolean().default(true),
  show_origin_labels: z.boolean().default(true),
});
export type AiOriginPolicy = z.infer<typeof AiOriginPolicySchema>;

export const ApprovalGrantSchema = z.object({
  id: z.string().min(1),
  dimension: z.enum(["domain", "channel", "video", "app"]),
  value: z.string().min(1),
  scope: z.enum(["one_time", "time_limited", "permanent"]),
  expires_at: z.string().datetime().nullable(),
  educational_exception: z.boolean().default(false),
});
export type ApprovalGrant = z.infer<typeof ApprovalGrantSchema>;

export const ReputationEntrySchema = z.object({
  dimension: z.enum(["domain", "channel"]),
  value: z.string().min(1),
  origin_label: AiOriginLabelSchema,
  educational: z.boolean().default(false),
  safety_categories: z.array(SafetyCategorySchema).default([]),
});
export type ReputationEntry = z.infer<typeof ReputationEntrySchema>;

export const PolicyConfigSchema = z.object({
  age_band: AgeBandSchema,
  access_mode: AccessModeSchema,
  blocked_categories: z.array(SafetyCategorySchema).default([
    "csam",
    "self_harm",
    "explicit_adult",
    "malware_phishing",
    "violence_graphic",
    "gambling",
  ]),
  approved_topics: z.array(z.string()).default(["science", "nature", "math", "music", "stories"]),
  rules: z.array(PolicyRuleSchema).default([]),
  schedule: ScheduleWindowSchema.default({}),
  calm_mode: CalmExperienceConfigSchema.default({}),
  ai_origin_policy: AiOriginPolicySchema.optional(),
  approval_grants: z.array(ApprovalGrantSchema).default([]),
  reputation_entries: z.array(ReputationEntrySchema).default([]),
});
export type PolicyConfig = z.infer<typeof PolicyConfigSchema>;

export const CompiledPolicyPayloadSchema = z.object({
  schema_version: z.literal("2.0.0"),
  policy_id: z.string().min(1),
  family_id: z.string().min(1),
  profile_id: z.string().min(1),
  version: z.number().int().min(1),
  issued_at: z.string().datetime(),
  expires_at: z.string().datetime(),
  server_time_utc: z.string().datetime(),
  age_band: AgeBandSchema,
  access_mode: AccessModeSchema,
  blocked_categories: z.array(SafetyCategorySchema),
  approved_topics: z.array(z.string()),
  rules: z.array(PolicyRuleSchema),
  schedule: ScheduleWindowSchema,
  calm_mode: CalmExperienceConfigSchema,
  ai_origin_policy: AiOriginPolicySchema,
  approval_grants: z.array(ApprovalGrantSchema),
  reputation_entries: z.array(ReputationEntrySchema),
});
export type CompiledPolicyPayload = z.infer<typeof CompiledPolicyPayloadSchema>;

export const SignedPolicyBundleSchema = z.object({
  payload: CompiledPolicyPayloadSchema,
  compiled_hash: z.string().length(64),
  signature_alg: z.literal("Ed25519"),
  key_id: z.string().min(1),
  signature_b64: z.string().min(1),
});
export type SignedPolicyBundle = z.infer<typeof SignedPolicyBundleSchema>;

export const EvaluationInputSchema = z.object({
  platform: PlatformSchema,
  surface: z.enum(["watch", "shorts", "search", "home", "web_page", "app_launch"]).default("web_page"),
  domain: z.string().optional(),
  channel_id: z.string().optional(),
  video_id: z.string().optional(),
  app_id: z.string().optional(),
  topics: z.array(z.string()).default([]),
  safety_categories: z.array(SafetyCategorySchema).default([]),
  disclosed_ai_origin: z.boolean().default(false),
  c2pa_ai_origin: z.boolean().default(false),
  is_educational: z.boolean().default(false),
  now_utc: z.string().datetime(),
  local_hour: z.number().int().min(0).max(23).optional(),
  minutes_used_today: z.number().int().min(0).default(0),
  offline: z.boolean().default(false),
  clock_anchor: z
    .object({
      last_server_time_utc: z.string().datetime(),
      monotonic_elapsed_ms: z.number().min(0),
    })
    .optional(),
});
export type EvaluationInput = z.infer<typeof EvaluationInputSchema>;

export const EvaluationResultSchema = z.object({
  decision: DecisionActionSchema,
  reason_codes: z.array(z.string()),
  explanation_key: z.string(),
  policy_version: z.number().int(),
  origin_label: AiOriginLabelSchema,
  capability_warning: CapabilityStateSchema.optional(),
  expires_at: z.string().datetime().optional(),
});
export type EvaluationResult = z.infer<typeof EvaluationResultSchema>;

export function defaultAiOriginPolicyForAgeBand(ageBand: AgeBand): AiOriginPolicy {
  switch (ageBand) {
    case "4-7":
      return {
        disclosed_ai_action: "hold_for_parent",
        allow_approved_educational_exceptions: true,
        block_synthetic_spam_reputation: true,
        show_origin_labels: true,
      };
    case "8-12":
      return {
        disclosed_ai_action: "hold_for_parent",
        allow_approved_educational_exceptions: true,
        block_synthetic_spam_reputation: true,
        show_origin_labels: true,
      };
    case "13-16":
      return {
        disclosed_ai_action: "warn",
        allow_approved_educational_exceptions: true,
        block_synthetic_spam_reputation: false,
        show_origin_labels: true,
      };
  }
}

export function defaultAccessModeForAgeBand(ageBand: AgeBand): AccessMode {
  switch (ageBand) {
    case "4-7":
      return "strict";
    case "8-12":
      return "guided";
    case "13-16":
      return "flexible";
  }
}
