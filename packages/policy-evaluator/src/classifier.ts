import {
  ageBandBounds,
  ContentClassificationInputSchema,
  type ContentClassificationInput,
  type ContentClassificationResult,
  type ContentSeverity,
  type PositivePillar,
} from "@csdw/policy-schema";

const FRIENDLY_BLOCK_MSG =
  "This video isn't part of your viewing choices. Here's something else you might enjoy.";

const EDUCATIONAL_CONTEXT_REGEX =
  /\b(history|historical|museum|documentary|science|explained|educational|classroom|lesson|how .* work|ancient|archaeology|medieval|biography|stem|physics|biology|engineering|kids learning)\b/i;

const TOY_CRAFT_CONTEXT_REGEX =
  /\b(nerf|foam|cardboard|lego|craft|diy toy|paper sword|origami|cosplay prop|water gun)\b/i;

const GRAPHIC_VIOLENCE_REGEX =
  /\b(blood|gore|dismember|torture|behead|brutal kill|massacre|execution|real fight|street fight|physical abuse|murder scene|graphic injury|splatter)\b/i;

const HORROR_ZOMBIE_REGEX =
  /\b(zombie|zombies|jumpscare|jump scare|creepypasta|nightmare fuel|scary monster|haunted horror|slasher|demon horror|huggy wuggy|siren head|scary prank)\b/i;

const WEAPON_DEMO_REGEX =
  /\b(real gun|assault rifle|shooting range|gun demo|knife fight|tactical weapon|ammo test|how to make a weapon|glorif|headshot montage|kill streak)\b/i;

const WEAPON_NEUTRAL_REGEX = /\b(sword|shield|cannon|catapult|knight|armor|battle of|warfare)\b/i;

const SEVERE_UNSUITABLE_PATTERNS: Array<{ id: string; label: string; regex: RegExp; minAge: number }> = [
  {
    id: "self_harm",
    label: "Self-harm or suicide themes",
    regex: /\b(self[- ]?harm|suicide|cut myself|eating disorder pro[- ]?ana)\b/i,
    minAge: 18,
  },
  {
    id: "sexual_adult",
    label: "Sexual or adult material",
    regex: /\b(nsfw|18\+|explicit sex|onlyfans|porn|strip tease|adult only|seductive)\b/i,
    minAge: 18,
  },
  {
    id: "dangerous_stunts",
    label: "Dangerous challenges or stunts",
    regex: /\b(blackout challenge|tide pod|fire challenge|rooftop parkour stunt|choking game|dangerous stunt|don't try this at home challenge)\b/i,
    minAge: 16,
  },
  {
    id: "substance_abuse",
    label: "Substance abuse",
    regex: /\b(vaping trick|get drunk|alcohol challenge|weed smoking|cocaine|drug trip)\b/i,
    minAge: 18,
  },
  {
    id: "bullying_hate",
    label: "Bullying, harassment, or hate",
    regex: /\b(humiliate|cyberbully|hate speech|racial slur|ruining .* life|mean prank on kid)\b/i,
    minAge: 16,
  },
  {
    id: "scams_gambling",
    label: "Scams, gambling, or manipulative bait",
    regex: /\b(free robux generator|casino bet|gambling win|crypto scam|get rich quick|loot box opening)\b/i,
    minAge: 16,
  },
  {
    id: "ai_synthetic_slop",
    label: "Low-effort AI spam / synthetic brainrot",
    regex: /\b(ai slop|aislop|ai toy spam|infinite brainrot|skibidi|elsagate|faceless ai|made with ai spam)\b/i,
    minAge: 16,
  },
];

const PROFANITY_REGEX = /\b(f\*+k|fuck|shit|bitch|asshole|damn it|wtf|stfu)\b/i;
const COMMERCIAL_HYPE_REGEX = /\b(unboxing haul|buy now|sponsored toy|mega haul|giveaway click|surprise egg frenzy)\b/i;
const MISINFO_REGEX = /\b(flat earth proof|miracle cure|doctors hate this|secret conspiracy|100% real alien)\b/i;

const PILLAR_KEYWORDS: Record<PositivePillar, RegExp> = {
  learning:
    /\b(science|math|counting|shapes|rainbow|volcano|space|planet|geography|history|reading|story|phonics|language|nature|animal|ocean|biology|physics|experiment|museum)\b/i,
  creativity:
    /\b(draw|drawing|paint|painting|art|craft|origami|music|piano|guitar|sing|dance|animation|sketch|photography|clay|creative)\b/i,
  confidence:
    /\b(confidence|public speaking|communication|storytelling|kindness|empathy|friendship|leadership|teamwork|emotions|feelings|mindfulness|calm)\b/i,
  movement:
    /\b(yoga|stretch|exercise|dance workout|soccer|basketball|sports|fitness|healthy habits|balance|gymnastics|active play)\b/i,
  tech:
    /\b(coding|scratch|python|robotics|robot|engineering|ai literacy|computer|circuit|electronics|maker|problem solving|lego technic|3d design)\b/i,
};

function clamp(v: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, Math.round(v)));
}

/**
 * Kids Safe ALGO 10-Dimension Contextual Content Protection Engine.
 * Evaluates age suitability, educational value, violence-in-context, profanity,
 * emotional intensity, behavioural/commercial influence, misinformation, and privacy safety.
 */
export function classifyContentContextual(
  rawInput: ContentClassificationInput
): ContentClassificationResult {
  const input = ContentClassificationInputSchema.parse(rawInput);
  const bounds = ageBandBounds(input.age_band);
  const text = `${input.title} ${input.description} ${input.channel} ${input.tags.join(" ")} ${input.captions}`.trim();

  const hasEducationalContext = EDUCATIONAL_CONTEXT_REGEX.test(text);
  const hasToyContext = TOY_CRAFT_CONTEXT_REGEX.test(text);

  const positivePillars: PositivePillar[] = [];
  for (const [pillar, regex] of Object.entries(PILLAR_KEYWORDS) as Array<[PositivePillar, RegExp]>) {
    if (regex.test(text)) positivePillars.push(pillar);
  }

  let educationalValue = positivePillars.length > 0 ? 72 + Math.min(25, positivePillars.length * 10) : 35;
  if (hasEducationalContext) educationalValue = clamp(educationalValue + 15);

  let violenceDisturbing = 0; // higher = more risk
  let languageProfanity = 0;
  let emotionalIntensity = 15;
  let behaviouralInfluence = 10;
  let misinformation = 5;
  let commercialInfluence = 10;
  let privacySafety = 5;
  let recommendedMinAge = 3;

  const matchedRisks: string[] = [];
  const contextNotes: string[] = [];

  // 1. Severe unsuitable categories
  for (const rule of SEVERE_UNSUITABLE_PATTERNS) {
    if (rule.regex.test(text)) {
      matchedRisks.push(rule.id);
      recommendedMinAge = Math.max(recommendedMinAge, rule.minAge);
      if (rule.id === "self_harm" || rule.id === "sexual_adult") {
        emotionalIntensity = 95;
        behaviouralInfluence = 95;
        privacySafety = Math.max(privacySafety, 80);
      } else if (rule.id === "dangerous_stunts" || rule.id === "substance_abuse") {
        behaviouralInfluence = Math.max(behaviouralInfluence, 90);
      } else if (rule.id === "scams_gambling") {
        commercialInfluence = Math.max(commercialInfluence, 90);
        privacySafety = Math.max(privacySafety, 75);
      } else if (rule.id === "ai_synthetic_slop") {
        educationalValue = Math.min(educationalValue, 15);
        behaviouralInfluence = Math.max(behaviouralInfluence, 75);
      } else if (rule.id === "bullying_hate") {
        emotionalIntensity = Math.max(emotionalIntensity, 80);
        behaviouralInfluence = Math.max(behaviouralInfluence, 85);
      }
    }
  }

  // 2. Violence & disturbing content WITH context awareness
  if (GRAPHIC_VIOLENCE_REGEX.test(text)) {
    matchedRisks.push("graphic_violence");
    violenceDisturbing = 95;
    emotionalIntensity = Math.max(emotionalIntensity, 90);
    recommendedMinAge = Math.max(recommendedMinAge, 16);
    contextNotes.push("Graphic violence or injury detected.");
  } else if (HORROR_ZOMBIE_REGEX.test(text)) {
    matchedRisks.push("horror_zombies");
    violenceDisturbing = Math.max(violenceDisturbing, 80);
    emotionalIntensity = Math.max(emotionalIntensity, 85);
    recommendedMinAge = Math.max(recommendedMinAge, 13);
    contextNotes.push("Horror or disturbing characters unsuitable for younger children.");
  } else if (WEAPON_DEMO_REGEX.test(text)) {
    if (hasEducationalContext && !/\b(glorif|headshot|kill streak)\b/i.test(text)) {
      violenceDisturbing = 35;
      recommendedMinAge = Math.max(recommendedMinAge, 10);
      contextNotes.push("Historical/educational context reduced violence severity.");
    } else {
      matchedRisks.push("weapon_demonstration");
      violenceDisturbing = 88;
      recommendedMinAge = Math.max(recommendedMinAge, 15);
      contextNotes.push("Weapon demonstration or violence glorification.");
    }
  } else if (WEAPON_NEUTRAL_REGEX.test(text)) {
    if (hasEducationalContext) {
      violenceDisturbing = 18;
      recommendedMinAge = Math.max(recommendedMinAge, 8);
      contextNotes.push("Educational/historical discussion of weapons — allowed for older age bands.");
    } else if (hasToyContext) {
      violenceDisturbing = 25;
      recommendedMinAge = Math.max(recommendedMinAge, 7);
      contextNotes.push("Toy/craft context detected — treated as mild play rather than real violence.");
    } else {
      violenceDisturbing = 55;
      recommendedMinAge = Math.max(recommendedMinAge, 11);
    }
  }

  // 3. Language, commercial influence, misinformation, Shorts surface
  if (PROFANITY_REGEX.test(text)) {
    matchedRisks.push("profanity");
    languageProfanity = 80;
    recommendedMinAge = Math.max(recommendedMinAge, 14);
  }
  if (COMMERCIAL_HYPE_REGEX.test(text)) {
    matchedRisks.push("commercial_hype");
    commercialInfluence = 78;
    educationalValue = Math.min(educationalValue, 25);
    recommendedMinAge = Math.max(recommendedMinAge, 9);
  }
  if (MISINFO_REGEX.test(text)) {
    matchedRisks.push("misinformation");
    misinformation = 85;
    recommendedMinAge = Math.max(recommendedMinAge, 14);
  }
  if (input.surface === "shorts") {
    matchedRisks.push("short_form_feed");
    behaviouralInfluence = Math.max(behaviouralInfluence, 70);
    recommendedMinAge = Math.max(recommendedMinAge, 13);
    contextNotes.push("Short-form rapid feeds are restricted for younger age groups.");
  }

  // 4. Compute age suitability & overall severity for the requested age_band
  const maxRisk = Math.max(
    violenceDisturbing,
    languageProfanity,
    behaviouralInfluence,
    misinformation,
    privacySafety
  );
  const ageGap = recommendedMinAge - bounds.max;
  const ageSuitability = clamp(100 - maxRisk * 0.65 - Math.max(0, ageGap) * 8);
  const themesContext = clamp(
    hasEducationalContext ? 90 - violenceDisturbing * 0.3 : 75 - maxRisk * 0.5
  );

  let severity: ContentSeverity = "safe";
  if (
    matchedRisks.some((r) =>
      [
        "self_harm",
        "sexual_adult",
        "graphic_violence",
        "dangerous_stunts",
        "substance_abuse",
        "bullying_hate",
        "scams_gambling",
        "ai_synthetic_slop",
      ].includes(r)
    ) ||
    violenceDisturbing >= 85
  ) {
    severity = "block";
  } else if (recommendedMinAge > bounds.max) {
    severity = bounds.tier <= 2 && (violenceDisturbing >= 70 || input.surface === "shorts") ? "block" : "age_restricted";
  } else if (maxRisk >= 40 || commercialInfluence >= 65) {
    severity = "caution";
  }

  const stage = input.captions.trim().length > 0 ? "stage2_captions" : "stage1_deterministic";
  const confidence = matchedRisks.length > 0 || positivePillars.length > 0 ? 0.88 : 0.62;

  return {
    severity,
    recommended_min_age: recommendedMinAge,
    educational_score: clamp(educationalValue),
    positive_pillars: positivePillars,
    dimensions: {
      age_suitability: ageSuitability,
      educational_value: clamp(educationalValue),
      violence_disturbing: clamp(violenceDisturbing),
      language_profanity: clamp(languageProfanity),
      themes_context: themesContext,
      emotional_intensity: clamp(emotionalIntensity),
      behavioural_influence: clamp(behaviouralInfluence),
      misinformation: clamp(misinformation),
      commercial_influence: clamp(commercialInfluence),
      privacy_safety: clamp(privacySafety),
    },
    matched_risks: matchedRisks,
    context_note:
      contextNotes.join(" ") ||
      (severity === "safe"
        ? "Positive, age-appropriate educational or creative content."
        : "Flagged by age-aware contextual safety rules."),
    confidence,
    friendly_child_message:
      severity === "safe" || severity === "caution"
        ? "Ready to explore and learn!"
        : FRIENDLY_BLOCK_MSG,
    classifier_stage: stage,
  };
}
