const DEFAULT_API_BASE = "http://localhost:4000";
const CATALOG_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

// 18 verified official YouTube public Atom feeds (zero API key, zero HTML scraping, ~270 fresh videos)
const CURATED_CHANNELS = [
  { id: "UCLsooMJoIpl_7ux2jvdPB-Q", name: "Super Simple Songs", pillar: "learning", minAge: 0, badge: "Early Learner" },
  { id: "UCPlwvN0w4qFSP1FllALB92w", name: "Numberblocks", pillar: "learning", minAge: 0, badge: "Math Explorer" },
  { id: "UC5uIZ2KOZZeQDQo_Gsi_qbQ", name: "Cosmic Kids Yoga", pillar: "movement", minAge: 0, badge: "Active Mover" },
  { id: "UC5XMF3Inoi8R9nSI8ChOsdQ", name: "Art for Kids Hub", pillar: "creativity", minAge: 3, badge: "Creative Artist" },
  { id: "UCc_-hy0u9-oKlNdMKHBudcQ", name: "TheDadLab", pillar: "creativity", minAge: 3, badge: "Science Maker" },
  { id: "UC2YBT7HYqCbbvzu3kKZ3wnw", name: "GoNoodle", pillar: "movement", minAge: 3, badge: "Move & Groove" },
  { id: "UC7EFWpvc1wYuUwrtZ_BLi9A", name: "Kids Learning Tube", pillar: "learning", minAge: 4, badge: "Curious Mind" },
  { id: "UCXVCgDuD_QCkI7gTKU7-tpg", name: "Nat Geo Kids", pillar: "learning", minAge: 4, badge: "Nature Explorer" },
  { id: "UCfPyVJEBD7Di1YYjTdS2v8g", name: "Homeschool Pop", pillar: "learning", minAge: 4, badge: "Fun Facts" },
  { id: "UCONtPx56PSebXJOxbFv-2jQ", name: "Crash Course Kids", pillar: "learning", minAge: 5, badge: "Science Explorer" },
  { id: "UCJyEBMU1xVP2be1-AoGS1BA", name: "Code & AI", pillar: "technology", minAge: 6, badge: "Young Coder" },
  { id: "UCZYTClx2T1of7BRZ86-8fow", name: "SciShow", pillar: "learning", minAge: 7, badge: "Science Scholar" },
  { id: "UCpVm7bg6pXKo1Pr6k5kxG9A", name: "National Geographic", pillar: "learning", minAge: 7, badge: "World Explorer" },
  { id: "UCsooa4yRKGN_zEE8iknghZA", name: "TED-Ed", pillar: "confidence", minAge: 7, badge: "Big Thinker" },
  { id: "UCY1kMZp36IQSyNx_9h4mpCg", name: "Mark Rober", pillar: "technology", minAge: 7, badge: "Engineer Builder" },
  { id: "UCsXVk37bltHxD1rDPwtNM8Q", name: "Kurzgesagt", pillar: "learning", minAge: 9, badge: "Deep Science" },
  { id: "UCUHW94eEFW7hkUMVaZz4eDg", name: "minutephysics", pillar: "learning", minAge: 9, badge: "Physics Pro" },
  { id: "UC6107grRI4m0o2-emgoDnAA", name: "SmarterEveryDay", pillar: "learning", minAge: 9, badge: "Curious Engineer" },
];

function todayKey() {
  return new Date().toISOString().slice(0, 10);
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
    // Skip #shorts titles
    if (/#shorts\b/i.test(title)) continue;
    entries.push({
      id: `yt-${videoId}`,
      videoId,
      title,
      channel: ch.name,
      pillar: ch.pillar,
      minAge: ch.minAge,
      skillBadge: ch.badge,
      published: pubMatch ? pubMatch[1].trim() : "",
    });
  }
  return entries;
}

let catalogFetchInFlight = null;

async function fetchLiveCatalog(force = false) {
  const st = await chrome.storage.local.get(["liveCatalog", "liveCatalogUpdatedMs"]);
  if (
    !force &&
    Array.isArray(st.liveCatalog) &&
    st.liveCatalog.length >= 40 &&
    Date.now() - (st.liveCatalogUpdatedMs || 0) < CATALOG_TTL_MS
  ) {
    return st.liveCatalog;
  }

  if (catalogFetchInFlight) return catalogFetchInFlight;

  catalogFetchInFlight = (async () => {
    const results = await Promise.allSettled(
      CURATED_CHANNELS.map(async (ch) => {
        const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${ch.id}`);
        if (!res.ok) return [];
        const xml = await res.text();
        return parseAtomFeed(xml, ch);
      })
    );

    const perChannel = results
      .filter((r) => r.status === "fulfilled" && Array.isArray(r.value) && r.value.length > 0)
      .map((r) => r.value);

    // Interleave round-robin across channels so Home has rich variety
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
  fetchLiveCatalog(false);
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

  if (msg.type === "ADD_WATCH_SECONDS") {
    const secs = Number(msg.seconds || 30);
    chrome.storage.local.get(["usageToday"], async (st) => {
      const key = todayKey();
      const prev = st.usageToday && st.usageToday.date === key ? st.usageToday : { date: key, minutes: 0 };
      const usageToday = { date: key, minutes: Number((prev.minutes + secs / 60).toFixed(2)) };
      await chrome.storage.local.set({ usageToday });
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
