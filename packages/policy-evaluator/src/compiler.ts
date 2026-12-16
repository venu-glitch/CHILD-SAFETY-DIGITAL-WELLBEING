import {
  CompiledPolicyPayloadSchema,
  PolicyConfigSchema,
  defaultAiOriginPolicyForAgeBand,
  MANDATORY_EMERGENCY_CATEGORIES,
  type CompiledPolicyPayload,
  type PolicyConfig,
  type SafetyCategory,
  type SignedPolicyBundle,
} from "@csdw/policy-schema";
import { signPolicyPayload } from "./crypto.js";

export interface CompilePolicyParams {
  policyId: string;
  familyId: string;
  profileId: string;
  version: number;
  config: PolicyConfig;
  privateKeyPem: string;
  keyId: string;
  ttlHours?: number;
  nowUtc?: Date;
}

export function compileAndSignPolicy(params: CompilePolicyParams): SignedPolicyBundle {
  const parsed = PolicyConfigSchema.parse(params.config);
  const now = params.nowUtc ?? new Date();
  const ttlHours = params.ttlHours ?? 24;
  const expiresAt = new Date(now.getTime() + ttlHours * 3600 * 1000);

  const blockedSet = new Set<SafetyCategory>([
    ...MANDATORY_EMERGENCY_CATEGORIES,
    ...parsed.blocked_categories,
  ]);

  const payload: CompiledPolicyPayload = CompiledPolicyPayloadSchema.parse({
    schema_version: "2.0.0",
    policy_id: params.policyId,
    family_id: params.familyId,
    profile_id: params.profileId,
    version: params.version,
    issued_at: now.toISOString(),
    expires_at: expiresAt.toISOString(),
    server_time_utc: now.toISOString(),
    age_band: parsed.age_band,
    access_mode: parsed.access_mode,
    blocked_categories: Array.from(blockedSet).sort(),
    approved_topics: [...parsed.approved_topics].map((t) => t.toLowerCase()).sort(),
    rules: parsed.rules,
    schedule: parsed.schedule,
    calm_mode: parsed.calm_mode,
    ai_origin_policy: parsed.ai_origin_policy ?? defaultAiOriginPolicyForAgeBand(parsed.age_band),
    approval_grants: parsed.approval_grants,
    reputation_entries: parsed.reputation_entries,
  });

  return signPolicyPayload(payload, params.privateKeyPem, params.keyId);
}
