import { z } from "zod";

export const AgeBandSchema = z.enum([
  "0-4",
  "5-8",
  "9-12",
  "13-15",
  "16-17",
  // Legacy CalmGuard bands kept for backward compatibility
  "4-7",
  "8-12",
  "13-16",
]);
export type AgeBand = z.infer<typeof AgeBandSchema>;

export const KIDS_SAFE_AGE_BANDS = ["0-4", "5-8", "9-12", "13-15", "16-17"] as const;
export type KidsSafeAgeBand = (typeof KIDS_SAFE_AGE_BANDS)[number];

export const ContentSeveritySchema = z.enum(["safe", "caution", "age_restricted", "block"]);
export type ContentSeverity = z.infer<typeof ContentSeveritySchema>;

export const PositivePillarSchema = z.enum([
  "learning",
  "creativity",
  "confidence",
  "movement",
  "tech",
]);
export type PositivePillar = z.infer<typeof PositivePillarSchema>;

export const ContentDimensionScoresSchema = z.object({
  age_suitability: z.number().min(0).max(100),
  educational_value: z.number().min(0).max(100),
  violence_disturbing: z.number().min(0).max(100),
  language_profanity: z.number().min(0).max(100),
  themes_context: z.number().min(0).max(100),
  emotional_intensity: z.number().min(0).max(100),
  behavioural_influence: z.number().min(0).max(100),
  misinformation: z.number().min(0).max(100),
  commercial_influence: z.number().min(0).max(100),
  privacy_safety: z.number().min(0).max(100),
});
export type ContentDimensionScores = z.infer<typeof ContentDimensionScoresSchema>;

export const ContentClassificationInputSchema = z.object({
  title: z.string().min(1),
  description: z.string().default(""),
  channel: z.string().default(""),
  tags: z.array(z.string()).default([]),
  captions: z.string().default(""),
  age_band: AgeBandSchema.default("5-8"),
  surface: z.enum(["watch", "shorts", "search", "home", "related"]).default("watch"),
});
export type ContentClassificationInput = z.infer<typeof ContentClassificationInputSchema>;

export const ContentClassificationResultSchema = z.object({
  severity: ContentSeveritySchema,
  recommended_min_age: z.number().int().min(0).max(18),
  educational_score: z.number().min(0).max(100),
  positive_pillars: z.array(PositivePillarSchema),
  dimensions: ContentDimensionScoresSchema,
  matched_risks: z.array(z.string()),
  context_note: z.string(),
  confidence: z.number().min(0).max(1),
  friendly_child_message: z.string(),
  classifier_stage: z.enum(["stage1_deterministic", "stage2_captions", "stage3_multimodal"]),
});
export type ContentClassificationResult = z.infer<typeof ContentClassificationResultSchema>;

export const DiscoveryCatalogItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  channel: z.string().min(1),
  channel_id: z.string().min(1),
  video_id: z.string().min(1),
  youtube_embed_id: z.string().optional(),
  description: z.string().default(""),
  pillar: PositivePillarSchema,
  topics: z.array(z.string()).default([]),
  min_age: z.number().int().min(0).max(17).default(4),
  max_age: z.number().int().min(1).max(18).default(17),
  difficulty: z.enum(["starter", "explorer", "builder"]).default("starter"),
  duration_minutes: z.number().int().min(1).max(60).default(5),
  language: z.string().default("English"),
  skill_badge: z.string().default("Curiosity"),
  offline_activity: z.string().default("Tell someone one cool fact you just learned!"),
  safety_categories: z.array(z.string()).default([]),
  disclosed_ai: z.boolean().default(false),
  surface: z.enum(["watch", "shorts"]).default("watch"),
  source: z.enum(["curated", "youtube_api"]).default("curated"),
});
export type DiscoveryCatalogItem = z.infer<typeof DiscoveryCatalogItemSchema>;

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
  "android_tv",
  "tv_web",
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

export function ageBandBounds(ageBand: AgeBand): { min: number; max: number; tier: 1 | 2 | 3 | 4 | 5 } {
  switch (ageBand) {
    case "0-4":
      return { min: 0, max: 4, tier: 1 };
    case "4-7":
    case "5-8":
      return { min: 5, max: 8, tier: 2 };
    case "8-12":
    case "9-12":
      return { min: 9, max: 12, tier: 3 };
    case "13-15":
    case "13-16":
      return { min: 13, max: 15, tier: 4 };
    case "16-17":
      return { min: 16, max: 17, tier: 5 };
  }
}

export function defaultAiOriginPolicyForAgeBand(ageBand: AgeBand): AiOriginPolicy {
  switch (ageBand) {
    case "0-4":
    case "4-7":
    case "5-8":
      return {
        disclosed_ai_action: "hold_for_parent",
        allow_approved_educational_exceptions: true,
        block_synthetic_spam_reputation: true,
        show_origin_labels: true,
      };
    case "8-12":
    case "9-12":
      return {
        disclosed_ai_action: "hold_for_parent",
        allow_approved_educational_exceptions: true,
        block_synthetic_spam_reputation: true,
        show_origin_labels: true,
      };
    case "13-15":
    case "13-16":
    case "16-17":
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
    case "0-4":
    case "4-7":
    case "5-8":
      return "strict";
    case "8-12":
    case "9-12":
      return "guided";
    case "13-15":
    case "13-16":
    case "16-17":
      return "flexible";
  }
}
