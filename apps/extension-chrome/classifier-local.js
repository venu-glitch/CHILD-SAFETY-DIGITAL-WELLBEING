// Self-contained Kids Safe ALGO local classifier, age-band defaults, bedtime helper,
// multilingual rules, search-query guard, and verified positive discovery catalog.
// Works both in Chrome Extension content scripts (window.KidsSafeAlgoLocal) and Node/Vitest tests.
(function (root) {
  const AGE_BAND_RANK = {
    "0-4": 1,
    "5-8": 2,
    "9-12": 3,
    "13-15": 4,
    "16-17": 5,
  };

  // [minOverlapAge, maxAllowedMinAge]: an item matches an age band if
  // item.minAge <= maxAllowedMinAge AND (item.maxAge ?? 17) >= minOverlapAge
  const AGE_BAND_WINDOWS = {
    "0-4": [0, 4],
    "5-8": [4, 8],
    "9-12": [8, 12],
    "13-15": [11, 15],
    "16-17": [12, 17],
  };

  const AGE_BAND_DEFAULTS = {
    "0-4": {
      dailyLimitMinutes: 30,
      hideShorts: true,
      disableAutoplay: true,
      hideComments: true,
      hideEndScreens: true,
      safeSidebar: true,
      filterAiSlop: true,
    },
    "5-8": {
      dailyLimitMinutes: 45,
      hideShorts: true,
      disableAutoplay: true,
      hideComments: true,
      hideEndScreens: true,
      safeSidebar: true,
      filterAiSlop: true,
    },
    "9-12": {
      dailyLimitMinutes: 60,
      hideShorts: true,
      disableAutoplay: true,
      hideComments: false,
      hideEndScreens: true,
      safeSidebar: false,
      filterAiSlop: true,
    },
    "13-15": {
      dailyLimitMinutes: 90,
      hideShorts: false,
      disableAutoplay: true,
      hideComments: false,
      hideEndScreens: false,
      safeSidebar: false,
      filterAiSlop: true,
    },
    "16-17": {
      dailyLimitMinutes: 120,
      hideShorts: false,
      disableAutoplay: false,
      hideComments: false,
      hideEndScreens: false,
      safeSidebar: false,
      filterAiSlop: false,
    },
  };

  const LANGUAGES = [
    { id: "en", label: "English" },
    { id: "ar", label: "العربية (MENA/UAE)" },
    { id: "hi", label: "हिन्दी (India)" },
    { id: "te", label: "తెలుగు (India)" },
    { id: "ta", label: "தமிழ் (India)" },
    { id: "fr", label: "Français (Canada)" },
    { id: "es", label: "Español (US/LatAm)" },
    { id: "ja", label: "日本語 (Japan)" },
    { id: "zh", label: "中文 (China)" },
    { id: "ko", label: "한국어 (Korea)" },
  ];

  const REGION_PRESETS = [
    { id: "us_ca", label: "USA / Canada", languages: ["en", "fr", "es"] },
    { id: "mena", label: "MENA / UAE / Gulf", languages: ["ar", "en"] },
    { id: "india", label: "India", languages: ["en", "hi", "te", "ta"] },
    { id: "east_asia", label: "Japan / China / Korea", languages: ["ja", "zh", "ko", "en"] },
    { id: "global", label: "All Languages", languages: ["en", "ar", "hi", "te", "ta", "fr", "es", "ja", "zh", "ko"] },
  ];

  const POSITIVE_PILLARS = [
    { id: "learning", label: "Science & Nature", query: "science experiments for kids educational" },
    { id: "coding", label: "Coding & Robotics", query: "scratch coding robotics beginner for kids" },
    { id: "chess", label: "Chess & Logic", query: "chess for kids beginner puzzles math" },
    { id: "space", label: "Space & Engineering", query: "nasa space rockets engineering for kids" },
    { id: "creativity", label: "Art & DIY", query: "step by step drawing origami craft for kids" },
    { id: "music", label: "Music & Rhymes", query: "educational kids songs rhymes" },
    { id: "stories", label: "Stories & Culture", query: "animated moral stories for kids" },
    { id: "movement", label: "Sports & Movement", query: "kids fun indoor yoga stretching workout" },
    { id: "confidence", label: "Confidence & Skills", query: "storytelling public speaking confidence for kids" },
  ];

  // Verified live YouTube educational videos with real thumbnails (verified via YouTube oEmbed)
  const POSITIVE_ALTERNATIVES = [
    {
      id: "alt-solar-song",
      videoId: "BZ-qLUIj_A0",
      title: "The Solar System Song",
      channel: "KidsTV123",
      pillar: "learning",
      lang: "en",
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
      lang: "en",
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
      lang: "en",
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
      lang: "en",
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
      lang: "en",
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
      pillar: "coding",
      lang: "en",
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
      lang: "en",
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
      lang: "en",
      minAge: 8,
      skillBadge: "Big Thinker",
      searchQuery: "ted ed curiosity questions for kids",
      offlinePrompt: "Write down 3 big questions you are curious about today!",
    },
  ];

  // Contextual rule sets (EN + FR + ES + HI/Romanized)
  const EDUCATIONAL_CONTEXT =
    /\b(history|historical|histoire|historia|museum|musée|documentary|documentaire|documental|science|explained|educational|éducatif|educativo|lesson|classroom|biography|world war|medieval|ancient|how .* worked|for kids|pour enfants|para niños|pbs|national geographic|smithsonian|ted-ed|crash course|khan academy)\b/i;
  const TOY_CRAFT_CONTEXT =
    /\b(cardboard|origami|lego|paper craft|diy toy|minecraft build|foam|drawing|how to draw|bricolage|manualidades)\b/i;

  const HARD_BLOCK_PATTERNS = [
    { re: /\b(suicide|self[- ]?harm|kill yourself|cutting myself|suicidio)\b/i, risk: "self_harm" },
    { re: /\b(porn|xxx|nsfw|onlyfans|hentai|nude|sex position|18\+|strip tease|porno)\b/i, risk: "adult_sexual" },
    { re: /\b(blackout challenge|tide pod|choking game|fire challenge|benadryl challenge|salt and ice challenge)\b/i, risk: "dangerous_challenge" },
    { re: /\b(gore|beheading|torture|dismember|real murder|cartel execution|blood bath)\b/i, risk: "graphic_violence" },
    { re: /\b(free robux|free v-?bucks|crypto scam|online casino|slot machine|gambling|betting tips|robux gratis|robux gratuit)\b/i, risk: "scam_gambling" },
    { re: /\b(how to vape|smoke weed|cocaine|meth|getting drunk|alcohol challenge)\b/i, risk: "substance_abuse" },
  ];

  const HORROR_FEAR_RE =
    /\b(zombie|jumpscare|jump scare|creepypasta|huggy wuggy|siren head|poppy playtime|scary|haunted|demon|bloody|slaughter|killer clown|fnaf|backrooms|scp horror|terreur|horreur|terror extremo|bhootiya|darawna|chudail)\b/i;
  const WEAPON_RE =
    /\b(gun|rifle|shooting|knife fight|sword fight|explosion|bomb|sniper|assault rifle|headshot)\b/i;
  const AI_SLOP_HYPE_RE =
    /\b(skibidi|elsagate|brainrot|brain rot|ai slop|aislop|1000x|gone wrong|at 3am|a las 3am|à 3h du matin|don't call .* at 3am|prank gone|mukbang|rich vs poor|100 layers|clickbait|insane prank|crying prank|gandi baat)\b/i;
  const PROFANITY_BULLY_RE =
    /\b(fuck|shit|bitch|asshole|roasting ugly|bullying prank|exposed drama|diss track|putain|merde|mierda|pendejo|madarchod|behenchod)\b/i;

  function isChannelBlocked(channelName, blockedChannels) {
    if (!channelName || !Array.isArray(blockedChannels) || blockedChannels.length === 0) return false;
    const norm = String(channelName).trim().toLowerCase();
    return blockedChannels.some((entry) => {
      const b = String(entry || "").trim().toLowerCase();
      return b.length > 0 && (norm === b || norm.includes(b));
    });
  }

  function isBedtimeNow(enabled, startHHMM, endHHMM, nowDate) {
    if (!enabled) return false;
    const parseMin = (hhmm, fallback) => {
      const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ""));
      if (!m) return fallback;
      return Number(m[1]) * 60 + Number(m[2]);
    };
    const start = parseMin(startHHMM, 20 * 60 + 30); // 20:30
    const end = parseMin(endHHMM, 7 * 60); // 07:00
    const d = nowDate instanceof Date ? nowDate : new Date();
    const cur = d.getHours() * 60 + d.getMinutes();
    if (start === end) return false;
    // Overnight window (e.g. 20:30 -> 07:00)
    if (start > end) {
      return cur >= start || cur < end;
    }
    return cur >= start && cur < end;
  }

  function classifyVideoLocal(input) {
    const title = String(input?.title || "").trim();
    const channel = String(input?.channel || "").trim();
    const text = `${title} ${channel}`.trim();
    const ageBand = AGE_BAND_RANK[input?.ageBand] ? input.ageBand : "5-8";
    const rank = AGE_BAND_RANK[ageBand];
    const filterAiSlop = input?.filterAiSlop !== false;

    if (isChannelBlocked(channel, input?.blockedChannels)) {
      return {
        severity: "block",
        risks: ["parent_blocked_channel"],
        contextNote: `Blocked by parent channel list (${channel}).`,
        friendlyMessage: "This channel isn't part of your viewing choices. Here's something fun instead!",
      };
    }

    if (!text) {
      return { severity: "safe", risks: [], contextNote: "", friendlyMessage: "" };
    }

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

  function checkSearchQueryLocal(query, ageBand, filterAiSlop) {
    return classifyVideoLocal({ title: query, channel: "", ageBand, filterAiSlop });
  }

  function getPositiveAlternatives(ageBand, learningGoals, limit, pool, opts) {
    const rank = AGE_BAND_RANK[ageBand] || 2;
    const maxAge = rank === 1 ? 4 : rank === 2 ? 8 : rank === 3 ? 12 : 17;
    const goals = Array.isArray(learningGoals) && learningGoals.length > 0 ? learningGoals : ["learning", "creativity"];
    const cap = limit || 3;
    const source = Array.isArray(pool) && pool.length > 0 ? pool : POSITIVE_ALTERNATIVES;
    const langs = Array.isArray(opts?.languages) && opts.languages.length > 0 ? opts.languages : null;
    const blockedChannels = Array.isArray(opts?.blockedChannels) ? opts.blockedChannels : [];

    const eligible = source.filter((item) => {
      if ((item.minAge ?? 0) > maxAge + 1) return false;
      if (isChannelBlocked(item.channel, blockedChannels)) return false;
      return true;
    });
    const scored = eligible.map((item) => ({
      ...item,
      score:
        (goals.includes(item.pillar) ? 2 : 1) +
        (langs && (item.lang === "any" || langs.includes(item.lang)) ? 3 : 0),
    }));
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, cap);
  }

  function interleaveByChannel(items) {
    const queues = new Map();
    for (const item of items) {
      const key = item.channel || "unknown";
      if (!queues.has(key)) queues.set(key, []);
      queues.get(key).push(item);
    }
    const lists = Array.from(queues.values());
    const out = [];
    let added = true;
    while (added) {
      added = false;
      for (const list of lists) {
        if (list.length > 0) {
          out.push(list.shift());
          added = true;
        }
      }
    }
    return out;
  }

  function rankSafeFeed(catalog, options) {
    const opts = options || {};
    const ageBand = AGE_BAND_WINDOWS[opts.ageBand] ? opts.ageBand : "5-8";
    const [bandMin, bandMax] = AGE_BAND_WINDOWS[ageBand];
    const goals = Array.isArray(opts.learningGoals) && opts.learningGoals.length > 0 ? opts.learningGoals : ["learning"];
    const langs = Array.isArray(opts.languages) && opts.languages.length > 0 ? opts.languages : null;
    const pillarFilter = opts.pillar || "all";
    const goalsOnly = Boolean(opts.goalsOnly);
    const sort = opts.sort || "goals";
    const q = String(opts.query || "").trim().toLowerCase();
    const filterAiSlop = opts.filterAiSlop !== false;
    const blockedChannels = Array.isArray(opts.blockedChannels) ? opts.blockedChannels : [];
    const shuffleOffset = Number(opts.shuffleOffset || 0);

    const rawCatalog = Array.isArray(catalog) && catalog.length > 0 ? catalog : POSITIVE_ALTERNATIVES;
    const runFilter = (list) =>
      list.filter((item) => {
        const itemMin = item.minAge ?? 0;
        const itemMax = item.maxAge ?? 17;
        if (itemMin > bandMax || itemMax < bandMin) return false;
        if (langs && item.lang && item.lang !== "any" && !langs.includes(item.lang)) return false;
        if (pillarFilter !== "all" && item.pillar !== pillarFilter) return false;
        if (goalsOnly && !goals.includes(item.pillar)) return false;
        if (q && !`${item.title} ${item.channel} ${item.skillBadge || ""} ${item.pillar || ""}`.toLowerCase().includes(q)) {
          return false;
        }
        const verdict = classifyVideoLocal({
          title: item.title,
          channel: item.channel,
          ageBand,
          filterAiSlop,
          blockedChannels,
        });
        return verdict.severity === "safe" || verdict.severity === "caution";
      });

    let filtered = runFilter(rawCatalog);
    if (filtered.length === 0 && opts.fallbackToStarter && rawCatalog !== POSITIVE_ALTERNATIVES) {
      filtered = runFilter(POSITIVE_ALTERNATIVES);
    }

    let ordered;
    if (sort === "newest") {
      ordered = [...filtered].sort((a, b) => String(b.published || "").localeCompare(String(a.published || "")));
    } else {
      const goalMatches = interleaveByChannel(filtered.filter((it) => goals.includes(it.pillar)));
      const otherMatches = interleaveByChannel(filtered.filter((it) => !goals.includes(it.pillar)));
      ordered = [...goalMatches, ...otherMatches];
    }

    if (shuffleOffset > 0 && ordered.length > 1) {
      const shift = shuffleOffset % ordered.length;
      return [...ordered.slice(shift), ...ordered.slice(0, shift)];
    }
    return ordered;
  }

  const api = {
    AGE_BAND_RANK,
    AGE_BAND_WINDOWS,
    AGE_BAND_DEFAULTS,
    LANGUAGES,
    REGION_PRESETS,
    POSITIVE_PILLARS,
    POSITIVE_ALTERNATIVES,
    isChannelBlocked,
    isBedtimeNow,
    classifyVideoLocal,
    checkSearchQueryLocal,
    getPositiveAlternatives,
    rankSafeFeed,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.KidsSafeAlgoLocal = api;
})(typeof window !== "undefined" ? window : globalThis);
