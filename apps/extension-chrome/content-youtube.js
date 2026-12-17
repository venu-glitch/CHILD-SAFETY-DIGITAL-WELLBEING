(() => {
  const local = window.KidsSafeAlgoLocal;
  if (!local) return;

  const SHORTS_SELECTORS = [
    "ytd-reel-shelf-renderer",
    "ytd-rich-shelf-renderer[is-shorts]",
    'a[title="Shorts"]',
    'ytd-guide-entry-renderer a[href^="/shorts"]',
    'ytd-mini-guide-entry-renderer a[href^="/shorts"]',
    "ytm-reel-shelf-renderer",
    'grid-shelf-view-model:has(a[href^="/shorts"])',
  ];

  const END_SCREEN_SELECTORS = [
    ".ytp-ce-element",
    ".ytp-endscreen-content",
    ".ytp-autonav-endscreen-upnext-container",
    ".ytp-suggestion-set",
  ];

  const CARD_SELECTORS = [
    "ytd-rich-item-renderer",
    "ytd-compact-video-renderer",
    "ytd-video-renderer",
    "ytd-grid-video-renderer",
    "yt-lockup-view-model",
    "ytm-compact-video-renderer",
    "ytm-video-with-context-renderer",
  ];

  const DEFAULT_SETTINGS = {
    enabled: false,
    childName: "My Child",
    ageBand: "5-8",
    learningGoals: ["learning", "creativity"],
    languages: ["en"],
    hideShorts: true,
    disableAutoplay: true,
    hideComments: true,
    hideEndScreens: true,
    safeSidebar: true,
    filterAiSlop: true,
    dailyLimitMinutes: 45,
    bedtimeEnabled: false,
    bedtimeStart: "20:30",
    bedtimeEnd: "07:00",
    blockedChannels: [],
    customChannels: [],
    paused: false,
    parentPin: "",
  };

  let currentSettings = { ...DEFAULT_SETTINGS };
  let remotePaused = false;
  let usageToday = { date: todayKey(), minutes: 0 };
  let liveCatalog = [];
  let catalogStreaming = false;
  let catalogRefreshRequested = false;
  let activeHomePillar = "all";
  let activeHomeLang = "selected";
  let activeHomeSort = "goals";
  let activeHomeQuery = "";
  let activeGoalsOnly = false;
  let homeVisibleCount = 24;
  let shuffleOffset = 0;
  let pageBlockedCount = 0;
  let lastCheckedWatchUrl = "";
  let lastCheckedSearchUrl = "";
  let unlockedUrls = new Set();
  let bedtimeOverriddenToday = "";
  let dailyLimitOverriddenToday = "";
  let scanScheduled = false;

  function todayKey() {
    return new Date().toISOString().slice(0, 10);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function pauseActiveVideo() {
    document.querySelectorAll("video").forEach((v) => {
      try {
        v.pause();
      } catch {
        // ignore
      }
    });
  }

  function removeOverlay() {
    const existing = document.getElementById("ksa-calm-overlay");
    if (existing) existing.remove();
  }

  function getEligibleLiveVideos(pillarOverride, goalsOnlyOverride) {
    const selectedLangs =
      Array.isArray(currentSettings.languages) && currentSettings.languages.length > 0
        ? currentSettings.languages
        : ["en"];
    const langs =
      activeHomeLang === "all"
        ? null
        : activeHomeLang === "selected"
          ? selectedLangs
          : [activeHomeLang];

    return local.rankSafeFeed(liveCatalog, {
      ageBand: currentSettings.ageBand,
      learningGoals: currentSettings.learningGoals,
      languages: langs,
      pillar: pillarOverride !== undefined ? pillarOverride : activeHomePillar,
      goalsOnly: goalsOnlyOverride !== undefined ? goalsOnlyOverride : activeGoalsOnly,
      sort: activeHomeSort,
      query: activeHomeQuery,
      filterAiSlop: currentSettings.filterAiSlop,
      blockedChannels: currentSettings.blockedChannels,
      shuffleOffset,
      fallbackToStarter: true,
    });
  }

  function showFriendlyOverlay({
    title,
    detail,
    alternatives = [],
    allowPinUnlock = false,
    onPinUnlock = null,
    offlinePrompt = "",
  }) {
    removeOverlay();
    pauseActiveVideo();

    const altCards = alternatives
      .map((entry) => {
        const it = entry.item || entry;
        const vid = it.videoId || it.youtube_embed_id;
        const href = vid
          ? `https://www.youtube.com/watch?v=${encodeURIComponent(vid)}`
          : it.searchQuery
            ? `https://www.youtube.com/results?search_query=${encodeURIComponent(it.searchQuery)}`
            : "https://www.youtube.com/";
        const thumb = vid ? `https://i.ytimg.com/vi/${encodeURIComponent(vid)}/hqdefault.jpg` : "";
        const badge = it.skillBadge || it.skill_badge || "Positive Pick";
        return `
          <a href="${href}" style="display:flex;align-items:center;gap:10px;text-align:left;padding:8px 10px;border-radius:12px;border:1px solid #d5e6dc;background:#f6fbf8;color:#143026;text-decoration:none;margin-bottom:8px;">
            ${thumb ? `<img src="${thumb}" alt="" style="width:84px;height:48px;object-fit:cover;border-radius:8px;flex-shrink:0;" />` : ""}
            <div style="min-width:0;">
              <div style="font-weight:700;font-size:13px;margin-bottom:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(it.title)}</div>
              <div style="font-size:11px;color:#4e6b5c;">${escapeHtml(it.channel)} · <strong style="color:#0f7a53;">${escapeHtml(badge)}</strong></div>
            </div>
          </a>`;
      })
      .join("");

    const promptHtml = offlinePrompt
      ? `<div style="margin:12px 0 14px;padding:10px 12px;border-radius:10px;background:#eef8f2;color:#0f5f42;font-size:13px;font-weight:500;">Try off-screen: ${escapeHtml(offlinePrompt)}</div>`
      : "";

    const pinHtml =
      allowPinUnlock && currentSettings.parentPin
        ? `<button id="ksa-pin-unlock" style="margin-left:8px;padding:10px 14px;border-radius:10px;border:1px solid #cbd9d1;background:#fff;color:#143026;font-weight:600;cursor:pointer;font-size:13px;">Parent PIN Unlock</button>`
        : "";

    const overlay = document.createElement("div");
    overlay.id = "ksa-calm-overlay";
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:2147483640;background:rgba(242,248,245,0.98);color:#143026;display:flex;align-items:center;justify-content:center;font-family:system-ui,-apple-system,sans-serif;padding:20px;";
    overlay.innerHTML = `
      <div style="max-width:500px;width:100%;background:#ffffff;border:1px solid #d5e6dc;border-radius:20px;padding:26px;text-align:center;box-shadow:0 16px 40px rgba(20,48,38,0.12);">
        <div style="display:inline-block;padding:4px 10px;border-radius:999px;background:#e6f6ee;color:#0f7a53;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;margin-bottom:10px;">
          Kids Safe ALGO · Ages ${escapeHtml(currentSettings.ageBand)}
        </div>
        <h2 style="margin:0 0 8px;color:#143026;font-size:21px;line-height:1.3;">${escapeHtml(title)}</h2>
        <p style="color:#4e6b5c;font-size:14px;line-height:1.5;margin:0 0 16px;">${escapeHtml(detail)}</p>
        ${altCards ? `<div style="margin-bottom:12px;">${altCards}</div>` : ""}
        ${promptHtml}
        <div style="display:flex;justify-content:center;flex-wrap:wrap;gap:8px;margin-top:8px;">
          <button id="ksa-go-home" style="padding:10px 18px;border-radius:10px;border:0;background:#0f7a53;color:#fff;font-weight:700;cursor:pointer;font-size:13px;">
            Back to Safe Home
          </button>
          ${pinHtml}
        </div>
      </div>`;

    document.body.appendChild(overlay);

    document.getElementById("ksa-go-home")?.addEventListener("click", () => {
      window.location.href = "https://www.youtube.com/";
    });

    document.getElementById("ksa-pin-unlock")?.addEventListener("click", () => {
      const entered = window.prompt("Enter Parent PIN to unlock:");
      if (entered && entered.trim() === currentSettings.parentPin) {
        if (typeof onPinUnlock === "function") {
          onPinUnlock();
        } else {
          unlockedUrls.add(window.location.href);
        }
        removeOverlay();
        const v = document.querySelector("video");
        if (v) v.play().catch(() => {});
      } else if (entered !== null) {
        window.alert("Incorrect Parent PIN.");
      }
    });
  }

  function injectPositiveDiscoveryBar() {
    const isHome = window.location.pathname === "/" || window.location.pathname === "";
    const existing = document.getElementById("ksa-positive-bar");
    if (!isHome) {
      if (existing) existing.remove();
      return;
    }

    document.querySelectorAll("ytd-feed-nudge-renderer").forEach((el) => {
      el.style.display = "none";
    });

    const remaining = Math.max(0, (currentSettings.dailyLimitMinutes || 45) - Math.floor(usageToday.minutes || 0));
    const goals = currentSettings.learningGoals || ["learning", "coding", "chess"];
    const langs = currentSettings.languages || ["en"];
    const allEligible = getEligibleLiveVideos("all", false);
    const totalAllEligible = allEligible.length;
    const eligible = !activeGoalsOnly && activeHomePillar === "all" ? allEligible : getEligibleLiveVideos();
    const topIds = eligible.slice(0, 3).map((v) => v.videoId).join(",");
    const sig = `${currentSettings.childName}|${currentSettings.ageBand}|${goals.slice().sort().join(",")}|${langs.join(",")}|${remaining}|${currentSettings.dailyLimitMinutes}|${activeHomePillar}|${activeGoalsOnly}|${activeHomeLang}|${activeHomeSort}|${activeHomeQuery}|${homeVisibleCount}|${shuffleOffset}|${eligible.length}|${totalAllEligible}|${liveCatalog.length}|${catalogStreaming}|${topIds}`;

    if (existing && existing.dataset.ksaSig === sig) {
      return;
    }

    const host =
      document.querySelector("ytd-browse[page-subtype='home'] #primary") ||
      document.querySelector("#contents.ytd-rich-grid-renderer")?.parentElement ||
      document.querySelector("ytd-browse[page-subtype='home']");
    if (!host) return;

    const bar = existing || document.createElement("div");
    bar.id = "ksa-positive-bar";
    bar.dataset.ksaSig = sig;
    bar.style.cssText =
      "margin:14px 24px 20px;padding:18px 20px;border-radius:18px;background:linear-gradient(135deg,#eef9f3 0%,#f8fcfa 100%);border:1px solid #cce6d8;font-family:system-ui,-apple-system,sans-serif;";

    const pillarCounts = {};
    for (const item of allEligible) {
      pillarCounts[item.pillar] = (pillarCounts[item.pillar] || 0) + 1;
    }

    const goalCount = allEligible.filter((it) => goals.includes(it.pillar)).length;
    const pillarButtons = [
      { id: "all", label: `All Safe Videos (${totalAllEligible})`, isActive: !activeGoalsOnly && activeHomePillar === "all" },
      { id: "__goals__", label: `My Goals (${goalCount})`, isActive: activeGoalsOnly },
      ...local.POSITIVE_PILLARS.map((p) => ({
        id: p.id,
        label: pillarCounts[p.id] ? `${p.label} (${pillarCounts[p.id]})` : p.label,
        isActive: !activeGoalsOnly && activeHomePillar === p.id,
      })),
    ]
      .map((p) => {
        const active = p.isActive;
        return `<button type="button" data-ksa-pillar="${p.id}" style="padding:6px 12px;border-radius:999px;font-size:12px;font-weight:600;cursor:pointer;border:1px solid ${active ? "#0f7a53" : "#cde0d6"};background:${active ? "#0f7a53" : "#ffffff"};color:${active ? "#ffffff" : "#143026"};">${escapeHtml(p.label)}</button>`;
      })
      .join("");

    const langOptions = [
      { id: "selected", label: `My Languages (${langs.map((l) => l.toUpperCase()).join(", ")})` },
      { id: "all", label: "All Global Languages (10)" },
      ...local.LANGUAGES.map((l) => ({ id: l.id, label: l.label })),
    ]
      .map(
        (opt) =>
          `<option value="${escapeHtml(opt.id)}" ${activeHomeLang === opt.id ? "selected" : ""}>${escapeHtml(opt.label)}</option>`
      )
      .join("");

    const visibleItems = eligible.slice(0, homeVisibleCount);
    const cardsHtml = visibleItems
      .map((it) => {
        const vid = it.videoId;
        const href = vid
          ? `https://www.youtube.com/watch?v=${encodeURIComponent(vid)}`
          : `https://www.youtube.com/results?search_query=${encodeURIComponent(it.searchQuery || it.title)}`;
        const thumb = vid ? `https://i.ytimg.com/vi/${encodeURIComponent(vid)}/hqdefault.jpg` : "";
        const isGoal = goals.includes(it.pillar);
        return `
          <a href="${href}" style="display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;border-radius:14px;border:1px solid ${isGoal ? "#9bd6ba" : "#d7e7df"};background:#ffffff;color:#143026;text-decoration:none;box-shadow:0 2px 8px rgba(20,48,38,0.05);">
            <div>
              ${thumb ? `<div style="position:relative;aspect-ratio:16/9;background:#e6f6ee;overflow:hidden;"><img src="${thumb}" loading="lazy" alt="${escapeHtml(it.title)}" style="width:100%;height:100%;object-fit:cover;display:block;" /><span style="position:absolute;top:8px;left:8px;font-size:11px;font-weight:700;padding:3px 8px;border-radius:999px;background:rgba(15,122,83,0.92);color:#ffffff;">${escapeHtml(it.skillBadge || "Safe Pick")}</span>${isGoal ? `<span style="position:absolute;top:8px;right:8px;font-size:10px;font-weight:800;padding:3px 7px;border-radius:999px;background:#fef3c7;color:#92400e;">★ Goal</span>` : ""}</div>` : ""}
              <div style="padding:10px 12px 12px;">
                <div style="font-weight:700;font-size:13px;line-height:1.35;margin-bottom:4px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${escapeHtml(it.title)}</div>
                <div style="font-size:12px;color:#527061;">${escapeHtml(it.channel)}</div>
              </div>
            </div>
          </a>`;
      })
      .join("");

    const limitLabel = currentSettings.dailyLimitMinutes > 0 ? `${remaining}m left today` : "No daily limit";
    const remainingMore = Math.max(0, eligible.length - visibleItems.length);

    bar.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <span style="font-size:15px;font-weight:800;color:#0f7a53;">Kids Safe ALGO</span>
          <span style="font-size:13px;color:#4e6b5c;">${escapeHtml(currentSettings.childName)} · Ages ${escapeHtml(currentSettings.ageBand)}</span>
          <span id="ksa-time-pill" style="font-size:12px;font-weight:700;padding:3px 10px;border-radius:999px;background:#ffffff;border:1px solid #cce6d8;color:#0f5f42;">${escapeHtml(limitLabel)}</span>
          ${catalogStreaming ? `<span style="font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;background:#fef3c7;color:#92400e;">Syncing fresh feeds…</span>` : ""}
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <input type="text" id="ksa-quick-filter" value="${escapeHtml(activeHomeQuery)}" placeholder="Filter: chess, coding, space..." style="padding:6px 11px;border-radius:999px;border:1px solid #cde0d6;background:#ffffff;color:#143026;font-size:12px;width:185px;outline:none;" />
          <select id="ksa-lang-select" style="padding:6px 10px;border-radius:999px;border:1px solid #cde0d6;background:#ffffff;color:#143026;font-size:12px;font-weight:600;cursor:pointer;">${langOptions}</select>
          <select id="ksa-sort-select" style="padding:6px 10px;border-radius:999px;border:1px solid #cde0d6;background:#ffffff;color:#143026;font-size:12px;font-weight:600;cursor:pointer;">
            <option value="goals" ${activeHomeSort === "goals" ? "selected" : ""}>Goal Picks</option>
            <option value="newest" ${activeHomeSort === "newest" ? "selected" : ""}>Newest First</option>
          </select>
          <button type="button" id="ksa-shuffle-btn" style="padding:6px 12px;border-radius:999px;font-size:12px;font-weight:700;cursor:pointer;border:1px solid #cde0d6;background:#ffffff;color:#0f7a53;">Shuffle</button>
          <button type="button" id="ksa-refresh-btn" style="padding:6px 12px;border-radius:999px;font-size:12px;font-weight:700;cursor:pointer;border:1px solid #cde0d6;background:#ffffff;color:#143026;">Refresh</button>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:14px;">
        ${pillarButtons}
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:14px;">
        ${
          cardsHtml ||
          `<div style="grid-column:1/-1;padding:20px;border-radius:14px;background:#ffffff;border:1px dashed #9bd6ba;text-align:center;color:#4e6b5c;font-size:13px;">
            No videos in this category for the selected language yet.
            <div style="margin-top:10px;display:flex;justify-content:center;gap:8px;flex-wrap:wrap;">
              <button type="button" id="ksa-reset-pillar-btn" style="padding:7px 14px;border-radius:999px;border:0;background:#0f7a53;color:#fff;font-weight:700;font-size:12px;cursor:pointer;">Show All Safe Videos</button>
              <button type="button" id="ksa-refresh-empty-btn" style="padding:7px 14px;border-radius:999px;border:1px solid #cde0d6;background:#fff;color:#143026;font-weight:700;font-size:12px;cursor:pointer;">Refresh Feeds Now</button>
            </div>
          </div>`
        }
      </div>
      ${
        remainingMore > 0
          ? `<div style="text-align:center;margin-top:16px;"><button type="button" id="ksa-load-more-btn" style="padding:10px 22px;border-radius:999px;border:0;background:#0f7a53;color:#ffffff;font-weight:700;font-size:13px;cursor:pointer;">Load More Videos (${remainingMore} more available)</button></div>`
          : ""
      }`;

    if (!existing) {
      host.prepend(bar);
    }

    bar.querySelectorAll("[data-ksa-pillar]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = btn.getAttribute("data-ksa-pillar") || "all";
        if (val === "__goals__") {
          activeGoalsOnly = true;
          activeHomePillar = "all";
        } else {
          activeGoalsOnly = false;
          activeHomePillar = val;
        }
        homeVisibleCount = 24;
        scheduleScan();
      });
    });

    bar.querySelector("#ksa-load-more-btn")?.addEventListener("click", () => {
      homeVisibleCount += 24;
      scheduleScan();
    });

    bar.querySelector("#ksa-shuffle-btn")?.addEventListener("click", () => {
      shuffleOffset += 12;
      scheduleScan();
    });

    const triggerRefresh = () => {
      chrome.runtime.sendMessage({ type: "FETCH_LIVE_CATALOG", force: true }, (res) => {
        void chrome.runtime.lastError;
        if (res?.catalog?.length) {
          liveCatalog = res.catalog;
          scheduleScan();
        }
      });
    };

    bar.querySelector("#ksa-lang-select")?.addEventListener("change", (e) => {
      activeHomeLang = e.target.value || "selected";
      homeVisibleCount = 24;
      scheduleScan();
    });

    bar.querySelector("#ksa-sort-select")?.addEventListener("change", (e) => {
      activeHomeSort = e.target.value || "goals";
      homeVisibleCount = 24;
      scheduleScan();
    });

    const quickInput = bar.querySelector("#ksa-quick-filter");
    if (quickInput) {
      quickInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          activeHomeQuery = quickInput.value || "";
          homeVisibleCount = 24;
          scheduleScan();
        }
      });
      quickInput.addEventListener("change", () => {
        activeHomeQuery = quickInput.value || "";
        homeVisibleCount = 24;
        scheduleScan();
      });
    }

    bar.querySelector("#ksa-refresh-btn")?.addEventListener("click", triggerRefresh);
    bar.querySelector("#ksa-refresh-empty-btn")?.addEventListener("click", triggerRefresh);
    bar.querySelector("#ksa-reset-pillar-btn")?.addEventListener("click", () => {
      activeHomePillar = "all";
      activeHomeQuery = "";
      activeHomeLang = "all";
      homeVisibleCount = 24;
      scheduleScan();
    });
  }

  function injectSafeSidebar() {
    const isWatch = window.location.pathname.startsWith("/watch");
    const existing = document.getElementById("ksa-safe-sidebar");
    const related = document.querySelector("#secondary #related, ytd-watch-next-secondary-results-renderer");
    if (!isWatch || !currentSettings.safeSidebar) {
      if (existing) existing.remove();
      if (related) related.style.display = "";
      return;
    }

    if (related) related.style.display = "none";
    const secondary = document.querySelector("#secondary-inner") || document.querySelector("#secondary");
    if (!secondary) return;

    const picks = getEligibleLiveVideos("all").slice(0, 8);
    const sig = `${currentSettings.ageBand}|${picks.map((p) => p.videoId).join(",")}`;
    if (existing && existing.dataset.ksaSig === sig) return;

    const box = existing || document.createElement("div");
    box.id = "ksa-safe-sidebar";
    box.dataset.ksaSig = sig;
    box.style.cssText =
      "padding:12px;border-radius:14px;background:#f4faf6;border:1px solid #cce6d8;font-family:system-ui,sans-serif;margin-bottom:14px;";

    const rows = picks
      .map((it) => {
        const href = `https://www.youtube.com/watch?v=${encodeURIComponent(it.videoId)}`;
        const thumb = `https://i.ytimg.com/vi/${encodeURIComponent(it.videoId)}/hqdefault.jpg`;
        return `
          <a href="${href}" style="display:flex;gap:10px;text-decoration:none;color:#143026;padding:6px;border-radius:10px;background:#ffffff;border:1px solid #dcebe2;margin-bottom:8px;">
            <img src="${thumb}" loading="lazy" alt="" style="width:112px;height:63px;object-fit:cover;border-radius:8px;flex-shrink:0;" />
            <div style="min-width:0;">
              <div style="font-size:12px;font-weight:700;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin-bottom:3px;">${escapeHtml(it.title)}</div>
              <div style="font-size:11px;color:#527061;">${escapeHtml(it.channel)}</div>
            </div>
          </a>`;
      })
      .join("");

    box.innerHTML = `
      <div style="font-size:12px;font-weight:800;color:#0f7a53;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:8px;">
        Kids Safe ALGO · Safe Up Next
      </div>
      ${rows}`;

    if (!existing) secondary.prepend(box);
  }

  function injectWatchChannelActions() {
    if (!window.location.pathname.startsWith("/watch")) {
      const old = document.getElementById("ksa-channel-actions");
      if (old) old.remove();
      return;
    }
    const owner = document.querySelector("ytd-watch-metadata #top-row") || document.querySelector("#above-the-fold #owner");
    const channelLink = document.querySelector("ytd-video-owner-renderer ytd-channel-name a, #owner #channel-name a");
    if (!owner || !channelLink) return;

    const channelName = channelLink.textContent?.trim();
    const channelHref = channelLink.getAttribute("href") || "";
    if (!channelName) return;

    const existing = document.getElementById("ksa-channel-actions");
    if (existing && existing.dataset.ksaChannel === channelName) return;

    const strip = existing || document.createElement("div");
    strip.id = "ksa-channel-actions";
    strip.dataset.ksaChannel = channelName;
    strip.style.cssText =
      "display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0;padding:8px 12px;border-radius:10px;background:#f4faf6;border:1px solid #cce6d8;font-family:system-ui,sans-serif;font-size:12px;";
    strip.innerHTML = `
      <span style="font-weight:700;color:#0f7a53;">Parent Channel Controls:</span>
      <button type="button" id="ksa-add-ch-btn" style="padding:4px 10px;border-radius:999px;border:1px solid #0f7a53;background:#ffffff;color:#0f7a53;font-weight:700;font-size:11px;cursor:pointer;">+ Add "${escapeHtml(channelName)}" to Safe Home</button>
      <button type="button" id="ksa-block-ch-btn" style="padding:4px 10px;border-radius:999px;border:1px solid #fca5a5;background:#fee2e2;color:#b91c1c;font-weight:700;font-size:11px;cursor:pointer;">Block Channel</button>`;

    if (!existing) owner.insertAdjacentElement("afterend", strip);

    strip.querySelector("#ksa-add-ch-btn")?.addEventListener("click", () => {
      if (currentSettings.parentPin) {
        const entered = window.prompt("Enter Parent PIN to add this channel to Safe Home:");
        if (entered?.trim() !== currentSettings.parentPin) return;
      }
      const inputUrl = channelHref.startsWith("http") ? channelHref : `https://www.youtube.com${channelHref}`;
      chrome.runtime.sendMessage({ type: "RESOLVE_AND_ADD_CHANNEL", input: inputUrl }, (res) => {
        if (res?.ok) {
          window.alert(`Added "${res.channel.name}" to your Safe Home feed!`);
        } else {
          window.alert(res?.error || "Could not add channel.");
        }
      });
    });

    strip.querySelector("#ksa-block-ch-btn")?.addEventListener("click", () => {
      if (currentSettings.parentPin) {
        const entered = window.prompt(`Enter Parent PIN to block "${channelName}":`);
        if (entered?.trim() !== currentSettings.parentPin) return;
      }
      const nextBlocked = Array.from(new Set([...(currentSettings.blockedChannels || []), channelName]));
      chrome.storage.local.set({ localSettings: { ...currentSettings, blockedChannels: nextBlocked } }, () => {
        window.location.href = "https://www.youtube.com/";
      });
    });
  }

  function hideElements(selectors, hide) {
    for (const sel of selectors) {
      document.querySelectorAll(sel).forEach((el) => {
        el.style.display = hide ? "none" : "";
      });
    }
  }

  function updatePageFilterBadge() {
    const existing = document.getElementById("ksa-page-filter-badge");
    if (pageBlockedCount <= 0 || window.location.pathname === "/") {
      if (existing) existing.remove();
      return;
    }
    const badge = existing || document.createElement("div");
    badge.id = "ksa-page-filter-badge";
    badge.style.cssText =
      "position:fixed;bottom:16px;right:16px;z-index:2147483630;padding:8px 14px;border-radius:999px;background:#0f7a53;color:#ffffff;font-family:system-ui,sans-serif;font-size:12px;font-weight:700;box-shadow:0 6px 18px rgba(15,122,83,0.28);";
    badge.textContent = `Kids Safe ALGO · Filtered ${pageBlockedCount} video${pageBlockedCount === 1 ? "" : "s"} on this page`;
    if (!existing) document.body.appendChild(badge);
  }

  function guardSearchPage() {
    if (!window.location.pathname.startsWith("/results")) return false;
    if (unlockedUrls.has(window.location.href)) return false;
    if (lastCheckedSearchUrl === window.location.href) return false;

    const q = new URLSearchParams(window.location.search).get("search_query") || "";
    if (!q.trim()) return false;
    lastCheckedSearchUrl = window.location.href;

    const verdict = local.checkSearchQueryLocal(q, currentSettings.ageBand, currentSettings.filterAiSlop);
    if (verdict.severity === "block" || verdict.severity === "age_restricted") {
      const alts = local.getPositiveAlternatives(currentSettings.ageBand, currentSettings.learningGoals, 3, liveCatalog, {
        languages: currentSettings.languages,
        blockedChannels: currentSettings.blockedChannels,
      });
      chrome.runtime.sendMessage(
        {
          type: "INCREMENT_BLOCKED",
          count: 1,
          items: [{ title: `Search: ${q.slice(0, 60)}`, reason: verdict.risks?.[0] || "search_guard" }],
        },
        () => {
          void chrome.runtime.lastError;
        }
      );
      showFriendlyOverlay({
        title: "Let's Search Something Better",
        detail: verdict.friendlyMessage || "That search isn't part of your calm viewing choices. Try one of these fun picks instead!",
        alternatives: alts,
        allowPinUnlock: true,
        offlinePrompt: alts[0]?.offlinePrompt || "Try searching for science, drawing, or animals!",
      });
      return true;
    }
    return false;
  }

  function filterFeedAndSidebarCards() {
    const newlyBlockedItems = [];
    const blockedSig = (currentSettings.blockedChannels || []).join(",");
    for (const sel of CARD_SELECTORS) {
      document.querySelectorAll(sel).forEach((card) => {
        if (card.closest("#ksa-positive-bar") || card.closest("#ksa-safe-sidebar")) return;
        if (
          card.dataset.ksaAge === currentSettings.ageBand &&
          card.dataset.ksaSlop === String(currentSettings.filterAiSlop) &&
          card.dataset.ksaBlocked === blockedSig
        ) {
          return;
        }
        card.dataset.ksaAge = currentSettings.ageBand;
        card.dataset.ksaSlop = String(currentSettings.filterAiSlop);
        card.dataset.ksaBlocked = blockedSig;

        const titleEl = card.querySelector(
          "#video-title, h3 a, h3, .yt-lockup-metadata-view-model-wiz__title, .media-item-headline"
        );
        const channelEl = card.querySelector("ytd-channel-name, #channel-name, .ytd-channel-name");
        const title = (titleEl?.textContent || titleEl?.getAttribute("aria-label") || card.textContent || "").trim().slice(0, 140);
        const channel = (channelEl?.textContent || "").trim().slice(0, 80);
        if (!title) return;

        const hasShortsLink = Boolean(card.querySelector('a[href^="/shorts/"]'));
        if (currentSettings.hideShorts && hasShortsLink) {
          card.style.display = "none";
          newlyBlockedItems.push({ title: title.slice(0, 70), reason: "Shorts hidden" });
          return;
        }

        const verdict = local.classifyVideoLocal({
          title,
          channel,
          ageBand: currentSettings.ageBand,
          filterAiSlop: currentSettings.filterAiSlop,
          blockedChannels: currentSettings.blockedChannels,
        });

        if (verdict.severity === "block" || verdict.severity === "age_restricted") {
          card.style.display = "none";
          newlyBlockedItems.push({
            title: title.slice(0, 70),
            reason: verdict.risks?.[0] || verdict.severity,
          });
        } else {
          card.style.display = "";
        }
      });
    }

    if (newlyBlockedItems.length > 0) {
      pageBlockedCount += newlyBlockedItems.length;
      updatePageFilterBadge();
      chrome.runtime.sendMessage(
        { type: "INCREMENT_BLOCKED", count: newlyBlockedItems.length, items: newlyBlockedItems.slice(0, 5) },
        () => {
          void chrome.runtime.lastError;
        }
      );
    }
  }

  function inspectCurrentWatchPage() {
    if (!window.location.pathname.startsWith("/watch")) return;
    if (unlockedUrls.has(window.location.href)) return;

    const titleEl = document.querySelector("h1.ytd-watch-metadata yt-formatted-string, h1.title yt-formatted-string, h1.title");
    const channelEl = document.querySelector("ytd-video-owner-renderer ytd-channel-name a, #owner #channel-name a");
    const title = titleEl?.textContent?.trim();
    const channel = channelEl?.textContent?.trim() || "";
    if (!title) return;

    const key = `${window.location.href}|${title}|${currentSettings.ageBand}|${(currentSettings.blockedChannels || []).join(",")}`;
    if (lastCheckedWatchUrl === key) return;
    lastCheckedWatchUrl = key;

    const verdict = local.classifyVideoLocal({
      title,
      channel,
      ageBand: currentSettings.ageBand,
      filterAiSlop: currentSettings.filterAiSlop,
      blockedChannels: currentSettings.blockedChannels,
    });

    if (verdict.severity === "block" || verdict.severity === "age_restricted") {
      const alts = local.getPositiveAlternatives(currentSettings.ageBand, currentSettings.learningGoals, 3, liveCatalog, {
        languages: currentSettings.languages,
        blockedChannels: currentSettings.blockedChannels,
      });
      chrome.runtime.sendMessage(
        {
          type: "INCREMENT_BLOCKED",
          count: 1,
          items: [{ title: title.slice(0, 70), reason: verdict.risks?.[0] || verdict.severity }],
        },
        () => {
          void chrome.runtime.lastError;
        }
      );
      showFriendlyOverlay({
        title: "Let's Pick Something Better",
        detail: verdict.friendlyMessage || "This video isn't part of your viewing choices. Here's something else you might enjoy:",
        alternatives: alts,
        allowPinUnlock: true,
        offlinePrompt: alts[0]?.offlinePrompt || "",
      });
    }
  }

  function applyProtection() {
    if (!currentSettings.enabled && !remotePaused) {
      removeOverlay();
      document.getElementById("ksa-positive-bar")?.remove();
      document.getElementById("ksa-safe-sidebar")?.remove();
      document.getElementById("ksa-channel-actions")?.remove();
      document.getElementById("ksa-page-filter-badge")?.remove();
      hideElements(SHORTS_SELECTORS, false);
      hideElements(["#comments", "ytd-comments", "ytm-comment-section-header-renderer"], false);
      hideElements(END_SCREEN_SELECTORS, false);
      const related = document.querySelector("#secondary #related, ytd-watch-next-secondary-results-renderer");
      if (related) related.style.display = "";
      return;
    }

    // 1. Remote or local instant pause
    if (currentSettings.paused || remotePaused) {
      showFriendlyOverlay({
        title: "Screen Time Paused",
        detail: "Your parent paused YouTube for a quick break. Check back in a bit!",
        offlinePrompt: "Grab a glass of water, stretch, or draw something fun!",
      });
      return;
    }

    // 2. Bedtime schedule
    if (
      bedtimeOverriddenToday !== todayKey() &&
      local.isBedtimeNow(currentSettings.bedtimeEnabled, currentSettings.bedtimeStart, currentSettings.bedtimeEnd)
    ) {
      showFriendlyOverlay({
        title: "Bedtime Mode — See You Tomorrow!",
        detail: `YouTube is resting from ${currentSettings.bedtimeStart || "20:30"} to ${currentSettings.bedtimeEnd || "07:00"} so ${currentSettings.childName} gets great sleep.`,
        offlinePrompt: "Read a story, listen to calm music, or get ready for bed!",
        allowPinUnlock: true,
        onPinUnlock: () => {
          bedtimeOverriddenToday = todayKey();
        },
      });
      return;
    }

    // 3. Daily time limit reached
    if (
      dailyLimitOverriddenToday !== todayKey() &&
      currentSettings.dailyLimitMinutes > 0 &&
      usageToday.minutes >= currentSettings.dailyLimitMinutes
    ) {
      showFriendlyOverlay({
        title: "Screen Time Complete for Today!",
        detail: `Great job today, ${currentSettings.childName}! You used your ${currentSettings.dailyLimitMinutes}-minute daily YouTube time.`,
        offlinePrompt: "Try building, drawing, reading, or playing outside until tomorrow!",
        allowPinUnlock: true,
        onPinUnlock: () => {
          dailyLimitOverriddenToday = todayKey();
        },
      });
      return;
    }

    // 4. Zero-flash Search Guard
    if (guardSearchPage()) return;

    // 5. Shorts blocking
    hideElements(SHORTS_SELECTORS, Boolean(currentSettings.hideShorts));
    if (currentSettings.hideShorts && window.location.pathname.startsWith("/shorts/")) {
      const alts = local.getPositiveAlternatives(currentSettings.ageBand, currentSettings.learningGoals, 3, liveCatalog, {
        languages: currentSettings.languages,
        blockedChannels: currentSettings.blockedChannels,
      });
      showFriendlyOverlay({
        title: "Shorts Are Paused in Calm Mode",
        detail: "Short-form endless feeds are turned off so viewing stays calm. Try one of these instead:",
        alternatives: alts,
        offlinePrompt: alts[0]?.offlinePrompt || "",
      });
      return;
    }

    // 6. Disable autoplay, hide comments & end-screen rabbit holes
    if (currentSettings.disableAutoplay) {
      const toggle = document.querySelector(".ytp-autonav-toggle-button[aria-checked='true']");
      if (toggle) toggle.click();
    }
    hideElements(["#comments", "ytd-comments", "ytm-comment-section-header-renderer"], Boolean(currentSettings.hideComments));
    hideElements(END_SCREEN_SELECTORS, Boolean(currentSettings.hideEndScreens));

    // 7. Positive Discovery Home, Safe Up Next Sidebar, Channel Controls, Card & Watch Filtering
    injectPositiveDiscoveryBar();
    injectSafeSidebar();
    injectWatchChannelActions();
    filterFeedAndSidebarCards();
    inspectCurrentWatchPage();
  }

  function scheduleScan() {
    if (scanScheduled) return;
    scanScheduled = true;
    requestAnimationFrame(() => {
      scanScheduled = false;
      applyProtection();
    });
  }

  function loadAndApply(immediate = false) {
    chrome.storage.local.get(["localSettings", "devicePaused", "usageToday", "liveCatalog", "liveCatalogVersion"], (data) => {
      currentSettings = { ...DEFAULT_SETTINGS, ...(data.localSettings || {}) };
      remotePaused = Boolean(data.devicePaused);
      const u = data.usageToday;
      usageToday = u && u.date === todayKey() ? u : { date: todayKey(), minutes: 0 };
      if (Array.isArray(data.liveCatalog) && data.liveCatalog.length > 0) {
        liveCatalog = data.liveCatalog;
      }
      if ((data.liveCatalogVersion !== "2.6.2" || liveCatalog.length === 0) && !catalogRefreshRequested) {
        catalogRefreshRequested = true;
        catalogStreaming = true;
        chrome.runtime.sendMessage(
          { type: "FETCH_LIVE_CATALOG", force: true, priorityLanguages: currentSettings.languages },
          (res) => {
            void chrome.runtime.lastError;
            catalogRefreshRequested = false;
            catalogStreaming = false;
            if (res?.catalog?.length) {
              liveCatalog = res.catalog;
            }
            applyProtection();
          }
        );
      }
      if (immediate) {
        applyProtection();
      } else {
        scheduleScan();
      }
    });
  }

  // Instant direct updates from Popup or Background (bypasses requestAnimationFrame throttling while popup is open)
  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "KSA_SETTINGS_UPDATED" && msg.settings) {
      currentSettings = { ...DEFAULT_SETTINGS, ...msg.settings };
      activeHomeLang = "selected";
      activeHomePillar = "all";
      activeGoalsOnly = false;
      homeVisibleCount = 24;
      lastCheckedWatchUrl = "";
      lastCheckedSearchUrl = "";
      applyProtection();
    } else if (msg.type === "KSA_CATALOG_UPDATED" && Array.isArray(msg.catalog)) {
      liveCatalog = msg.catalog;
      catalogStreaming = Boolean(msg.streaming);
      applyProtection();
    }
  });

  setInterval(() => {
    if (!currentSettings.enabled || currentSettings.paused || remotePaused) return;
    const video = document.querySelector("video");
    const isPlaying = video && !video.paused && !video.ended && document.visibilityState === "visible";
    if (!isPlaying) return;
    chrome.runtime.sendMessage({ type: "ADD_WATCH_SECONDS", seconds: 30 }, (res) => {
      void chrome.runtime.lastError;
      if (res?.usageToday) {
        usageToday = res.usageToday;
        scheduleScan();
      }
    });
  }, 30000);

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.localSettings) {
      // Always re-sync Home filter to the parent's latest popup Languages/Age/Goals
      activeHomeLang = "selected";
      activeHomePillar = "all";
      activeGoalsOnly = false;
      homeVisibleCount = 24;
    }
    if (changes.localSettings || changes.devicePaused || changes.usageToday || changes.liveCatalog) {
      lastCheckedWatchUrl = "";
      lastCheckedSearchUrl = "";
      loadAndApply(true);
    }
  });

  window.addEventListener("yt-navigate-finish", () => {
    lastCheckedWatchUrl = "";
    lastCheckedSearchUrl = "";
    pageBlockedCount = 0;
    updatePageFilterBadge();
    removeOverlay();
    scheduleScan();
  });
  window.addEventListener("popstate", () => {
    lastCheckedWatchUrl = "";
    lastCheckedSearchUrl = "";
    removeOverlay();
    scheduleScan();
  });

  loadAndApply();
  const observer = new MutationObserver(() => scheduleScan());
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
