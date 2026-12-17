const DEFAULT_API_BASE = "http://localhost:4000";

async function getState() {
  return chrome.storage.local.get([
    "apiBase",
    "deviceId",
    "deviceToken",
    "signedBundle",
    "activeProfile",
    "devicePaused",
    "lastServerTimeUtc",
    "lastSyncMs",
    "capabilityState",
  ]);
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
      return;
    }
    if (polRes.ok) {
      const data = await polRes.json();
      await chrome.storage.local.set({
        signedBundle: data.signed_bundle,
        activeProfile: data.active_profile,
        devicePaused: Boolean(data.device_paused),
        lastServerTimeUtc: data.server_time_utc,
        lastSyncMs: Date.now(),
        capabilityState: data.device_paused ? "paused" : "active",
      });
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

  if (msg.type === "CLASSIFY_AND_ALTERNATIVES") {
    getState().then(async (st) => {
      const apiBase = st.apiBase || DEFAULT_API_BASE;
      const ageBand = st.activeProfile?.age_band || "5-8";
      try {
        const clsRes = await fetch(`${apiBase}/v1/classify`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            title: msg.title || "",
            channel: msg.channel || "",
            age_band: ageBand,
            surface: msg.surface || "watch",
          }),
        });
        const classification = clsRes.ok ? await clsRes.json() : null;
        let alternatives = [];
        if (classification && (classification.severity === "block" || classification.severity === "age_restricted")) {
          const altRes = await fetch(`${apiBase}/v1/discovery/alternatives`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              blocked_title: msg.title || "Video",
              age_band: ageBand,
              limit: 3,
            }),
          });
          if (altRes.ok) {
            const altJson = await altRes.json();
            alternatives = altJson.alternatives || [];
          }
        }
        sendResponse({ ok: true, classification, alternatives });
      } catch {
        sendResponse({ ok: false });
      }
    });
    return true;
  }

  if (msg.type === "ASK_PARENT") {
    getState().then(async (st) => {
      if (!st.deviceToken || !st.activeProfile) return sendResponse({ ok: false });
      const apiBase = st.apiBase || DEFAULT_API_BASE;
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
    });
    return true;
  }
});
