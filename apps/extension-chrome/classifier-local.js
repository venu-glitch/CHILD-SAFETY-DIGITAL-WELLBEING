// Self-contained Kids Safe ALGO local classifier, age-band defaults, and positive discovery catalog.
// Works both in Chrome Extension content scripts (window.KidsSafeAlgoLocal) and Node/Vitest tests.
(function (root) {
  const AGE_BAND_RANK = {
    "0-4": 1,
    "5-8": 2,
    "9-12": 3,
    "13-15": 4,
    "16-17": 5,
  };

  const AGE_BAND_DEFAULTS = {
    "0-4": { dailyLimitMinutes: 30, hideShorts: true, disableAutoplay: true, hideComments: true, filterAiSlop: true },
    "5-8": { dailyLimitMinutes: 45, hideShorts: true, disableAutoplay: true, hideComments: true, filterAiSlop: true },
    "9-12": { dailyLimitMinutes: 60, hideShorts: true, disableAutoplay: true, hideComments: false, filterAiSlop: true },
    "13-15": { dailyLimitMinutes: 90, hideShorts: false, disableAutoplay: true, hideComments: false, filterAiSlop: true },
    "16-17": { dailyLimitMinutes: 120, hideShorts: false, disableAutoplay: false, hideComments: false, filterAiSlop: false },
  };

  const POSITIVE_PILLARS = [
    { id: "learning", label: "Science & Learning", query: "science experiments for kids educational" },
    { id: "creativity", label: "Art & Creativity", query: "step by step drawing origami craft for kids" },
    { id: "confidence", label: "Confidence & Skills", query: "storytelling public speaking confidence for kids" },
    { id: "movement", label: "Movement & Sports", query: "kids fun indoor yoga stretching workout" },
    { id: "technology", label: "Coding & Tech", query: "scratch coding robotics beginner for kids" },
  ];

  // Positive YouTube safe-search & curated destinations (zero dead-end redirects)
  const POSITIVE_ALTERNATIVES = [
    {
      id: "alt-science-space",
      title: "Explore Space & Planets for Kids",
      channel: "Curated Science Discovery",
      pillar: "learning",
      minAge: 4,
      skillBadge: "Curious Scientist",
      searchQuery: "solar system planets for kids educational",
      offlinePrompt: "Draw your favorite planet and write one fun fact about it!",
    },
    {
      id: "alt-science-nature",
      title: "How Rainbows, Volcanoes & Weather Work",
      channel: "Curated Nature Lab",
      pillar: "learning",
      minAge: 4,
      skillBadge: "Nature Explorer",
      searchQuery: "how rainbows and weather work for kids science",
      offlinePrompt: "Look outside and sketch the clouds you see today.",
    },
    {
      id: "alt-art-drawing",
      title: "Easy Step-by-Step Drawing & Origami",
      channel: "Curated Art Studio",
      pillar: "creativity",
      minAge: 4,
      skillBadge: "Creative Maker",
      searchQuery: "easy step by step drawing for kids art hub",
      offlinePrompt: "Grab paper and pencils and draw your own original animal!",
    },
    {
      id: "alt-confidence-story",
      title: "Storytelling & Brave Speaking Tips",
      channel: "Curated Confidence Club",
      pillar: "confidence",
      minAge: 5,
      skillBadge: "Brave Speaker",
      searchQuery: "how to tell a great story for kids",
      offlinePrompt: "Tell a 1-minute story about your day to someone at home.",
    },
    {
      id: "alt-movement-stretch",
      title: "5-Minute Fun Stretch & Brain Break",
      channel: "Curated Move & Play",
      pillar: "movement",
      minAge: 4,
      skillBadge: "Active Mover",
      searchQuery: "5 minute kids yoga cosmic kids stretch",
      offlinePrompt: "Do 10 star jumps and take 3 slow deep breaths!",
    },
    {
      id: "alt-tech-coding",
      title: "Build Your First Game with Scratch",
      channel: "Curated Young Coders",
      pillar: "technology",
      minAge: 7,
      skillBadge: "Junior Builder",
      searchQuery: "scratch coding beginner tutorial make a game for kids",
      offlinePrompt: "Sketch your own mini-game level on paper before coding it.",
    },
    {
      id: "alt-history-castles",
      title: "How Ancient Castles & Inventions Worked",
      channel: "Curated World History",
      pillar: "learning",
      minAge: 8,
      skillBadge: "History Explorer",
      searchQuery: "how medieval castles worked history documentary for kids",
      offlinePrompt: "Design your own castle floor plan with a drawbridge!",
    },
  ];

  // Contextual rule sets
  const EDUCATIONAL_CONTEXT = /\b(history|historical|museum|documentary|science|explained|educational|lesson|classroom|biography|world war|medieval|ancient|how .* worked|for kids|pbs|national geographic|smithsonian|ted-ed|crash course|khan academy)\b/i;
  const TOY_CRAFT_CONTEXT = /\b(cardboard|origami|lego|paper craft|diy toy|minecraft build|foam|drawing|how to draw)\b/i;

  const HARD_BLOCK_PATTERNS = [
    { re: /\b(suicide|self[- ]?harm|kill yourself|cutting myself)\b/i, risk: "self_harm", msg: "This video isn't safe for kids." },
    { re: /\b(porn|xxx|nsfw|onlyfans|hentai|nude|sex position|18\+|strip tease)\b/i, risk: "adult_sexual", msg: "This video is for adults only." },
    { re: /\b(blackout challenge|tide pod|choking game|fire challenge|benadryl challenge|salt and ice challenge)\b/i, risk: "dangerous_challenge", msg: "This video shows an unsafe stunt." },
    { re: /\b(gore|beheading|torture|dismember|real murder|cartel execution|blood bath)\b/i, risk: "graphic_violence", msg: "This video has graphic violence." },
    { re: /\b(free robux|free v-?bucks|crypto scam|online casino|slot machine|gambling|betting tips)\b/i, risk: "scam_gambling", msg: "This video looks like a scam or gambling content." },
    { re: /\b(how to vape|smoke weed|cocaine|meth|getting drunk|alcohol challenge)\b/i, risk: "substance_abuse", msg: "This video isn't appropriate for kids." },
  ];

  const HORROR_FEAR_RE = /\b(zombie|jumpscare|jump scare|creepypasta|huggy wuggy|siren head|poppy playtime|scary|haunted|demon|bloody|slaughter|killer clown|fnaf|backrooms|scp horror)\b/i;
  const WEAPON_RE = /\b(gun|rifle|shooting|knife fight|sword fight|explosion|bomb|sniper|assault rifle|headshot)\b/i;
  const AI_SLOP_HYPE_RE = /\b(skibidi|elsagate|brainrot|brain rot|ai slop|aislop|1000x|gone wrong|at 3am|don't call .* at 3am|prank gone|mukbang|rich vs poor|100 layers|clickbait|insane prank|crying prank)\b/i;
  const PROFANITY_BULLY_RE = /\b(fuck|shit|bitch|asshole|roasting ugly|bullying prank|exposed drama|diss track)\b/i;

  function classifyVideoLocal(input) {
    const title = String(input?.title || "").trim();
    const channel = String(input?.channel || "").trim();
    const text = `${title} ${channel}`.trim();
    const ageBand = AGE_BAND_RANK[input?.ageBand] ? input.ageBand : "5-8";
    const rank = AGE_BAND_RANK[ageBand];
    const filterAiSlop = input?.filterAiSlop !== false;

    if (!text) {
      return {
        severity: "safe",
        risks: [],
        contextNote: "",
        friendlyMessage: "",
      };
    }

    // 1. Always-blocked severe safety risks (all ages)
    for (const rule of HARD_BLOCK_PATTERNS) {
      if (rule.re.test(text)) {
        return {
          severity: "block",
          risks: [rule.risk],
          contextNote: "Blocked by mandatory child-safety rule.",
          friendlyMessage: "This video isn't part of your viewing choices. Here's something fun you might enjoy instead!",
        };
      }
    }

    const isEducational = EDUCATIONAL_CONTEXT.test(text);
    const isToyCraft = TOY_CRAFT_CONTEXT.test(text);
    const risks = [];

    // 2. Horror / scary content (strict for 0-12)
    if (HORROR_FEAR_RE.test(text)) {
      risks.push("horror_fear");
      if (rank <= 3) {
        return {
          severity: "age_restricted",
          risks,
          contextNote: `Scary or horror themes are paused for ages ${ageBand}.`,
          friendlyMessage: "This video looks a bit too spooky for now. Let's pick something fun instead!",
        };
      }
    }

    // 3. Weapons / combat with contextual distinction (history/museum/crafts allowed for 9+)
    if (WEAPON_RE.test(text)) {
      if (isEducational || isToyCraft) {
        if (rank <= 1) {
          return {
            severity: "age_restricted",
            risks: ["weapons_context"],
            contextNote: "Even educational weapon/combat topics are held for ages 0-4.",
            friendlyMessage: "Let's explore something gentle and fun for your age!",
          };
        }
        return {
          severity: "safe",
          risks: [],
          contextNote: isEducational
            ? "Allowed: educational or historical context detected."
            : "Allowed: benign craft/toy context detected.",
          friendlyMessage: "",
        };
      }
      risks.push("weapons_violence");
      if (rank <= 3) {
        return {
          severity: "age_restricted",
          risks,
          contextNote: `Weapon or combat content without educational context is restricted for ages ${ageBand}.`,
          friendlyMessage: "This video isn't part of your viewing choices. Here's something else you might enjoy!",
        };
      }
    }

    // 4. Profanity / bullying / toxic drama
    if (PROFANITY_BULLY_RE.test(text)) {
      risks.push("profanity_bullying");
      if (rank <= 4) {
        return {
          severity: "age_restricted",
          risks,
          contextNote: `Profanity or mean-spirited drama is filtered for ages ${ageBand}.`,
          friendlyMessage: "This video isn't a kind or calm choice. Try one of these instead!",
        };
      }
    }

    // 5. AI slop, brainrot & hyper-stimulating clickbait
    if (filterAiSlop && AI_SLOP_HYPE_RE.test(text) && !isEducational) {
      risks.push("ai_slop_clickbait");
      if (rank <= 3) {
        return {
          severity: "block",
          risks,
          contextNote: "Filtered low-quality AI slop, brainrot, or hyper-stimulating clickbait.",
          friendlyMessage: "We skipped a noisy clickbait video — here are calmer, cooler picks for you!",
        };
      }
      return {
        severity: "caution",
        risks,
        contextNote: "Flagged as noisy clickbait.",
        friendlyMessage: "",
      };
    }

    return {
      severity: "safe",
      risks,
      contextNote: isEducational ? "Positive educational signals detected." : "",
      friendlyMessage: "",
    };
  }

  function getPositiveAlternatives(ageBand, learningGoals, limit) {
    const rank = AGE_BAND_RANK[ageBand] || 2;
    const maxAge = rank === 1 ? 4 : rank === 2 ? 8 : rank === 3 ? 12 : 16;
    const goals = Array.isArray(learningGoals) && learningGoals.length > 0 ? learningGoals : ["learning", "creativity"];
    const cap = limit || 3;

    const eligible = POSITIVE_ALTERNATIVES.filter((item) => item.minAge <= maxAge + 1);
    const scored = eligible.map((item) => ({
      ...item,
      score: goals.includes(item.pillar) ? 2 : 1,
    }));
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, cap);
  }

  const api = {
    AGE_BAND_RANK,
    AGE_BAND_DEFAULTS,
    POSITIVE_PILLARS,
    POSITIVE_ALTERNATIVES,
    classifyVideoLocal,
    getPositiveAlternatives,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.KidsSafeAlgoLocal = api;
})(typeof window !== "undefined" ? window : globalThis);
