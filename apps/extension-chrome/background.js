const DEFAULT_API_BASE = "http://localhost:4000";
const CATALOG_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const CATALOG_SCHEMA_VERSION = "2.5.1";

// 34 verified official YouTube public Atom feeds across EN, HI, ES, FR (~500+ fresh videos, zero API key)
const CURATED_CHANNELS = [
  // English (19 channels)
  { id: "UCLsooMJoIpl_7ux2jvdPB-Q", name: "Super Simple Songs", pillar: "learning", lang: "en", minAge: 0, badge: "Early Learner" },
  { id: "UCPlwvN0w4qFSP1FllALB92w", name: "Numberblocks", pillar: "learning", lang: "en", minAge: 0, badge: "Math Explorer" },
  { id: "UC5uIZ2KOZZeQDQo_Gsi_qbQ", name: "Cosmic Kids Yoga", pillar: "movement", lang: "en", minAge: 0, badge: "Active Mover" },
  { id: "UC5XMF3Inoi8R9nSI8ChOsdQ", name: "Art for Kids Hub", pillar: "creativity", lang: "en", minAge: 3, badge: "Creative Artist" },
  { id: "UCc_-hy0u9-oKlNdMKHBudcQ", name: "TheDadLab", pillar: "creativity", lang: "en", minAge: 3, badge: "Science Maker" },
  { id: "UC2YBT7HYqCbbvzu3kKZ3wnw", name: "GoNoodle", pillar: "movement", lang: "en", minAge: 3, badge: "Move & Groove" },
  { id: "UCxlJ45KjG4XVcQ_hd8j227A", name: "Peekaboo Kidz", pillar: "learning", lang: "en", minAge: 4, badge: "Dr. Binocs" },
  { id: "UC7EFWpvc1wYuUwrtZ_BLi9A", name: "Kids Learning Tube", pillar: "learning", lang: "en", minAge: 4, badge: "Curious Mind" },
  { id: "UCXVCgDuD_QCkI7gTKU7-tpg", name: "Nat Geo Kids", pillar: "learning", lang: "en", minAge: 4, badge: "Nature Explorer" },
  { id: "UCfPyVJEBD7Di1YYjTdS2v8g", name: "Homeschool Pop", pillar: "learning", lang: "en", minAge: 4, badge: "Fun Facts" },
  { id: "UCONtPx56PSebXJOxbFv-2jQ", name: "Crash Course Kids", pillar: "learning", lang: "en", minAge: 5, badge: "Science Explorer" },
  { id: "UCJyEBMU1xVP2be1-AoGS1BA", name: "Code & AI", pillar: "technology", lang: "en", minAge: 6, badge: "Young Coder" },
  { id: "UCZYTClx2T1of7BRZ86-8fow", name: "SciShow", pillar: "learning", lang: "en", minAge: 7, badge: "Science Scholar" },
  { id: "UCpVm7bg6pXKo1Pr6k5kxG9A", name: "National Geographic", pillar: "learning", lang: "en", minAge: 7, badge: "World Explorer" },
  { id: "UCsooa4yRKGN_zEE8iknghZA", name: "TED-Ed", pillar: "confidence", lang: "en", minAge: 7, badge: "Big Thinker" },
  { id: "UCY1kMZp36IQSyNx_9h4mpCg", name: "Mark Rober", pillar: "technology", lang: "en", minAge: 7, badge: "Engineer Builder" },
  { id: "UCsXVk37bltHxD1rDPwtNM8Q", name: "Kurzgesagt", pillar: "learning", lang: "en", minAge: 9, badge: "Deep Science" },
  { id: "UCUHW94eEFW7hkUMVaZz4eDg", name: "minutephysics", pillar: "learning", lang: "en", minAge: 9, badge: "Physics Pro" },
  { id: "UC6107grRI4m0o2-emgoDnAA", name: "SmarterEveryDay", pillar: "learning", lang: "en", minAge: 9, badge: "Curious Engineer" },
  // Hindi (6 verified channels)
  { id: "UCbH4Ii9Htdqc-QgxoV3M0Qw", name: "ChuChuTV Hindi", pillar: "creativity", lang: "hi", minAge: 0, badge: "Kids HI" },
  { id: "UCR_faRupOZjPVB0rAg4sxRQ", name: "Khan Academy India - Hindi", pillar: "learning", lang: "hi", minAge: 6, badge: "Science HI" },
  { id: "UC3HS6gQ79jjn4xHxogw0HiA", name: "Magnet Brains", pillar: "learning", lang: "hi", minAge: 7, badge: "Study HI" },
  { id: "UCLverqV6G5MER0YXM4LienQ", name: "Vigyan Recharge", pillar: "learning", lang: "hi", minAge: 8, badge: "Science HI" },
  { id: "UCeVMnSShP_Iviwkknt83cww", name: "CodeWithHarry", pillar: "technology", lang: "hi", minAge: 10, badge: "Coding HI" },
  { id: "UCBwmMxybNva6P_5VmxjzwqA", name: "Apna College", pillar: "technology", lang: "hi", minAge: 12, badge: "Tech HI" },
  // Spanish (5 verified channels)
  { id: "UCCZpm6436NiU__lcBAlEZmQ", name: "Smile and Learn - Español", pillar: "learning", lang: "es", minAge: 3, badge: "Kids ES" },
  { id: "UCX16cLWl6dCjlZMgUBxgGkA", name: "CuriosaMente", pillar: "learning", lang: "es", minAge: 7, badge: "Science ES" },
  { id: "UCbdSYaPD-lr1kW27UJuk8Pw", name: "QuantumFracture", pillar: "learning", lang: "es", minAge: 10, badge: "Physics ES" },
  { id: "UCQX_MZRCaluNKxkywkLEgfA", name: "Date un Vlog", pillar: "learning", lang: "es", minAge: 11, badge: "Physics ES" },
  { id: "UC3aj05GEEyzdOqYM5FLSFeg", name: "midulive", pillar: "technology", lang: "es", minAge: 12, badge: "Coding ES" },
  // French (4 verified channels)
  { id: "UCENv8pH4LkzvuSV_qHIcslg", name: "C'est pas sorcier", pillar: "learning", lang: "fr", minAge: 6, badge: "Science FR" },
  { id: "UCWnfDPdZw6A23UtuBpYBbAg", name: "Dr Nozman", pillar: "learning", lang: "fr", minAge: 8, badge: "Science FR" },
  { id: "UCaNlbnghtwlsGF-KzAFThqA", name: "ScienceEtonnante", pillar: "learning", lang: "fr", minAge: 10, badge: "Science FR" },
  { id: "UCj_iGliGCkLcHSZ8eqVNPDQ", name: "Grafikart.fr", pillar: "technology", lang: "fr", minAge: 12, badge: "Coding FR" },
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

async function fetchLiveCatalog(force = false) {
  const st = await chrome.storage.local.get([
    "liveCatalog",
    "liveCatalogUpdatedMs",
    "liveCatalogVersion",
    "localSettings",
  ]);
  if (
    !force &&
    st.liveCatalogVersion === CATALOG_SCHEMA_VERSION &&
    Array.isArray(st.liveCatalog) &&
    st.liveCatalog.length >= 40 &&
    Date.now() - (st.liveCatalogUpdatedMs || 0) < CATALOG_TTL_MS
  ) {
    return st.liveCatalog;
  }

  if (catalogFetchInFlight) return catalogFetchInFlight;

  const customChannels = Array.isArray(st.localSettings?.customChannels) ? st.localSettings.customChannels : [];
  const allChannels = [
    ...customChannels.map((c) => ({
      id: c.id,
      name: c.name,
      pillar: c.pillar || "learning",
      lang: "any",
      minAge: 0,
      badge: "Parent Pick",
    })),
    ...CURATED_CHANNELS,
  ];

  catalogFetchInFlight = (async () => {
    const results = await Promise.allSettled(
      allChannels.map(async (ch) => {
        const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${ch.id}`);
        if (!res.ok) return [];
        const xml = await res.text();
        return parseAtomFeed(xml, ch);
      })
    );

    const perChannel = results
      .filter((r) => r.status === "fulfilled" && Array.isArray(r.value) && r.value.length > 0)
      .map((r) => r.value);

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

    if (interleaved.length > 0) {
      await chrome.storage.local.set({
        liveCatalog: interleaved,
        liveCatalogUpdatedMs: Date.now(),
        liveCatalogVersion: CATALOG_SCHEMA_VERSION,
      });
    }
    return interleaved.length > 0 ? interleaved : st.liveCatalog || [];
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
    fetchLiveCatalog(Boolean(msg.force)).then((catalog) => sendResponse({ ok: true, count: catalog.length, catalog }));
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
