(() => {
  const local = window.KidsSafeAlgoLocal;
  const AGE_BANDS = ["0-4", "5-8", "9-12", "13-15", "16-17"];

  let settings = null;
  let setupAgeBand = "5-8";
  let unlocked = false;

  const $ = (id) => document.getElementById(id);

  function todayKey() {
    return new Date().toISOString().slice(0, 10);
  }

  function showToast(msg, isError = false) {
    const el = $("toast");
    el.textContent = msg;
    el.className = isError ? "toast error" : "toast";
    el.style.display = "block";
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => {
      el.style.display = "none";
    }, 2800);
  }

  async function saveSettings(patch) {
    settings = { ...settings, ...patch };
    await chrome.storage.local.set({ localSettings: settings });
    render();
  }

  function renderAgeChips(containerId, activeBand, onSelect) {
    const host = $(containerId);
    host.innerHTML = "";
    AGE_BANDS.forEach((band) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = band === activeBand ? "chip active" : "chip";
      btn.textContent = band;
      btn.addEventListener("click", () => onSelect(band));
      host.appendChild(btn);
    });
  }

  function renderGoalChips() {
    const host = $("goalChips");
    host.innerHTML = "";
    const goals = settings.learningGoals || [];
    local.POSITIVE_PILLARS.forEach((p) => {
      const active = goals.includes(p.id);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = active ? "chip active" : "chip";
      btn.textContent = p.label;
      btn.addEventListener("click", async () => {
        const next = active ? goals.filter((g) => g !== p.id) : [...goals, p.id];
        await saveSettings({ learningGoals: next.length ? next : ["learning"] });
        showToast("Learning goals updated");
      });
      host.appendChild(btn);
    });
  }

  async function render() {
    const st = await chrome.storage.local.get(["localSettings", "devicePaused", "usageToday", "blockedToday"]);
    settings = st.localSettings || null;
    const remotePaused = Boolean(st.devicePaused);
    const usage = st.usageToday && st.usageToday.date === todayKey() ? st.usageToday.minutes : 0;
    const blocked = st.blockedToday && st.blockedToday.date === todayKey() ? st.blockedToday.count : 0;
    const blockedItems = st.blockedToday && st.blockedToday.date === todayKey() ? st.blockedToday.items || [] : [];

    const logEl = $("filteredLogList");
    if (logEl) {
      if (blockedItems.length === 0) {
        logEl.textContent = "No unsafe videos filtered yet today.";
      } else {
        logEl.innerHTML = "";
        blockedItems.slice(0, 6).forEach((entry) => {
          const row = document.createElement("div");
          row.style.cssText = "padding:4px 0;border-bottom:1px solid #eef4f0;font-size:11px;color:#143026;";
          row.textContent = `• ${entry.title} (${entry.reason})`;
          logEl.appendChild(row);
        });
      }
    }

    const pill = $("statusPill");
    $("setupView").classList.add("hidden");
    $("lockedView").classList.add("hidden");
    $("parentView").classList.add("hidden");

    if (!settings || !settings.enabled) {
      pill.textContent = "Setup Needed";
      pill.className = "pill off";
      $("setupView").classList.remove("hidden");
      const selectSetupAge = (band) => {
        setupAgeBand = band;
        renderAgeChips("setupAgeChips", setupAgeBand, selectSetupAge);
      };
      renderAgeChips("setupAgeChips", setupAgeBand, selectSetupAge);
      return;
    }

    const isPaused = Boolean(settings.paused || remotePaused);
    pill.textContent = isPaused ? "Paused" : `Active · ${settings.ageBand}`;
    pill.className = isPaused ? "pill paused" : "pill";

    if (!unlocked) {
      $("lockedView").classList.remove("hidden");
      $("lockedChildInfo").textContent = `${settings.childName} (Ages ${settings.ageBand})`;
      const left =
        settings.dailyLimitMinutes > 0
          ? `${Math.max(0, Math.round(settings.dailyLimitMinutes - usage))}m`
          : "Unlimited";
      $("statTimeLeft").textContent = left;
      $("statBlocked").textContent = String(blocked);
      return;
    }

    $("parentView").classList.remove("hidden");
    const pauseBtn = $("pauseToggleBtn");
    pauseBtn.textContent = isPaused ? "Resume YouTube" : "Pause YouTube";
    pauseBtn.className = isPaused ? "btn" : "btn warn";

    renderAgeChips("ageChips", settings.ageBand, async (band) => {
      const defaults = local.AGE_BAND_DEFAULTS[band] || {};
      await saveSettings({ ageBand: band, ...defaults });
      showToast(`Switched to Ages ${band}`);
    });
    renderGoalChips();

    $("tglShorts").checked = Boolean(settings.hideShorts);
    $("tglAutoplay").checked = Boolean(settings.disableAutoplay);
    $("tglComments").checked = Boolean(settings.hideComments);
    $("tglSlop").checked = Boolean(settings.filterAiSlop);
    $("dailyLimitSelect").value = String(settings.dailyLimitMinutes ?? 45);
  }

  // First-run setup
  $("setupSaveBtn").addEventListener("click", async () => {
    const childName = $("setupName").value.trim() || "My Child";
    const pin = $("setupPin").value.trim();
    if (!/^\d{4,6}$/.test(pin)) {
      showToast("Enter a 4 to 6 digit Parent PIN", true);
      return;
    }
    const defaults = local.AGE_BAND_DEFAULTS[setupAgeBand] || {};
    settings = {
      enabled: true,
      childName,
      ageBand: setupAgeBand,
      learningGoals: ["learning", "creativity"],
      paused: false,
      parentPin: pin,
      ...defaults,
    };
    unlocked = true;
    await chrome.storage.local.set({ localSettings: settings });
    showToast("Kids Safe YouTube is now active!");
    render();
  });

  // Unlock with PIN
  function tryUnlock() {
    const entered = $("unlockPinInput").value.trim();
    if (!settings?.parentPin || entered === settings.parentPin) {
      unlocked = true;
      $("unlockPinInput").value = "";
      render();
    } else {
      showToast("Incorrect Parent PIN", true);
    }
  }
  $("unlockBtn").addEventListener("click", tryUnlock);
  $("unlockPinInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") tryUnlock();
  });

  // Parent widget actions
  $("lockBtn").addEventListener("click", () => {
    unlocked = false;
    render();
  });

  $("pauseToggleBtn").addEventListener("click", async () => {
    const nextPaused = !settings.paused;
    await chrome.storage.local.set({ devicePaused: false });
    await saveSettings({ paused: nextPaused });
    showToast(nextPaused ? "YouTube paused" : "YouTube resumed");
  });

  $("tglShorts").addEventListener("change", (e) => saveSettings({ hideShorts: e.target.checked }));
  $("tglAutoplay").addEventListener("change", (e) => saveSettings({ disableAutoplay: e.target.checked }));
  $("tglComments").addEventListener("change", (e) => saveSettings({ hideComments: e.target.checked }));
  $("tglSlop").addEventListener("change", (e) => saveSettings({ filterAiSlop: e.target.checked }));

  $("dailyLimitSelect").addEventListener("change", async (e) => {
    await saveSettings({ dailyLimitMinutes: Number(e.target.value) });
    showToast("Daily limit updated");
  });

  $("resetTimerBtn").addEventListener("click", async () => {
    await chrome.storage.local.set({ usageToday: { date: todayKey(), minutes: 0 } });
    showToast("Today's timer reset to 0m");
  });

  $("testTitleBtn").addEventListener("click", () => {
    const title = $("testTitleInput").value.trim();
    if (!title) return;
    const res = local.classifyVideoLocal({
      title,
      ageBand: settings.ageBand,
      filterAiSlop: settings.filterAiSlop,
    });
    $("testTitleResult").textContent = `${res.severity.toUpperCase()} — ${res.contextNote || "Allowed for this age band."}`;
  });

  $("pairBtn").addEventListener("click", async () => {
    const apiBase = $("apiBase").value.trim();
    const code = $("pairCode").value.trim();
    if (!/^\d{6}$/.test(code)) {
      showToast("Enter a 6-digit pairing code", true);
      return;
    }
    try {
      const res = await fetch(`${apiBase}/v1/devices/enrol`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          code,
          display_name: "Chrome Extension",
          platform: "chrome_extension",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Pairing failed", true);
        return;
      }
      await chrome.storage.local.set({
        apiBase,
        deviceId: data.device_id,
        deviceToken: data.device_token,
      });
      chrome.runtime.sendMessage({ type: "SYNC_NOW" }, () => {
        showToast("Paired with Family Cloud!");
        render();
      });
    } catch (err) {
      showToast(`Cloud error: ${err.message}`, true);
    }
  });

  $("disableBtn").addEventListener("click", async () => {
    unlocked = false;
    await saveSettings({ enabled: false, paused: false });
    showToast("Protection turned off");
  });

  render();
})();
