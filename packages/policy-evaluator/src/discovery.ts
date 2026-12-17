import {
  ageBandBounds,
  type AgeBand,
  type DiscoveryCatalogItem,
  type PositivePillar,
} from "@csdw/policy-schema";
import { classifyContentContextual } from "./classifier.js";

export interface RankedDiscoveryItem {
  item: DiscoveryCatalogItem;
  score: number;
  why_recommended: string;
  severity: "safe" | "caution";
  educational_score: number;
}

export interface DiscoveryFeedResult {
  age_band: AgeBand;
  items: RankedDiscoveryItem[];
  session_cap_minutes: number;
  healthy_break_prompt: string;
  pillars_covered: PositivePillar[];
}

const BREAK_PROMPTS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: "Time for a wiggle break! Stretch your arms up high like a giraffe.",
  2: "Screen break idea: Draw or build one thing you saw in your favorite video!",
  3: "Explorer break: Share one cool fact you learned with someone at home.",
  4: "Creator challenge: Step away for 10 minutes and sketch or outline your own idea.",
  5: "Focus reset: Take a 5-minute walk or stretch before choosing your next topic.",
};

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]+/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 3)
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return inter / (a.size + b.size - inter);
}

/**
 * Positive Content Discovery Engine (Non-Addictive MMR Ranker).
 * Optimizes for age suitability, parent-approved learning pillars, educational quality,
 * and topic/creator diversity — never watch-time maximization or infinite scroll.
 */
export function buildPositiveDiscoveryFeed(params: {
  catalog: DiscoveryCatalogItem[];
  age_band: AgeBand;
  learning_goals?: PositivePillar[];
  language?: string;
  limit?: number;
  diversity_lambda?: number;
}): DiscoveryFeedResult {
  const bounds = ageBandBounds(params.age_band);
  const goals = new Set<PositivePillar>(params.learning_goals ?? ["learning", "creativity"]);
  const limit = Math.min(8, Math.max(1, params.limit ?? 6)); // capped session size, no infinite scroll
  const lambda = params.diversity_lambda ?? 0.68;

  const candidates: Array<{
    item: DiscoveryCatalogItem;
    baseScore: number;
    why: string;
    severity: "safe" | "caution";
    educationalScore: number;
    tokens: Set<string>;
  }> = [];

  for (const item of params.catalog) {
    // Hard filter: never recommend Shorts or unsafe/age-inappropriate items
    if (item.surface === "shorts" && bounds.tier <= 3) continue;
    if (item.min_age > bounds.max || item.max_age < bounds.min) continue;

    const cls = classifyContentContextual({
      title: item.title,
      description: item.description,
      channel: item.channel,
      tags: item.topics,
      captions: "",
      age_band: params.age_band,
      surface: "home",
    });
    if (cls.severity === "block" || cls.severity === "age_restricted") continue;

    let score = cls.educational_score * 0.55 + cls.dimensions.age_suitability * 0.3;
    const reasons: string[] = [];

    if (goals.has(item.pillar)) {
      score += 22;
      reasons.push(`Matches your ${item.pillar} goal`);
    }
    if (params.language && item.language.toLowerCase() === params.language.toLowerCase()) {
      score += 8;
    }
    if (item.duration_minutes <= 12) {
      score += 6; // prefer short, calm learning sessions
      reasons.push("Short calm session");
    }

    candidates.push({
      item,
      baseScore: score,
      why: reasons[0] ?? `Great for ages ${params.age_band} (${item.skill_badge})`,
      severity: cls.severity,
      educationalScore: cls.educational_score,
      tokens: tokenize(`${item.title} ${item.channel} ${item.pillar} ${item.topics.join(" ")}`),
    });
  }

  // Maximal Marginal Relevance (MMR) selection for pillar + creator + topic variety
  const selected: typeof candidates = [];
  const remaining = [...candidates];

  while (selected.length < limit && remaining.length > 0) {
    let bestIdx = 0;
    let bestMmr = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[i]!;
      let maxSim = 0;
      for (const s of selected) {
        let sim = jaccard(cand.tokens, s.tokens);
        if (cand.item.channel_id === s.item.channel_id) sim = Math.min(1, sim + 0.45);
        if (cand.item.pillar === s.item.pillar) sim = Math.min(1, sim + 0.25);
        if (sim > maxSim) maxSim = sim;
      }
      const mmr = lambda * (cand.baseScore / 100) - (1 - lambda) * maxSim;
      if (mmr > bestMmr) {
        bestMmr = mmr;
        bestIdx = i;
      }
    }

    selected.push(remaining.splice(bestIdx, 1)[0]!);
  }

  return {
    age_band: params.age_band,
    items: selected.map((s) => ({
      item: s.item,
      score: Math.round(s.baseScore),
      why_recommended: s.why,
      severity: s.severity,
      educational_score: s.educationalScore,
    })),
    session_cap_minutes: bounds.tier <= 1 ? 15 : bounds.tier <= 2 ? 20 : 30,
    healthy_break_prompt: BREAK_PROMPTS[bounds.tier],
    pillars_covered: Array.from(new Set(selected.map((s) => s.item.pillar))),
  };
}

/**
 * Positive Alternatives Engine (Brief §6B):
 * Whenever a video is blocked or held, suggest friendly, safe, age-appropriate alternatives
 * instead of leaving the child on a dead-end block screen.
 */
export function findSafeAlternatives(params: {
  blocked_title: string;
  blocked_video_id?: string;
  catalog: DiscoveryCatalogItem[];
  age_band: AgeBand;
  learning_goals?: PositivePillar[];
  limit?: number;
}): RankedDiscoveryItem[] {
  const filteredCatalog = params.catalog.filter(
    (c) => c.video_id !== params.blocked_video_id && c.title !== params.blocked_title
  );
  const feed = buildPositiveDiscoveryFeed({
    catalog: filteredCatalog,
    age_band: params.age_band,
    learning_goals: params.learning_goals,
    limit: params.limit ?? 3,
  });
  return feed.items;
}
