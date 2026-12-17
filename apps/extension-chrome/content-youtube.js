(() => {
  const SHORTS_SELECTORS = [
    "ytd-reel-shelf-renderer",
    "ytd-rich-shelf-renderer[is-shorts]",
    'a[title="Shorts"]',
    'ytd-guide-entry-renderer a[href^="/shorts"]',
    "ytm-reel-shelf-renderer",
  ];

  // Related-video, sidebar, and home card selectors (Brief §4C)
  const RELATED_CARD_SELECTORS = [
    "ytd-compact-video-renderer",
    "ytd-rich-item-renderer",
    "ytd-video-renderer",
    "ytm-compact-video-renderer",
  ];

  const LOCAL_BLOCK_KEYWORDS =
    /\b(zombie|jumpscare|blood|gore|torture|creepypasta|huggy wuggy|skibidi|ai slop|aislop|blackout challenge|free robux|nsfw|18\+)\b/i;

  let lastCheckedUrl = "";

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showFriendlyOverlay(title, detail, alternatives = []) {
    const existing = document.getElementById("ksa-calm-overlay");
    if (existing) existing.remove();

    const altCards = alternatives
      .map((entry) => {
        const it = entry.item || entry;
        const watchUrl = it.youtube_embed_id
          ? `https://www.youtube.com/watch?v=${encodeURIComponent(it.youtube_embed_id)}`
          : "https://www.youtube.com/";
        return `
          <a href="${watchUrl}" style="display:block;text-align:left;padding:10px 12px;border-radius:10px;border:1px solid #d7e7df;background:#f7fbf9;color:#143026;text-decoration:none;margin-bottom:8px;">
            <div style="font-weight:700;font-size:14px;">${escapeHtml(it.title)}</div>
            <div style="font-size:12px;color:#4e6b5c;">${escapeHtml(it.channel)} · ${escapeHtml(it.skill_badge || "Safe Choice")}</div>
          </a>`;
      })
      .join("");

    const overlay = document.createElement("div");
    overlay.id = "ksa-calm-overlay";
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:999999;background:#f2f8f5;color:#143026;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;padding:24px;";
    overlay.innerHTML = `
      <div style="max-width:480px;width:100%;background:#fff;border:1px solid #d7e7df;border-radius:18px;padding:24px;text-align:center;box-shadow:0 12px 32px rgba(20,48,38,0.08);">
        <div style="font-size:12px;font-weight:700;color:#0f7a53;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:6px;">Kids Safe ALGO</div>
        <h2 style="margin:0 0 8px;color:#143026;font-size:20px;">${escapeHtml(title)}</h2>
        <p style="color:#4e6b5c;font-size:14px;margin:0 0 16px;">${escapeHtml(detail)}</p>
        ${altCards ? `<div style="margin-bottom:14px;">${altCards}</div>` : ""}
        <button id="ksa-go-home" style="padding:10px 18px;border-radius:10px;border:0;background:#0f7a53;color:#fff;font-weight:700;cursor:pointer;">
          Back to Safe Home
        </button>
      </div>`;
    document.body.appendChild(overlay);
    document.getElementById("ksa-go-home")?.addEventListener("click", () => {
      window.location.href = "https://www.youtube.com/";
    });
  }

  function filterRelatedCards() {
    for (const sel of RELATED_CARD_SELECTORS) {
      document.querySelectorAll(sel).forEach((card) => {
        if (card.dataset.ksaChecked) return;
        card.dataset.ksaChecked = "1";
        const text = (card.textContent || "").trim();
        if (LOCAL_BLOCK_KEYWORDS.test(text)) {
          card.style.display = "none";
        }
      });
    }
  }

  function inspectCurrentWatchPage() {
    if (!window.location.pathname.startsWith("/watch")) return;
    if (lastCheckedUrl === window.location.href) return;
    const titleEl = document.querySelector("h1.ytd-watch-metadata yt-formatted-string, h1.title");
    const title = titleEl?.textContent?.trim();
    if (!title) return;
    lastCheckedUrl = window.location.href;

    chrome.runtime.sendMessage(
      { type: "CLASSIFY_AND_ALTERNATIVES", title, surface: "watch" },
      (res) => {
        if (!res?.ok || !res.classification) return;
        const sev = res.classification.severity;
        if (sev === "block" || sev === "age_restricted") {
          const video = document.querySelector("video");
          if (video) video.pause();
          showFriendlyOverlay(
            "Let's Pick Something Better",
            res.classification.friendly_child_message,
            res.alternatives || []
          );
        }
      }
    );
  }

  function applyCalmDom(state) {
    const payload = state?.signedBundle?.payload;
    if (state?.devicePaused) {
      const video = document.querySelector("video");
      if (video) video.pause();
      showFriendlyOverlay(
        "Screen Time Paused",
        "Your parent paused viewing for a quick break. Check back in a bit!"
      );
      return;
    }
    if (!payload) return;

    if (payload.calm_mode?.hide_shorts) {
      for (const sel of SHORTS_SELECTORS) {
        document.querySelectorAll(sel).forEach((el) => {
          el.style.display = "none";
        });
      }
      if (window.location.pathname.startsWith("/shorts/")) {
        chrome.runtime.sendMessage(
          { type: "CLASSIFY_AND_ALTERNATIVES", title: "YouTube Shorts", surface: "shorts" },
          (res) => {
            showFriendlyOverlay(
              "Shorts Are Paused in Calm Mode",
              "This video isn't part of your viewing choices. Here's something else you might enjoy:",
              res?.alternatives || []
            );
          }
        );
      }
    }

    if (payload.calm_mode?.disable_autoplay) {
      const toggle = document.querySelector(".ytp-autonav-toggle-button[aria-checked='true']");
      if (toggle) toggle.click();
    }

    filterRelatedCards();
    inspectCurrentWatchPage();
  }

  function run() {
    chrome.storage.local.get(["signedBundle", "devicePaused"], (state) => {
      applyCalmDom(state);
    });
  }

  run();
  const observer = new MutationObserver(() => run());
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
