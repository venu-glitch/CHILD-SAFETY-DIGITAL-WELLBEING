const DEFAULT_API_BASE = "http://localhost:4000";
const CATALOG_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const CATALOG_SCHEMA_VERSION = "2.6.2";

// 67 verified official YouTube public Atom feeds across 10 languages & global regions with minAge/maxAge windows
const CURATED_CHANNELS = [
  // English — USA, Canada, UAE, India, Global
  { id: "UCLsooMJoIpl_7ux2jvdPB-Q", name: "Super Simple Songs", pillar: "music", lang: "en", minAge: 0, maxAge: 6, badge: "Music & Rhymes" },
  { id: "UCPlwvN0w4qFSP1FllALB92w", name: "Numberblocks", pillar: "chess", lang: "en", minAge: 0, maxAge: 8, badge: "Math & Logic" },
  { id: "UC5uIZ2KOZZeQDQo_Gsi_qbQ", name: "Cosmic Kids Yoga", pillar: "movement", lang: "en", minAge: 0, maxAge: 9, badge: "Active Mover" },
  { id: "UC5XMF3Inoi8R9nSI8ChOsdQ", name: "Art for Kids Hub", pillar: "creativity", lang: "en", minAge: 3, maxAge: 12, badge: "Creative Artist" },
  { id: "UCc_-hy0u9-oKlNdMKHBudcQ", name: "TheDadLab", pillar: "creativity", lang: "en", minAge: 3, maxAge: 10, badge: "DIY Maker" },
  { id: "UC2YBT7HYqCbbvzu3kKZ3wnw", name: "GoNoodle", pillar: "movement", lang: "en", minAge: 3, maxAge: 10, badge: "Move & Groove" },
  { id: "UCxlJ45KjG4XVcQ_hd8j227A", name: "Peekaboo Kidz", pillar: "learning", lang: "en", minAge: 4, maxAge: 11, badge: "Dr. Binocs" },
  { id: "UC7EFWpvc1wYuUwrtZ_BLi9A", name: "Kids Learning Tube", pillar: "learning", lang: "en", minAge: 4, maxAge: 11, badge: "Curious Mind" },
  { id: "UCXVCgDuD_QCkI7gTKU7-tpg", name: "Nat Geo Kids", pillar: "learning", lang: "en", minAge: 4, maxAge: 12, badge: "Nature Explorer" },
  { id: "UCfPyVJEBD7Di1YYjTdS2v8g", name: "Homeschool Pop", pillar: "learning", lang: "en", minAge: 4, maxAge: 11, badge: "Fun Facts" },
  { id: "UCONtPx56PSebXJOxbFv-2jQ", name: "Crash Course Kids", pillar: "learning", lang: "en", minAge: 5, maxAge: 12, badge: "Science Explorer" },
  // Coding for Kids
  { id: "UCjcQmKeifVUUH5s4E4OrMhg", name: "Scratch Team", pillar: "coding", lang: "en", minAge: 5, maxAge: 14, badge: "Scratch Coding" },
  { id: "UCJyEBMU1xVP2be1-AoGS1BA", name: "Code.org & AI", pillar: "coding", lang: "en", minAge: 5, maxAge: 17, badge: "Coding for Kids" },
  { id: "UCawsI_mlmPA7Cfld-qZhBQA", name: "griffpatch", pillar: "coding", lang: "en", minAge: 7, maxAge: 16, badge: "Game Coding" },
  { id: "UCvjgXvBlbQiydffZU7m1_aw", name: "The Coding Train", pillar: "coding", lang: "en", minAge: 10, maxAge: 17, badge: "Creative Coding" },
  // Chess for Kids
  { id: "UCCDOQrpqLqKVcTCKzqarxLg", name: "ChessNetwork", pillar: "chess", lang: "en", minAge: 7, maxAge: 17, badge: "Chess Learn" },
  { id: "UC5kS0l76kC0xOzMPtOmSFGw", name: "Chess.com", pillar: "chess", lang: "en", minAge: 7, maxAge: 17, badge: "Chess Puzzles" },
  { id: "UCIsEhwBMPkRHsEgqYAPQHsA", name: "ChessBase India", pillar: "chess", lang: "en", minAge: 8, maxAge: 17, badge: "Chess India" },
  { id: "UCQHX6ViZmPsWiYSFAyS0a3Q", name: "GothamChess", pillar: "chess", lang: "en", minAge: 9, maxAge: 17, badge: "Chess Tactics" },
  { id: "UCL5YbN5WLFD8dLIegT5QAbA", name: "agadmator's Chess", pillar: "chess", lang: "en", minAge: 9, maxAge: 17, badge: "Chess Stories" },
  // Space, Engineering & Confidence
  { id: "UCLA_DiR1FfKNvjuUpBHmylQ", name: "NASA", pillar: "space", lang: "en", minAge: 6, maxAge: 17, badge: "NASA Space" },
  { id: "UCY1kMZp36IQSyNx_9h4mpCg", name: "Mark Rober", pillar: "space", lang: "en", minAge: 7, maxAge: 17, badge: "Engineer Builder" },
  { id: "UCZYTClx2T1of7BRZ86-8fow", name: "SciShow", pillar: "learning", lang: "en", minAge: 7, maxAge: 17, badge: "Science Scholar" },
  { id: "UCpVm7bg6pXKo1Pr6k5kxG9A", name: "National Geographic", pillar: "learning", lang: "en", minAge: 7, maxAge: 17, badge: "World Explorer" },
  { id: "UCsooa4yRKGN_zEE8iknghZA", name: "TED-Ed", pillar: "confidence", lang: "en", minAge: 7, maxAge: 17, badge: "Big Thinker" },
  { id: "UCsXVk37bltHxD1rDPwtNM8Q", name: "Kurzgesagt", pillar: "space", lang: "en", minAge: 9, maxAge: 17, badge: "Deep Science" },
  { id: "UCUHW94eEFW7hkUMVaZz4eDg", name: "minutephysics", pillar: "learning", lang: "en", minAge: 9, maxAge: 17, badge: "Physics Pro" },
  { id: "UC6107grRI4m0o2-emgoDnAA", name: "SmarterEveryDay", pillar: "space", lang: "en", minAge: 9, maxAge: 17, badge: "Curious Engineer" },

  // Arabic — MENA, UAE, Gulf countries
  { id: "UCPA8k8ZLlWORpytE_00iF4A", name: "SuperSimpleArabic", pillar: "music", lang: "ar", minAge: 0, maxAge: 6, badge: "Songs AR" },
  { id: "UCtlcIZVBdFPSAtCoNZsTusg", name: "Learn with Zakaria", pillar: "learning", lang: "ar", minAge: 2, maxAge: 8, badge: "Zakaria AR" },
  { id: "UCmYbjzYhTccpD6MN_b964HA", name: "Arabic blooms", pillar: "stories", lang: "ar", minAge: 3, maxAge: 9, badge: "Stories AR" },
  { id: "UCuQKih3Ac3NABADQKQdeV6A", name: "Spacetoon", pillar: "stories", lang: "ar", minAge: 4, maxAge: 12, badge: "Spacetoon AR" },
  { id: "UCSNkfKl4cU-55Nm-ovsvOHQ", name: "Elzero Web School", pillar: "coding", lang: "ar", minAge: 11, maxAge: 17, badge: "Coding AR" },
  { id: "UCqW7G8SmyeEeQYzLOk5tdSg", name: "Da7ee7 - الدحيح", pillar: "learning", lang: "ar", minAge: 11, maxAge: 17, badge: "Science AR" },
  { id: "UCEHvaZ336u7TIsUQ2c6SAeQ", name: "دروس أونلاين", pillar: "confidence", lang: "ar", minAge: 11, maxAge: 17, badge: "Skills AR" },

  // India — Hindi, Telugu, Tamil
  { id: "UCbH4Ii9Htdqc-QgxoV3M0Qw", name: "ChuChuTV Hindi", pillar: "music", lang: "hi", minAge: 0, maxAge: 6, badge: "Kids HI" },
  { id: "UCR_faRupOZjPVB0rAg4sxRQ", name: "Khan Academy India - Hindi", pillar: "learning", lang: "hi", minAge: 6, maxAge: 17, badge: "Science HI" },
  { id: "UC3HS6gQ79jjn4xHxogw0HiA", name: "Magnet Brains", pillar: "learning", lang: "hi", minAge: 7, maxAge: 17, badge: "Study HI" },
  { id: "UCLverqV6G5MER0YXM4LienQ", name: "Vigyan Recharge", pillar: "space", lang: "hi", minAge: 8, maxAge: 17, badge: "Science HI" },
  { id: "UCeVMnSShP_Iviwkknt83cww", name: "CodeWithHarry", pillar: "coding", lang: "hi", minAge: 10, maxAge: 17, badge: "Coding HI" },
  { id: "UCBwmMxybNva6P_5VmxjzwqA", name: "Apna College", pillar: "coding", lang: "hi", minAge: 12, maxAge: 17, badge: "Coding HI" },
  { id: "UCCdymBMKUtoNmgfam-hxLdQ", name: "ChuChuTV Telugu", pillar: "music", lang: "te", minAge: 0, maxAge: 7, badge: "Kids TE" },
  { id: "UCE750MuIvjaYeD5aGUjJcCQ", name: "Telugu badi (తెలుగుబడి)", pillar: "learning", lang: "te", minAge: 7, maxAge: 17, badge: "Science TE" },
  { id: "UC4fxiAHHYmtQB4QYT41isnA", name: "Vamsi Bhavani", pillar: "coding", lang: "te", minAge: 11, maxAge: 17, badge: "Coding TE" },
  { id: "UClPHwLcsE9zQcIqNRc7VLHw", name: "ChuChuTV Tamil", pillar: "music", lang: "ta", minAge: 0, maxAge: 7, badge: "Kids TA" },
  { id: "UCwr-evhuzGZgDFrq_1pLt_A", name: "Error Makes Clever", pillar: "coding", lang: "ta", minAge: 11, maxAge: 17, badge: "Coding TA" },

  // Canada (French) & Americas (Spanish)
  { id: "UCENv8pH4LkzvuSV_qHIcslg", name: "C'est pas sorcier", pillar: "learning", lang: "fr", minAge: 6, maxAge: 16, badge: "Science FR" },
  { id: "UCWnfDPdZw6A23UtuBpYBbAg", name: "Dr Nozman", pillar: "learning", lang: "fr", minAge: 8, maxAge: 17, badge: "Science FR" },
  { id: "UCaNlbnghtwlsGF-KzAFThqA", name: "ScienceEtonnante", pillar: "learning", lang: "fr", minAge: 10, maxAge: 17, badge: "Science FR" },
  { id: "UCj_iGliGCkLcHSZ8eqVNPDQ", name: "Grafikart.fr", pillar: "coding", lang: "fr", minAge: 12, maxAge: 17, badge: "Coding FR" },
  { id: "UCCZpm6436NiU__lcBAlEZmQ", name: "Smile and Learn - Español", pillar: "learning", lang: "es", minAge: 3, maxAge: 10, badge: "Kids ES" },
  { id: "UCX16cLWl6dCjlZMgUBxgGkA", name: "CuriosaMente", pillar: "learning", lang: "es", minAge: 7, maxAge: 17, badge: "Science ES" },
  { id: "UCbdSYaPD-lr1kW27UJuk8Pw", name: "QuantumFracture", pillar: "space", lang: "es", minAge: 10, maxAge: 17, badge: "Physics ES" },
  { id: "UCQX_MZRCaluNKxkywkLEgfA", name: "Date un Vlog", pillar: "space", lang: "es", minAge: 11, maxAge: 17, badge: "Physics ES" },
  { id: "UC3aj05GEEyzdOqYM5FLSFeg", name: "midulive", pillar: "coding", lang: "es", minAge: 12, maxAge: 17, badge: "Coding ES" },

  // Japan, China/Mandarin, South Korea
  { id: "UCFYikUxvZ2sxD_P8efgFFvw", name: "Super Simple 日本語", pillar: "music", lang: "ja", minAge: 0, maxAge: 6, badge: "Songs JP" },
  { id: "UCip8ve30-AoX2y2OtAAmqFA", name: "NHK", pillar: "learning", lang: "ja", minAge: 5, maxAge: 17, badge: "NHK JP" },
  { id: "UC46u5qG6vqDdrNYgqRVvq3Q", name: "GENKI LABO", pillar: "learning", lang: "ja", minAge: 6, maxAge: 16, badge: "Science JP" },
  { id: "UCqmWJJolqAgjIdLqK3zD1QQ", name: "Yobinori Math & Physics", pillar: "chess", lang: "ja", minAge: 12, maxAge: 17, badge: "Math JP" },
  { id: "UCttafJi4SCirZhlxsxISbyA", name: "寶寶巴士 BabyBus ZH", pillar: "music", lang: "zh", minAge: 0, maxAge: 6, badge: "Kids ZH" },
  { id: "UCipQJmg3yqouy6MRtPv_0Bg", name: "Little Fox Chinese", pillar: "stories", lang: "zh", minAge: 3, maxAge: 10, badge: "Stories ZH" },
  { id: "UCdEpz2A4DzV__4C1x2quKLw", name: "PAPAYA 電腦教室", pillar: "coding", lang: "zh", minAge: 10, maxAge: 17, badge: "Coding ZH" },
  { id: "UCrZOiJyMbXpZ8T5snCIJaLA", name: "GrandmaCan Coding ZH", pillar: "coding", lang: "zh", minAge: 11, maxAge: 17, badge: "Coding ZH" },
  { id: "UCcdwLMPsaU2ezNSJU1nFoBQ", name: "Pinkfong Kids", pillar: "music", lang: "ko", minAge: 0, maxAge: 6, badge: "Pinkfong KO" },
  { id: "UCx_dzPI6efSohgtOkAG43-A", name: "EBS 키즈", pillar: "learning", lang: "ko", minAge: 3, maxAge: 10, badge: "EBS Kids KO" },
  { id: "UCl_tB4AqPkkxuYcJQHz6dMw", name: "EBSCulture (EBS 교양)", pillar: "learning", lang: "ko", minAge: 7, maxAge: 17, badge: "EBS KO" },
  { id: "UCQNE2JmbasNYbjGAcuBiRRg", name: "조코딩 JoCoding", pillar: "coding", lang: "ko", minAge: 11, maxAge: 17, badge: "Coding KO" },
];

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function pruneWeeklyStats(stats) {
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const out = {};
  for (const [day, val] of Object.entries(stats || {})) {
    const ts = Date.parse(`${day}T00:00:00Z`);
    if (!Number.isNaN(ts) && ts >= cutoff) {
      out[day] = val;
    }
  }
  return out;
}

async function bumpWeeklyStat({ watchMinutesDelta = 0, filteredDelta = 0 }) {
  const st = await chrome.storage.local.get(["weeklyStats"]);
  const stats = pruneWeeklyStats(st.weeklyStats || {});
  const key = todayKey();
  const prev = stats[key] || { watchMinutes: 0, filteredCount: 0 };
  stats[key] = {
    watchMinutes: Number((prev.watchMinutes + watchMinutesDelta).toFixed(2)),
    filteredCount: prev.filteredCount + filteredDelta,
  };
  await chrome.storage.local.set({ weeklyStats: stats });
  return stats;
}

function decodeXmlEntities(str) {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'");
}

function parseAtomFeed(xmlText, ch) {
  const entries = [];
  const entryRegex = /<entry>([\s\S]*?)<\/entry>/g;
  let match;
  while ((match = entryRegex.exec(xmlText)) !== null) {
    const block = match[1];
    const vidMatch = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/);
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
    const pubMatch = block.match(/<published>([^<]+)<\/published>/);
    if (!vidMatch || !titleMatch) continue;
    const videoId = vidMatch[1].trim();
    const title = decodeXmlEntities(titleMatch[1].trim());
    if (/#shorts\b/i.test(title)) continue;
    entries.push({
      id: `yt-${videoId}`,
      videoId,
      title,
      channel: ch.name,
      pillar: ch.pillar || "learning",
      lang: ch.lang || "en",
      minAge: ch.minAge ?? 0,
      maxAge: ch.maxAge ?? 17,
      skillBadge: ch.badge || "Parent Pick",
      published: pubMatch ? pubMatch[1].trim() : "",
    });
  }
  return entries;
}

async function resolveChannelInput(rawInput) {
  const trimmed = String(rawInput || "").trim();
  if (!trimmed) throw new Error("Enter a YouTube channel URL, @handle, or UC channel ID.");

  // Direct UC channel ID
  if (/^UC[a-zA-Z0-9_-]{20,}$/.test(trimmed)) {
    const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${trimmed}`);
    if (!res.ok) throw new Error("Could not find a public feed for that channel ID.");
    const xml = await res.text();
    const nameMatch = xml.match(/<title>([\s\S]*?)<\/title>/);
    return { id: trimmed, name: nameMatch ? decodeXmlEntities(nameMatch[1].trim()) : trimmed };
  }

  // Channel URL with /channel/UC...
  const directUrlMatch = trimmed.match(/\/channel\/(UC[a-zA-Z0-9_-]{20,})/);
  if (directUrlMatch) {
    return resolveChannelInput(directUrlMatch[1]);
  }

  // Handle or youtube.com/@handle URL
  let pageUrl = trimmed;
  if (trimmed.startsWith("@")) {
    pageUrl = `https://www.youtube.com/${trimmed}`;
  } else if (!/^https?:\/\//i.test(trimmed)) {
    pageUrl = `https://www.youtube.com/@${trimmed.replace(/^@/, "")}`;
  }
  if (!/^https:\/\/(www\.|m\.)?youtube\.com\//i.test(pageUrl)) {
    throw new Error("Please enter a youtube.com channel URL, @handle, or UC... ID.");
  }

  const pageRes = await fetch(pageUrl);
  if (!pageRes.ok) throw new Error("Could not open that YouTube channel page.");
  const html = await pageRes.text();
  const idMatch =
    html.match(/"externalId":"(UC[a-zA-Z0-9_-]{20,})"/) ||
    html.match(/<meta itemprop="identifier" content="(UC[a-zA-Z0-9_-]{20,})"/) ||
    html.match(/"channelId":"(UC[a-zA-Z0-9_-]{20,})"/);
  if (!idMatch) throw new Error("Could not extract channel ID from that URL.");
  return resolveChannelInput(idMatch[1]);
}

let catalogFetchInFlight = null;

async function notifyYouTubeTabs(payload) {
  try {
    const tabs = await chrome.tabs.query({ url: ["https://www.youtube.com/*", "https://m.youtube.com/*"] });
    for (const tab of tabs) {
      if (tab.id) {
        chrome.tabs.sendMessage(tab.id, payload).catch(() => {});
      }
    }
  } catch {
    // ignore if tabs query unavailable
  }
}

function mergeInterleaved(perChannel, fallbackExisting) {
  const interleaved = [];
  const seen = new Set();
  const maxLen = perChannel.reduce((m, arr) => Math.max(m, arr.length), 0);
  for (let i = 0; i < maxLen; i++) {
    for (const list of perChannel) {
      const item = list[i];
      if (item && !seen.has(item.videoId)) {
        seen.add(item.videoId);
        interleaved.push(item);
      }
    }
  }
  if (Array.isArray(fallbackExisting)) {
    for (const item of fallbackExisting) {
      if (item && item.videoId && !seen.has(item.videoId)) {
        seen.add(item.videoId);
        interleaved.push(item);
      }
    }
  }
  return interleaved;
}

async function fetchLiveCatalog(force = false, priorityLanguages = null) {
  const st = await chrome.storage.local.get([
    "liveCatalog",
    "liveCatalogUpdatedMs",
    "liveCatalogVersion",
    "localSettings",
  ]);
  const existingCatalog = Array.isArray(st.liveCatalog) ? st.liveCatalog : [];
  const wantedLangs =
    Array.isArray(priorityLanguages) && priorityLanguages.length > 0
      ? priorityLanguages
      : Array.isArray(st.localSettings?.languages) && st.localSettings.languages.length > 0
        ? st.localSettings.languages
        : ["en"];

  const hasWantedLang = wantedLangs.every(
    (l) => existingCatalog.some((v) => v.lang === l) || !CURATED_CHANNELS.some((c) => c.lang === l)
  );

  if (
    !force &&
    st.liveCatalogVersion === CATALOG_SCHEMA_VERSION &&
    existingCatalog.length >= 40 &&
    hasWantedLang &&
    Date.now() - (st.liveCatalogUpdatedMs || 0) < CATALOG_TTL_MS
  ) {
    return existingCatalog;
  }

  if (catalogFetchInFlight) return catalogFetchInFlight;

  const customChannels = Array.isArray(st.localSettings?.customChannels) ? st.localSettings.customChannels : [];
  const priorityCurated = CURATED_CHANNELS.filter((c) => wantedLangs.includes(c.lang));
  const otherCurated = CURATED_CHANNELS.filter((c) => !wantedLangs.includes(c.lang));
  const allChannels = [
    ...customChannels.map((c) => ({
      id: c.id,
      name: c.name,
      pillar: c.pillar || "learning",
      lang: "any",
      minAge: 0,
      maxAge: 17,
      badge: "Parent Pick",
    })),
    ...priorityCurated,
    ...otherCurated,
  ];

  catalogFetchInFlight = (async () => {
    const fetchOne = async (ch) => {
      const delays = [300, 700];
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${ch.id}`);
          if (res.ok) {
            const xml = await res.text();
            return parseAtomFeed(xml, ch);
          }
          if (res.status !== 503 && res.status !== 429) return [];
        } catch {
          // retry on transient network hiccup
        }
        if (attempt < delays.length) {
          await new Promise((r) => setTimeout(r, delays[attempt]));
        }
      }
      return [];
    };

    const perChannel = [];
    const BATCH_SIZE = 6;
    let batchNum = 0;
    const totalBatches = Math.ceil(allChannels.length / BATCH_SIZE);

    for (let i = 0; i < allChannels.length; i += BATCH_SIZE) {
      batchNum++;
      const batch = allChannels.slice(i, i + BATCH_SIZE);
      const settled = await Promise.allSettled(batch.map(fetchOne));
      for (const r of settled) {
        if (r.status === "fulfilled" && Array.isArray(r.value) && r.value.length > 0) {
          perChannel.push(r.value);
        }
      }

      // Progressive streaming save: publish immediately after batch 1 (~400ms), every 2 batches, and final batch
      const isFinal = batchNum === totalBatches;
      if (perChannel.length > 0 && (batchNum === 1 || batchNum % 2 === 0 || isFinal)) {
        const merged = mergeInterleaved(perChannel, isFinal ? [] : existingCatalog);
        if (merged.length > 0) {
          await chrome.storage.local.set({
            liveCatalog: merged,
            liveCatalogUpdatedMs: Date.now(),
            liveCatalogVersion: isFinal ? CATALOG_SCHEMA_VERSION : st.liveCatalogVersion || CATALOG_SCHEMA_VERSION,
          });
          notifyYouTubeTabs({ type: "KSA_CATALOG_UPDATED", catalog: merged, streaming: !isFinal });
        }
      }

      if (!isFinal) {
        await new Promise((r) => setTimeout(r, 120));
      }
    }

    const finalList = mergeInterleaved(perChannel, []);
    if (finalList.length > 0) {
      await chrome.storage.local.set({
        liveCatalog: finalList,
        liveCatalogUpdatedMs: Date.now(),
        liveCatalogVersion: CATALOG_SCHEMA_VERSION,
      });
      notifyYouTubeTabs({ type: "KSA_CATALOG_UPDATED", catalog: finalList, streaming: false });
    }
    return finalList.length > 0 ? finalList : existingCatalog;
  })();

  try {
    return await catalogFetchInFlight;
  } finally {
    catalogFetchInFlight = null;
  }
}

async function getState() {
  return chrome.storage.local.get([
    "apiBase",
    "deviceId",
    "deviceToken",
    "signedBundle",
    "activeProfile",
    "devicePaused",
    "localSettings",
    "usageToday",
    "blockedToday",
    "weeklyStats",
    "lastServerTimeUtc",
    "lastSyncMs",
    "capabilityState",
  ]);
}

async function updateBadge() {
  const st = await getState();
  const enabled = Boolean(st.localSettings?.enabled);
  const paused = Boolean(st.localSettings?.paused || st.devicePaused);
  if (!enabled) {
    chrome.action.setBadgeText({ text: "" });
    return;
  }
  if (paused) {
    chrome.action.setBadgeText({ text: "II" });
    chrome.action.setBadgeBackgroundColor({ color: "#b45309" });
    return;
  }
  chrome.action.setBadgeText({ text: "ON" });
  chrome.action.setBadgeBackgroundColor({ color: "#0f7a53" });
}

async function syncPolicyAndHeartbeat() {
  const st = await getState();
  if (!st.deviceId || !st.deviceToken) return;
  const apiBase = st.apiBase || DEFAULT_API_BASE;

  try {
    const polRes = await fetch(`${apiBase}/v1/devices/${st.deviceId}/policy`, {
      headers: { "x-device-token": st.deviceToken },
    });
    if (polRes.status === 401) {
      await chrome.storage.local.set({ capabilityState: "paused", devicePaused: true });
      await updateBadge();
      return;
    }
    if (polRes.ok) {
      const data = await polRes.json();
      const currentLocal = st.localSettings || {};
      const nextLocal = {
        ...currentLocal,
        enabled: true,
        childName: data.active_profile?.display_name || currentLocal.childName || "My Child",
        ageBand: data.active_profile?.age_band || currentLocal.ageBand || "5-8",
        hideShorts: data.signed_bundle?.payload?.calm_mode?.hide_shorts ?? currentLocal.hideShorts ?? true,
        disableAutoplay: data.signed_bundle?.payload?.calm_mode?.disable_autoplay ?? currentLocal.disableAutoplay ?? true,
        dailyLimitMinutes: data.signed_bundle?.payload?.schedule?.daily_limit_minutes ?? currentLocal.dailyLimitMinutes ?? 45,
      };
      await chrome.storage.local.set({
        signedBundle: data.signed_bundle,
        activeProfile: data.active_profile,
        localSettings: nextLocal,
        devicePaused: Boolean(data.device_paused),
        lastServerTimeUtc: data.server_time_utc,
        lastSyncMs: Date.now(),
        capabilityState: data.device_paused ? "paused" : "active",
      });
      await updateBadge();
    }

    await fetch(`${apiBase}/v1/devices/${st.deviceId}/heartbeat`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-device-token": st.deviceToken,
      },
      body: JSON.stringify({
        device_wall_time_utc: new Date().toISOString(),
        policy_version: st.signedBundle?.payload?.version ?? 0,
        capability_state: st.devicePaused ? "paused" : "active",
      }),
    });
  } catch {
    await chrome.storage.local.set({ capabilityState: "stale_policy" });
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create("ksa-sync", { periodInMinutes: 1 });
  chrome.alarms.create("ksa-catalog", { periodInMinutes: 360 });
  updateBadge();
  fetchLiveCatalog(true);
});

chrome.runtime.onStartup.addListener(() => {
  updateBadge();
  fetchLiveCatalog(false);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.localSettings || changes.devicePaused)) {
    updateBadge();
  }
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "ksa-sync") {
    syncPolicyAndHeartbeat();
  } else if (alarm.name === "ksa-catalog") {
    fetchLiveCatalog(true);
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === "SYNC_NOW") {
    syncPolicyAndHeartbeat().then(() => sendResponse({ ok: true }));
    return true;
  }

  if (msg.type === "FETCH_LIVE_CATALOG") {
    fetchLiveCatalog(Boolean(msg.force), msg.priorityLanguages).then((catalog) =>
      sendResponse({ ok: true, count: catalog.length, catalog })
    );
    return true;
  }

  if (msg.type === "RESOLVE_AND_ADD_CHANNEL") {
    resolveChannelInput(msg.input)
      .then(async (ch) => {
        const st = await chrome.storage.local.get(["localSettings"]);
        const settings = st.localSettings || {};
        const existing = Array.isArray(settings.customChannels) ? settings.customChannels : [];
        if (!existing.some((x) => x.id === ch.id)) {
          existing.unshift({ id: ch.id, name: ch.name, pillar: msg.pillar || "learning", lang: "any" });
        }
        await chrome.storage.local.set({ localSettings: { ...settings, customChannels: existing } });
        const catalog = await fetchLiveCatalog(true);
        sendResponse({ ok: true, channel: ch, count: catalog.length });
      })
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  if (msg.type === "ADD_WATCH_SECONDS") {
    const secs = Number(msg.seconds || 30);
    chrome.storage.local.get(["usageToday"], async (st) => {
      const key = todayKey();
      const prev = st.usageToday && st.usageToday.date === key ? st.usageToday : { date: key, minutes: 0 };
      const usageToday = { date: key, minutes: Number((prev.minutes + secs / 60).toFixed(2)) };
      await chrome.storage.local.set({ usageToday });
      await bumpWeeklyStat({ watchMinutesDelta: secs / 60 });
      sendResponse({ ok: true, usageToday });
    });
    return true;
  }

  if (msg.type === "INCREMENT_BLOCKED") {
    const inc = Number(msg.count || 1);
    const items = Array.isArray(msg.items) ? msg.items : [];
    chrome.storage.local.get(["blockedToday"], async (st) => {
      const key = todayKey();
      const prev =
        st.blockedToday && st.blockedToday.date === key
          ? st.blockedToday
          : { date: key, count: 0, items: [] };
      const mergedItems = [...items, ...(prev.items || [])].slice(0, 15);
      const blockedToday = { date: key, count: prev.count + inc, items: mergedItems };
      await chrome.storage.local.set({ blockedToday });
      await bumpWeeklyStat({ filteredDelta: inc });
      sendResponse({ ok: true, blockedToday });
    });
    return true;
  }

  if (msg.type === "ASK_PARENT") {
    getState().then(async (st) => {
      if (!st.deviceToken || !st.activeProfile) return sendResponse({ ok: false });
      const apiBase = st.apiBase || DEFAULT_API_BASE;
      try {
        const res = await fetch(`${apiBase}/v1/approval-requests`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-device-token": st.deviceToken },
          body: JSON.stringify({
            profile_id: st.activeProfile.id,
            dimension: msg.dimension || "channel",
            resource_reference: msg.resource,
            minimal_context: msg.context || "Requested from YouTube Web",
          }),
        });
        sendResponse({ ok: res.ok });
      } catch {
        sendResponse({ ok: false });
      }
    });
    return true;
  }
});
