const DEFAULT_API_BASE = "http://localhost:4000";

function todayKey() {
  return new Date().toISOString().slice(0, 10);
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
  updateBadge();
});

chrome.runtime.onStartup.addListener(() => {
  updateBadge();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.localSettings || changes.devicePaused)) {
    updateBadge();
  }
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "ksa-sync") {
    syncPolicyAndHeartbeat();
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === "SYNC_NOW") {
    syncPolicyAndHeartbeat().then(() => sendResponse({ ok: true }));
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
