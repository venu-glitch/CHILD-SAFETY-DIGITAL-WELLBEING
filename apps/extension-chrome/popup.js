const statusEl = document.getElementById("status");
const pairBtn = document.getElementById("pairBtn");

async function renderStatus() {
  const st = await chrome.storage.local.get(["activeProfile", "capabilityState", "signedBundle"]);
  if (st.activeProfile) {
    statusEl.textContent = `Active: ${st.activeProfile.display_name} (${st.activeProfile.age_band}) · State: ${st.capabilityState || "active"} · Policy v${st.signedBundle?.payload?.version ?? 0}`;
  }
}

pairBtn.addEventListener("click", async () => {
  const apiBase = document.getElementById("apiBase").value.trim();
  const code = document.getElementById("code").value.trim();
  statusEl.textContent = "Pairing...";
  try {
    const res = await fetch(`${apiBase}/v1/devices/enrol`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        code,
        display_name: "Desktop Chrome Browser",
        platform: "chrome_extension",
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      statusEl.textContent = data.error || "Pairing failed";
      return;
    }
    await chrome.storage.local.set({
      apiBase,
      deviceId: data.device_id,
      deviceToken: data.device_token,
    });
    chrome.runtime.sendMessage({ type: "SYNC_NOW" }, () => renderStatus());
  } catch (err) {
    statusEl.textContent = `Error: ${err.message}`;
  }
});

renderStatus();
