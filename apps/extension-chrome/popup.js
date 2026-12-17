(() => {
  const local = window.KidsSafeAlgoLocal;
  const AGE_BANDS = ["0-4", "5-8", "9-12", "13-15", "16-17"];

  let settings = null;
  let profiles = [];
  let activeProfileId = "";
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

  async function persistAll(nextSettings, nextProfiles, nextActiveId) {
    settings = nextSettings;
    if (nextProfiles) profiles = nextProfiles;
    if (nextActiveId) activeProfileId = nextActiveId;
    // Sync active profile back into profiles array
    if (activeProfileId && profiles.length > 0) {
      profiles = profiles.map((p) =>
        p.id === activeProfileId
          ? {
              ...p,
              name: settings.childName,
              ageBand: settings.ageBand,
              learningGoals: settings.learningGoals,
              dailyLimitMinutes: settings.dailyLimitMinutes,
            }
          : p
      );
    }
    await chrome.storage.local.set({
      localSettings: settings,
      childProfiles: profiles,
      activeChildProfileId: activeProfileId,
    });
    // Push settings directly to all open YouTube tabs so the page updates instantaneously (<20ms) even while popup is focused
    try {
      const tabs = await chrome.tabs.query({ url: ["https://www.youtube.com/*", "https://m.youtube.com/*"] });
      for (const tab of tabs) {
        if (tab.id) {
          chrome.tabs.sendMessage(tab.id, { type: "KSA_SETTINGS_UPDATED", settings }).catch(() => {});
        }
      }
    } catch {
      // storage.onChanged still serves as fallback
    }
    // Ensure the background worker prioritizes any newly selected language immediately
    if (Array.isArray(settings.languages) && settings.languages.length > 0) {
      chrome.runtime
        .sendMessage({ type: "FETCH_LIVE_CATALOG", force: false, priorityLanguages: settings.languages })
        .catch(() => {});
    }
    render();
  }

  async function saveSettings(patch) {
    await persistAll({ ...settings, ...patch });
  }

  async function switchChildProfile(target, requirePinIfOlder) {
    const currentRank = local.AGE_BAND_RANK[settings.ageBand] || 2;
    const targetRank = local.AGE_BAND_RANK[target.ageBand] || 2;
    if (requirePinIfOlder && targetRank > currentRank && settings.parentPin) {
      const entered = window.prompt(`Enter Parent PIN to switch to ${target.name} (Ages ${target.ageBand}):`);
      if (entered?.trim() !== settings.parentPin) {
        if (entered !== null) showToast("Incorrect Parent PIN", true);
        return;
      }
    }
    const defaults = local.AGE_BAND_DEFAULTS[target.ageBand] || {};
    await persistAll(
      {
        ...settings,
        ...defaults,
        childName: target.name,
        ageBand: target.ageBand,
        learningGoals: target.learningGoals || ["learning", "creativity"],
        dailyLimitMinutes: target.dailyLimitMinutes ?? defaults.dailyLimitMinutes ?? 45,
      },
      profiles,
      target.id
    );
    showToast(`Switched to ${target.name} (${target.ageBand})`);
  }

  function renderProfileChips(containerId, requirePinIfOlder) {
    const host = $(containerId);
    if (!host) return;
    host.innerHTML = "";
    profiles.forEach((p) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = p.id === activeProfileId ? "chip active" : "chip";
      btn.textContent = `${p.name} (${p.ageBand})`;
      btn.addEventListener("click", () => {
        if (p.id !== activeProfileId) switchChildProfile(p, requirePinIfOlder);
      });
      host.appendChild(btn);
    });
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

  function renderRegionChips() {
    const host = $("regionChips");
    if (!host || !Array.isArray(local.REGION_PRESETS)) return;
    host.innerHTML = "";
    const cur = (settings.languages || ["en"]).slice().sort().join(",");
    local.REGION_PRESETS.forEach((r) => {
      const targetSig = r.languages.slice().sort().join(",");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = cur === targetSig ? "chip active" : "chip";
      btn.textContent = r.label;
      btn.addEventListener("click", async () => {
        await saveSettings({ languages: [...r.languages] });
        showToast(`Region set: ${r.label}`);
      });
      host.appendChild(btn);
    });
  }

  function renderLangChips() {
    const host = $("langChips");
    if (!host) return;
    host.innerHTML = "";
    const langs = Array.isArray(settings.languages) && settings.languages.length ? settings.languages : ["en"];
    local.LANGUAGES.forEach((l) => {
      const active = langs.includes(l.id);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = active ? "chip active" : "chip";
      btn.textContent = l.label;
      btn.addEventListener("click", async () => {
        const next = active ? langs.filter((x) => x !== l.id) : [...langs, l.id];
        await saveSettings({ languages: next.length ? next : ["en"] });
        showToast("Languages updated");
      });
      host.appendChild(btn);
    });
  }

  function renderTagList(containerId, items, labelFn, onRemove) {
    const host = $(containerId);
    if (!host) return;
    host.innerHTML = "";
    items.forEach((item, idx) => {
      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = labelFn(item);
      const x = document.createElement("button");
      x.type = "button";
      x.textContent = "×";
      x.addEventListener("click", () => onRemove(idx));
      tag.appendChild(x);
      host.appendChild(tag);
    });
  }

  async function render() {
    const st = await chrome.storage.local.get([
      "localSettings",
      "childProfiles",
      "activeChildProfileId",
      "devicePaused",
      "usageToday",
      "blockedToday",
      "weeklyStats",
    ]);
    settings = st.localSettings || null;
    profiles = Array.isArray(st.childProfiles) ? st.childProfiles : [];
    activeProfileId = st.activeChildProfileId || "";

    if (settings?.enabled && profiles.length === 0) {
      const firstId = "child-1";
      profiles = [
        {
          id: firstId,
          name: settings.childName || "Mia",
          ageBand: settings.ageBand || "5-8",
          learningGoals: settings.learningGoals || ["learning", "creativity"],
          dailyLimitMinutes: settings.dailyLimitMinutes ?? 45,
        },
      ];
      activeProfileId = firstId;
    }

    const remotePaused = Boolean(st.devicePaused);
    const usage = st.usageToday && st.usageToday.date === todayKey() ? st.usageToday.minutes : 0;
    const blocked = st.blockedToday && st.blockedToday.date === todayKey() ? st.blockedToday.count : 0;
    const blockedItems = st.blockedToday && st.blockedToday.date === todayKey() ? st.blockedToday.items || [] : [];

    // 7-day digest aggregation
    const weekly = st.weeklyStats || {};
    let totalMin7 = 0;
    let totalFilt7 = 0;
    for (const day of Object.values(weekly)) {
      totalMin7 += Number(day?.watchMinutes || 0);
      totalFilt7 += Number(day?.filteredCount || 0);
    }
    if ($("digestMinutes")) $("digestMinutes").textContent = `${Math.round(totalMin7)}m`;
    if ($("digestFiltered")) $("digestFiltered").textContent = String(totalFilt7);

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
      renderProfileChips("lockedProfileRow", true);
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

    renderProfileChips("parentProfileChips", false);
    renderAgeChips("ageChips", settings.ageBand, async (band) => {
      const defaults = local.AGE_BAND_DEFAULTS[band] || {};
      await saveSettings({ ageBand: band, ...defaults });
      showToast(`Switched to Ages ${band}`);
    });
    renderGoalChips();
    renderRegionChips();
    renderLangChips();

    $("tglShorts").checked = Boolean(settings.hideShorts);
    $("tglAutoplay").checked = Boolean(settings.disableAutoplay);
    $("tglComments").checked = Boolean(settings.hideComments);
    $("tglEndScreens").checked = settings.hideEndScreens !== false;
    $("tglSafeSidebar").checked = Boolean(settings.safeSidebar);
    $("tglSlop").checked = Boolean(settings.filterAiSlop);
    $("dailyLimitSelect").value = String(settings.dailyLimitMinutes ?? 45);
    $("tglBedtime").checked = Boolean(settings.bedtimeEnabled);
    $("bedtimeStart").value = settings.bedtimeStart || "20:30";
    $("bedtimeEnd").value = settings.bedtimeEnd || "07:00";

    renderTagList(
      "customChannelsList",
      settings.customChannels || [],
      (c) => c.name,
      async (idx) => {
        const next = (settings.customChannels || []).filter((_, i) => i !== idx);
        await saveSettings({ customChannels: next });
        chrome.runtime.sendMessage({ type: "FETCH_LIVE_CATALOG", force: true });
        showToast("Channel removed");
      }
    );

    renderTagList(
      "blockedChannelsList",
      settings.blockedChannels || [],
      (c) => c,
      async (idx) => {
        const next = (settings.blockedChannels || []).filter((_, i) => i !== idx);
        await saveSettings({ blockedChannels: next });
        showToast("Channel unblocked");
      }
    );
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
    const firstId = `child-${Date.now()}`;
    const nextProfiles = [
      {
        id: firstId,
        name: childName,
        ageBand: setupAgeBand,
        learningGoals: ["learning", "creativity"],
        dailyLimitMinutes: defaults.dailyLimitMinutes ?? 45,
      },
    ];
    unlocked = true;
    await persistAll(
      {
        enabled: true,
        childName,
        ageBand: setupAgeBand,
        learningGoals: ["learning", "creativity"],
        languages: ["en"],
        bedtimeEnabled: false,
        bedtimeStart: "20:30",
        bedtimeEnd: "07:00",
        blockedChannels: [],
        customChannels: [],
        paused: false,
        parentPin: pin,
        ...defaults,
      },
      nextProfiles,
      firstId
    );
    showToast("Kids Safe YouTube is now active!");
  });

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
  $("tglEndScreens").addEventListener("change", (e) => saveSettings({ hideEndScreens: e.target.checked }));
  $("tglSafeSidebar").addEventListener("change", (e) => saveSettings({ safeSidebar: e.target.checked }));
  $("tglSlop").addEventListener("change", (e) => saveSettings({ filterAiSlop: e.target.checked }));

  $("dailyLimitSelect").addEventListener("change", async (e) => {
    await saveSettings({ dailyLimitMinutes: Number(e.target.value) });
    showToast("Daily limit updated");
  });

  $("resetTimerBtn").addEventListener("click", async () => {
    await chrome.storage.local.set({ usageToday: { date: todayKey(), minutes: 0 } });
    showToast("Today's timer reset to 0m");
  });

  $("tglBedtime").addEventListener("change", (e) =>
    saveSettings({
      bedtimeEnabled: e.target.checked,
      bedtimeStart: $("bedtimeStart").value || "20:30",
      bedtimeEnd: $("bedtimeEnd").value || "07:00",
    })
  );
  $("bedtimeStart").addEventListener("change", (e) => saveSettings({ bedtimeStart: e.target.value }));
  $("bedtimeEnd").addEventListener("change", (e) => saveSettings({ bedtimeEnd: e.target.value }));

  $("addChildBtn").addEventListener("click", async () => {
    const name = $("newChildName").value.trim();
    const ageBand = $("newChildAge").value;
    if (!name) return showToast("Enter a child's name", true);
    const id = `child-${Date.now()}`;
    const defaults = local.AGE_BAND_DEFAULTS[ageBand] || {};
    const nextProfiles = [
      ...profiles,
      { id, name, ageBand, learningGoals: ["learning", "creativity"], dailyLimitMinutes: defaults.dailyLimitMinutes ?? 45 },
    ];
    $("newChildName").value = "";
    await persistAll(
      { ...settings, ...defaults, childName: name, ageBand, dailyLimitMinutes: defaults.dailyLimitMinutes ?? 45 },
      nextProfiles,
      id
    );
    showToast(`Added ${name} (${ageBand})`);
  });

  $("addCustomChannelBtn").addEventListener("click", () => {
    const input = $("customChannelInput").value.trim();
    if (!input) return;
    showToast("Adding channel feed...");
    chrome.runtime.sendMessage({ type: "RESOLVE_AND_ADD_CHANNEL", input }, (res) => {
      if (res?.ok) {
        $("customChannelInput").value = "";
        showToast(`Added ${res.channel.name} (${res.count} total videos)`);
        render();
      } else {
        showToast(res?.error || "Could not add channel", true);
      }
    });
  });

  $("blockChannelBtn").addEventListener("click", async () => {
    const ch = $("blockChannelInput").value.trim();
    if (!ch) return;
    const next = Array.from(new Set([...(settings.blockedChannels || []), ch]));
    $("blockChannelInput").value = "";
    await saveSettings({ blockedChannels: next });
    showToast(`Blocked "${ch}"`);
  });

  $("testTitleBtn").addEventListener("click", () => {
    const title = $("testTitleInput").value.trim();
    if (!title) return;
    const res = local.classifyVideoLocal({
      title,
      ageBand: settings.ageBand,
      filterAiSlop: settings.filterAiSlop,
      blockedChannels: settings.blockedChannels,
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
