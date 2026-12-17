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

  // Verified live YouTube educational videos with real thumbnails (verified via YouTube oEmbed)
  const POSITIVE_ALTERNATIVES = [
    {
      id: "alt-solar-song",
      videoId: "BZ-qLUIj_A0",
      title: "The Solar System Song",
      channel: "KidsTV123",
      pillar: "learning",
      minAge: 0,
      skillBadge: "Space Explorer",
      searchQuery: "solar system song kids educational",
      offlinePrompt: "Point to the sky tonight and name 3 planets!",
    },
    {
      id: "alt-cosmic-yoga",
      videoId: "LhYtcadR9nw",
      title: "Squish the Fish — Kids Yoga Adventure",
      channel: "Cosmic Kids Yoga",
      pillar: "movement",
      minAge: 0,
      skillBadge: "Active Mover",
      searchQuery: "cosmic kids yoga adventure",
      offlinePrompt: "Stretch like a fish and take 3 slow deep breaths!",
    },
    {
      id: "alt-dr-binocs-volcano",
      videoId: "lAmqsMQG3RM",
      title: "Volcano — The Dr. Binocs Show",
      channel: "Peekaboo Kidz",
      pillar: "learning",
      minAge: 4,
      skillBadge: "Curious Scientist",
      searchQuery: "dr binocs volcano science for kids",
      offlinePrompt: "Draw a volcano and label the magma chamber and lava!",
    },
    {
      id: "alt-freeschool-space",
      videoId: "Qd6nLM2QlWw",
      title: "Exploring Our Solar System: Planets & Space",
      channel: "Free School",
      pillar: "learning",
      minAge: 4,
      skillBadge: "Nature Explorer",
      searchQuery: "exploring our solar system free school",
      offlinePrompt: "Draw your favorite planet and write one fun fact about it!",
    },
    {
      id: "alt-kids-yoga",
      videoId: "X655B4ISakg",
      title: "Yoga for Kids — Fun Stretch Break",
      channel: "TELUS STORYHIVE",
      pillar: "movement",
      minAge: 4,
      skillBadge: "Mindful Mover",
      searchQuery: "yoga for kids stretch break",
      offlinePrompt: "Do 10 star jumps and balance on one foot for 10 seconds!",
    },
    {
      id: "alt-scratch-coding",
      videoId: "jXUZaf5D12A",
      title: "What is Scratch? Creative Coding for Kids",
      channel: "Scratch Team",
      pillar: "technology",
      minAge: 5,
      skillBadge: "Junior Builder",
      searchQuery: "scratch coding beginner tutorial for kids",
      offlinePrompt: "Sketch your own mini-game character on paper!",
    },
    {
      id: "alt-natgeo-solar",
      videoId: "libKVRa01L8",
      title: "Solar System 101",
      channel: "National Geographic",
      pillar: "learning",
      minAge: 7,
      skillBadge: "Science Scholar",
      searchQuery: "national geographic solar system 101",
      offlinePrompt: "List the 8 planets in order from the Sun!",
    },
    {
      id: "alt-teded-curiosity",
      videoId: "7SWvDHvWXok",
      title: "Questions No One Knows the Answers To",
      channel: "TED-Ed",
      pillar: "confidence",
      minAge: 8,
      skillBadge: "Big Thinker",
      searchQuery: "ted ed curiosity questions for kids",
      offlinePrompt: "Write down 3 big questions you are curious about today!",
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
