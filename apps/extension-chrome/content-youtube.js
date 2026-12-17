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
    hideShorts: true,
    disableAutoplay: true,
    hideComments: true,
    filterAiSlop: true,
    dailyLimitMinutes: 45,
    paused: false,
    parentPin: "",
  };

  let currentSettings = { ...DEFAULT_SETTINGS };
  let remotePaused = false;
  let usageToday = { date: todayKey(), minutes: 0 };
  let liveCatalog = [];
  let activeHomePillar = "all";
  let homeVisibleCount = 24;
  let shuffleOffset = 0;
  let blockedCountSession = 0;
  let lastCheckedWatchUrl = "";
  let unlockedVideoUrls = new Set();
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

  function showFriendlyOverlay({ title, detail, alternatives = [], allowPinUnlock = false, offlinePrompt = "" }) {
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
      "position:fixed;inset:0;z-index:2147483640;background:rgba(242,248,245,0.97);color:#143026;display:flex;align-items:center;justify-content:center;font-family:system-ui,-apple-system,sans-serif;padding:20px;";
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
      const entered = window.prompt("Enter 4-digit Parent PIN to allow this video once:");
      if (entered && entered.trim() === currentSettings.parentPin) {
        unlockedVideoUrls.add(window.location.href);
        removeOverlay();
        const v = document.querySelector("video");
        if (v) v.play().catch(() => {});
      } else if (entered !== null) {
        window.alert("Incorrect Parent PIN.");
      }
    });
  }

  function getEligibleLiveVideos() {
    const rank = local.AGE_BAND_RANK[currentSettings.ageBand] || 2;
    const maxAge = rank === 1 ? 5 : rank === 2 ? 8 : rank === 3 ? 12 : 17;
    const goals = currentSettings.learningGoals || ["learning", "creativity"];

    const source = liveCatalog.length > 0 ? liveCatalog : local.POSITIVE_ALTERNATIVES;
    const filtered = source.filter((item) => {
      if ((item.minAge ?? 0) > maxAge) return false;
      if (activeHomePillar !== "all" && item.pillar !== activeHomePillar) return false;
      const verdict = local.classifyVideoLocal({
        title: item.title,
        channel: item.channel,
        ageBand: currentSettings.ageBand,
        filterAiSlop: currentSettings.filterAiSlop,
      });
      return verdict.severity === "safe" || verdict.severity === "caution";
    });

    // Prioritize selected learning goals first while keeping ALL eligible videos accessible
    const prioritized = [
      ...filtered.filter((it) => goals.includes(it.pillar)),
      ...filtered.filter((it) => !goals.includes(it.pillar)),
    ];

    if (shuffleOffset > 0 && prioritized.length > 1) {
      const shift = shuffleOffset % prioritized.length;
      return [...prioritized.slice(shift), ...prioritized.slice(0, shift)];
    }
    return prioritized;
  }

  function injectPositiveDiscoveryBar() {
    const isHome = window.location.pathname === "/" || window.location.pathname === "";
    const existing = document.getElementById("ksa-positive-bar");
    if (!isHome) {
      if (existing) existing.remove();
      return;
    }

    // Hide YouTube's blank "Try searching to get started" nudge when Watch History is off
    document.querySelectorAll("ytd-feed-nudge-renderer").forEach((el) => {
      el.style.display = "none";
    });

    const remaining = Math.max(0, (currentSettings.dailyLimitMinutes || 45) - Math.floor(usageToday.minutes || 0));
    const goals = currentSettings.learningGoals || ["learning", "creativity"];
    const eligible = getEligibleLiveVideos();
    const sig = `${currentSettings.childName}|${currentSettings.ageBand}|${goals.slice().sort().join(",")}|${remaining}|${currentSettings.dailyLimitMinutes}|${activeHomePillar}|${homeVisibleCount}|${shuffleOffset}|${eligible.length}`;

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

    const pillarButtons = [
      { id: "all", label: `All Safe Videos (${eligible.length})` },
      ...local.POSITIVE_PILLARS.map((p) => ({ id: p.id, label: p.label })),
    ]
      .map((p) => {
        const active = activeHomePillar === p.id;
        return `<button type="button" data-ksa-pillar="${p.id}" style="padding:6px 12px;border-radius:999px;font-size:13px;font-weight:600;cursor:pointer;border:1px solid ${active ? "#0f7a53" : "#cde0d6"};background:${active ? "#0f7a53" : "#ffffff"};color:${active ? "#ffffff" : "#143026"};">${escapeHtml(p.label)}</button>`;
      })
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
              ${thumb ? `<div style="position:relative;aspect-ratio:16/9;background:#e6f6ee;overflow:hidden;"><img src="${thumb}" loading="lazy" alt="${escapeHtml(it.title)}" style="width:100%;height:100%;object-fit:cover;display:block;" /><span style="position:absolute;top:8px;left:8px;font-size:11px;font-weight:700;padding:3px 8px;border-radius:999px;background:rgba(15,122,83,0.92);color:#ffffff;">${escapeHtml(it.skillBadge || "Safe Pick")}</span></div>` : ""}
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
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <button type="button" id="ksa-shuffle-btn" style="padding:6px 12px;border-radius:999px;font-size:12px;font-weight:700;cursor:pointer;border:1px solid #cde0d6;background:#ffffff;color:#0f7a53;">Shuffle Picks</button>
          <button type="button" id="ksa-refresh-btn" style="padding:6px 12px;border-radius:999px;font-size:12px;font-weight:700;cursor:pointer;border:1px solid #cde0d6;background:#ffffff;color:#143026;">Refresh Feeds</button>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:14px;">
        ${pillarButtons}
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:14px;">
        ${cardsHtml}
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
        activeHomePillar = btn.getAttribute("data-ksa-pillar") || "all";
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

    bar.querySelector("#ksa-refresh-btn")?.addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "FETCH_LIVE_CATALOG", force: true }, (res) => {
        void chrome.runtime.lastError;
        if (res?.catalog?.length) {
          liveCatalog = res.catalog;
          scheduleScan();
        }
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

  let pageBlockedCount = 0;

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

  function filterFeedAndSidebarCards() {
    const newlyBlockedItems = [];
    for (const sel of CARD_SELECTORS) {
      document.querySelectorAll(sel).forEach((card) => {
        if (card.closest("#ksa-positive-bar")) return;
        if (card.dataset.ksaAge === currentSettings.ageBand && card.dataset.ksaSlop === String(currentSettings.filterAiSlop)) {
          return;
        }
        card.dataset.ksaAge = currentSettings.ageBand;
        card.dataset.ksaSlop = String(currentSettings.filterAiSlop);

        const titleEl = card.querySelector(
          "#video-title, h3 a, h3, .yt-lockup-metadata-view-model-wiz__title, .media-item-headline"
        );
        const channelEl = card.querySelector("ytd-channel-name, #channel-name, .ytd-channel-name");
        const title = (titleEl?.textContent || titleEl?.getAttribute("aria-label") || card.textContent || "").trim().slice(0, 140);
        const channel = (channelEl?.textContent || "").trim().slice(0, 80);
        if (!title) return;

        // Also hide Shorts cards inside search/home feeds when hideShorts is active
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
      blockedCountSession += newlyBlockedItems.length;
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
    if (unlockedVideoUrls.has(window.location.href)) return;

    const titleEl = document.querySelector("h1.ytd-watch-metadata yt-formatted-string, h1.title yt-formatted-string, h1.title");
    const channelEl = document.querySelector("ytd-video-owner-renderer ytd-channel-name a, #owner #channel-name a");
    const title = titleEl?.textContent?.trim();
    const channel = channelEl?.textContent?.trim() || "";
    if (!title) return;

    const key = `${window.location.href}|${title}|${currentSettings.ageBand}`;
    if (lastCheckedWatchUrl === key) return;
    lastCheckedWatchUrl = key;

    const verdict = local.classifyVideoLocal({
      title,
      channel,
      ageBand: currentSettings.ageBand,
      filterAiSlop: currentSettings.filterAiSlop,
    });

    if (verdict.severity === "block" || verdict.severity === "age_restricted") {
      const alts = local.getPositiveAlternatives(currentSettings.ageBand, currentSettings.learningGoals, 3);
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
      const bar = document.getElementById("ksa-positive-bar");
      if (bar) bar.remove();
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

    // 2. Daily time limit reached
    if (currentSettings.dailyLimitMinutes > 0 && usageToday.minutes >= currentSettings.dailyLimitMinutes) {
      showFriendlyOverlay({
        title: "Screen Time Complete for Today!",
        detail: `Great job today, ${currentSettings.childName}! You used your ${currentSettings.dailyLimitMinutes}-minute daily YouTube time.`,
        offlinePrompt: "Try building, drawing, reading, or playing outside until tomorrow!",
        allowPinUnlock: true,
      });
      return;
    }

    // 3. Shorts blocking
    if (currentSettings.hideShorts) {
      hideElements(SHORTS_SELECTORS, true);
      if (window.location.pathname.startsWith("/shorts/")) {
        const alts = local.getPositiveAlternatives(currentSettings.ageBand, currentSettings.learningGoals, 3);
        showFriendlyOverlay({
          title: "Shorts Are Paused in Calm Mode",
          detail: "Short-form endless feeds are turned off so viewing stays calm. Try one of these instead:",
          alternatives: alts,
          offlinePrompt: alts[0]?.offlinePrompt || "",
        });
        return;
      }
    }

    // 4. Disable autoplay
    if (currentSettings.disableAutoplay) {
      const toggle = document.querySelector(".ytp-autonav-toggle-button[aria-checked='true']");
      if (toggle) toggle.click();
    }

    // 5. Hide comments (default on for ages 0-8)
    hideElements(["#comments", "ytd-comments", "ytm-comment-section-header-renderer"], Boolean(currentSettings.hideComments));

    // 6. Positive Discovery Bar on Home + contextual card & watch filtering
    injectPositiveDiscoveryBar();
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

  function loadAndApply() {
    chrome.storage.local.get(["localSettings", "devicePaused", "usageToday", "liveCatalog"], (data) => {
      currentSettings = { ...DEFAULT_SETTINGS, ...(data.localSettings || {}) };
      remotePaused = Boolean(data.devicePaused);
      const u = data.usageToday;
      usageToday = u && u.date === todayKey() ? u : { date: todayKey(), minutes: 0 };
      if (Array.isArray(data.liveCatalog) && data.liveCatalog.length > 0) {
        liveCatalog = data.liveCatalog;
      } else {
        chrome.runtime.sendMessage({ type: "FETCH_LIVE_CATALOG" }, (res) => {
          void chrome.runtime.lastError;
          if (res?.catalog?.length) {
            liveCatalog = res.catalog;
            scheduleScan();
          }
        });
      }
      scheduleScan();
    });
  }

  // Track active watch time once every 30 seconds while a YouTube video is playing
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

  // React immediately when parent changes settings in the popup or remote sync updates
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.localSettings || changes.devicePaused || changes.usageToday || changes.liveCatalog) {
      lastCheckedWatchUrl = "";
      loadAndApply();
    }
  });

  // React cleanly to YouTube SPA navigation
  window.addEventListener("yt-navigate-finish", () => {
    lastCheckedWatchUrl = "";
    pageBlockedCount = 0;
    updatePageFilterBadge();
    removeOverlay();
    scheduleScan();
  });
  window.addEventListener("popstate", () => {
    lastCheckedWatchUrl = "";
    removeOverlay();
    scheduleScan();
  });

  loadAndApply();
  const observer = new MutationObserver(() => scheduleScan());
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
