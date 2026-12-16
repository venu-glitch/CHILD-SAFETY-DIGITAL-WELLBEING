import {
  EvaluationInputSchema,
  MANDATORY_EMERGENCY_CATEGORIES,
  type AiOriginLabel,
  type ApprovalGrant,
  type CompiledPolicyPayload,
  type EvaluationInput,
  type EvaluationResult,
  type PolicyRule,
  type RuleAction,
} from "@csdw/policy-schema";

const CLOCK_ROLLBACK_TOLERANCE_MS = 5 * 60 * 1000;

const RULE_SEVERITY: Record<RuleAction, number> = {
  hard_block: 4,
  hold_for_parent: 3,
  warn: 2,
  allow: 1,
};

function normalize(value?: string): string | undefined {
  return value?.trim().toLowerCase();
}

function ruleMatches(rule: PolicyRule, input: EvaluationInput): boolean {
  if (!rule.enabled) return false;
  const val = normalize(rule.value);
  if (!val) return false;

  switch (rule.dimension) {
    case "domain": {
      const d = normalize(input.domain);
      return Boolean(d && (d === val || d.endsWith(`.${val}`)));
    }
    case "channel":
      return normalize(input.channel_id) === val;
    case "app":
      return normalize(input.app_id) === val;
    case "surface":
      return normalize(input.surface) === val;
    case "topic":
      return input.topics.some((t) => normalize(t) === val);
    case "category":
      return input.safety_categories.some((c) => normalize(c) === val);
  }
}

/**
 * Co-parent conflict resolution:
 * Strictest active rule wins (hard_block > hold_for_parent > warn > allow),
 * unless an explicit Family Owner override (author_role === "owner" && owner_override === true)
 * resolves a co-parent block on the same target.
 */
function resolveMatchingRules(rules: PolicyRule[], input: EvaluationInput): PolicyRule | undefined {
  const matching = rules.filter((r) => ruleMatches(r, input));
  if (matching.length === 0) return undefined;

  const ownerHardBlock = matching.find(
    (r) => r.author_role === "owner" && r.action === "hard_block"
  );
  if (ownerHardBlock) return ownerHardBlock;

  const ownerOverride = matching.find((r) => r.author_role === "owner" && r.owner_override);
  if (ownerOverride) return ownerOverride;

  return matching.sort((a, b) => RULE_SEVERITY[b.action] - RULE_SEVERITY[a.action])[0];
}

function findActiveGrant(
  grants: ApprovalGrant[],
  input: EvaluationInput,
  nowMs: number
): ApprovalGrant | undefined {
  return grants.find((g) => {
    if (g.expires_at && Date.parse(g.expires_at) <= nowMs) return false;
    const val = normalize(g.value);
    switch (g.dimension) {
      case "video":
        return normalize(input.video_id) === val;
      case "channel":
        return normalize(input.channel_id) === val;
      case "domain": {
        const d = normalize(input.domain);
        return Boolean(d && (d === val || d.endsWith(`.${val}`)));
      }
      case "app":
        return normalize(input.app_id) === val;
    }
  });
}

function isBedtimeActive(localHour: number, startHour: number, endHour: number): boolean {
  if (startHour === endHour) return false;
  if (startHour > endHour) {
    return localHour >= startHour || localHour < endHour;
  }
  return localHour >= startHour && localHour < endHour;
}

function resolveOriginLabel(
  policy: CompiledPolicyPayload,
  input: EvaluationInput
): { originLabel: AiOriginLabel; repEducational: boolean; repSafety: string[] } {
  const channel = normalize(input.channel_id);
  const domain = normalize(input.domain);
  const rep = policy.reputation_entries.find((e) => {
    const v = normalize(e.value);
    if (e.dimension === "channel" && channel) return channel === v;
    if (e.dimension === "domain" && domain) return domain === v || domain.endsWith(`.${v}`);
    return false;
  });

  if (rep?.origin_label === "reputation_synthetic_spam") {
    return {
      originLabel: "reputation_synthetic_spam",
      repEducational: rep.educational,
      repSafety: rep.safety_categories,
    };
  }
  if (input.disclosed_ai_origin || input.c2pa_ai_origin || rep?.origin_label === "disclosed_ai") {
    return {
      originLabel: "disclosed_ai",
      repEducational: rep?.educational ?? false,
      repSafety: rep?.safety_categories ?? [],
    };
  }
  if (rep?.origin_label === "verified_human") {
    return {
      originLabel: "verified_human",
      repEducational: rep.educational,
      repSafety: rep.safety_categories,
    };
  }
  return { originLabel: "unknown", repEducational: false, repSafety: [] };
}

export function evaluatePolicy(
  policy: CompiledPolicyPayload,
  rawInput: EvaluationInput
): EvaluationResult {
  const input = EvaluationInputSchema.parse(rawInput);
  const nowMs = Date.parse(input.now_utc);
  const { originLabel, repEducational, repSafety } = resolveOriginLabel(policy, input);
  const allSafety = new Set<string>([...input.safety_categories, ...repSafety]);

  // 1. Legal / mandatory emergency safety categories (cannot be overridden by allowlist)
  for (const cat of MANDATORY_EMERGENCY_CATEGORIES) {
    if (allSafety.has(cat)) {
      return {
        decision: "block",
        reason_codes: ["MANDATORY_SAFETY_CATEGORY", `CATEGORY_${cat.toUpperCase()}`],
        explanation_key: "blocked.mandatory_safety",
        policy_version: policy.version,
        origin_label: originLabel,
      };
    }
  }

  // 2. Offline monotonic-clock tamper & stale-policy guard
  if (input.clock_anchor) {
    const expectedMs =
      Date.parse(input.clock_anchor.last_server_time_utc) + input.clock_anchor.monotonic_elapsed_ms;
    if (nowMs + CLOCK_ROLLBACK_TOLERANCE_MS < expectedMs) {
      return {
        decision: policy.access_mode === "strict" ? "block" : "warn",
        reason_codes: ["CLOCK_TAMPER_SUSPECTED"],
        explanation_key: "blocked.clock_tamper",
        policy_version: policy.version,
        origin_label: originLabel,
        capability_warning: "stale_policy",
      };
    }
  }

  const isExpired = Date.parse(policy.expires_at) < nowMs;
  if (isExpired && policy.access_mode === "strict" && input.offline) {
    return {
      decision: "block",
      reason_codes: ["POLICY_EXPIRED_OFFLINE_STRICT"],
      explanation_key: "blocked.stale_policy",
      policy_version: policy.version,
      origin_label: originLabel,
      capability_warning: "stale_policy",
    };
  }

  // 3. Schedule & daily-allowance enforcement
  const localHour = input.local_hour ?? new Date(nowMs).getUTCHours();
  if (isBedtimeActive(localHour, policy.schedule.bedtime_start_hour, policy.schedule.bedtime_end_hour)) {
    return {
      decision: "block",
      reason_codes: ["SCHEDULE_BEDTIME_ACTIVE"],
      explanation_key: "blocked.bedtime",
      policy_version: policy.version,
      origin_label: originLabel,
    };
  }
  if (input.minutes_used_today >= policy.schedule.daily_limit_minutes) {
    return {
      decision: "block",
      reason_codes: ["DAILY_LIMIT_REACHED"],
      explanation_key: "blocked.daily_limit",
      policy_version: policy.version,
      origin_label: originLabel,
    };
  }

  // 4. Parent / co-parent blocked categories & hard blocks (strictest wins)
  for (const cat of policy.blocked_categories) {
    if (allSafety.has(cat)) {
      return {
        decision: "block",
        reason_codes: ["POLICY_BLOCKED_CATEGORY", `CATEGORY_${cat.toUpperCase()}`],
        explanation_key: "blocked.category",
        policy_version: policy.version,
        origin_label: originLabel,
      };
    }
  }

  const resolvedRule = resolveMatchingRules(policy.rules, input);
  if (resolvedRule?.action === "hard_block") {
    return {
      decision: "block",
      reason_codes: ["PARENT_HARD_BLOCK"],
      explanation_key: "blocked.parent_rule",
      policy_version: policy.version,
      origin_label: originLabel,
    };
  }

  // 5. Calm mode surface restrictions (Shorts)
  if (input.surface === "shorts" && policy.calm_mode.hide_shorts) {
    return {
      decision: "block",
      reason_codes: ["CALM_MODE_SHORTS_DISABLED"],
      explanation_key: "blocked.shorts_disabled",
      policy_version: policy.version,
      origin_label: originLabel,
    };
  }

  // 6. Active parent approval grant (permits approved exceptions including educational AI)
  const activeGrant = findActiveGrant(policy.approval_grants, input, nowMs);
  if (activeGrant) {
    return {
      decision: "allow",
      reason_codes: ["PARENT_APPROVAL_GRANT"],
      explanation_key: "allowed.parent_grant",
      policy_version: policy.version,
      origin_label: originLabel,
      expires_at: activeGrant.expires_at ?? undefined,
    };
  }

  // 7. Three-tier AI-origin policy (age-adaptive)
  const isEducational = input.is_educational || repEducational;
  if (
    originLabel === "reputation_synthetic_spam" &&
    policy.ai_origin_policy.block_synthetic_spam_reputation
  ) {
    return {
      decision: "block",
      reason_codes: ["AI_ORIGIN_SYNTHETIC_SPAM"],
      explanation_key: "blocked.synthetic_spam",
      policy_version: policy.version,
      origin_label: originLabel,
    };
  }

  if (originLabel === "disclosed_ai") {
    const exemptEducational =
      isEducational &&
      policy.ai_origin_policy.allow_approved_educational_exceptions &&
      resolvedRule?.action === "allow";

    if (!exemptEducational && policy.ai_origin_policy.disclosed_ai_action !== "allow") {
      return {
        decision: policy.ai_origin_policy.disclosed_ai_action,
        reason_codes: ["AI_ORIGIN_DISCLOSED"],
        explanation_key: "restricted.ai_origin_disclosed",
        policy_version: policy.version,
        origin_label: originLabel,
      };
    }
  }

  // 8. Access-mode rules & parent allowlist
  if (resolvedRule) {
    if (resolvedRule.action === "allow") {
      return {
        decision: "allow",
        reason_codes: ["PARENT_ALLOWLIST"],
        explanation_key: "allowed.parent_allowlist",
        policy_version: policy.version,
        origin_label: originLabel,
      };
    }
    if (resolvedRule.action === "hold_for_parent") {
      return {
        decision: input.offline ? "block" : "hold_for_parent",
        reason_codes: ["PARENT_HOLD_RULE"],
        explanation_key: "held.parent_rule",
        policy_version: policy.version,
        origin_label: originLabel,
      };
    }
    if (resolvedRule.action === "warn") {
      return {
        decision: "warn",
        reason_codes: ["PARENT_WARN_RULE"],
        explanation_key: "warned.parent_rule",
        policy_version: policy.version,
        origin_label: originLabel,
      };
    }
  }

  if (policy.access_mode === "strict") {
    if (input.offline) {
      return {
        decision: "block",
        reason_codes: ["STRICT_OFFLINE_FAIL_CLOSED", "SOURCE_NOT_APPROVED"],
        explanation_key: "blocked.strict_offline",
        policy_version: policy.version,
        origin_label: originLabel,
      };
    }
    return {
      decision: "hold_for_parent",
      reason_codes: ["SOURCE_NOT_APPROVED"],
      explanation_key: "held.strict_allowlist",
      policy_version: policy.version,
      origin_label: originLabel,
    };
  }

  if (policy.access_mode === "guided") {
    const topicApproved = input.topics.some((t) =>
      policy.approved_topics.includes(t.toLowerCase())
    );
    if (topicApproved || originLabel === "verified_human") {
      return {
        decision: "allow",
        reason_codes: ["GUIDED_APPROVED_TOPIC"],
        explanation_key: "allowed.guided_topic",
        policy_version: policy.version,
        origin_label: originLabel,
      };
    }
    return {
      decision: "hold_for_parent",
      reason_codes: ["GUIDED_UNVERIFIED_SOURCE"],
      explanation_key: "held.guided_review",
      policy_version: policy.version,
      origin_label: originLabel,
    };
  }

  // Flexible mode (13-16 default)
  return {
    decision: "allow",
    reason_codes: ["FLEXIBLE_AGE_FILTERED_ALLOW"],
    explanation_key: "allowed.flexible",
    policy_version: policy.version,
    origin_label: originLabel,
  };
}
