const DEFAULT_API_BASE = "http://localhost:4000";

async function getState() {
  return chrome.storage.local.get([
    "apiBase",
    "deviceId",
    "deviceToken",
    "signedBundle",
    "activeProfile",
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
      await chrome.storage.local.set({ capabilityState: "paused" });
      return;
    }
    if (polRes.ok) {
      const data = await polRes.json();
      await chrome.storage.local.set({
        signedBundle: data.signed_bundle,
        activeProfile: data.active_profile,
        lastServerTimeUtc: data.server_time_utc,
        lastSyncMs: Date.now(),
        capabilityState: "active",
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
        capability_state: "active",
      }),
    });
  } catch {
    await chrome.storage.local.set({ capabilityState: "stale_policy" });
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create("csdw-sync", { periodInMinutes: 2 });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "csdw-sync") {
    syncPolicyAndHeartbeat();
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === "SYNC_NOW") {
    syncPolicyAndHeartbeat().then(() => sendResponse({ ok: true }));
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
