(() => {
  const SHORTS_SELECTORS = [
    "ytd-reel-shelf-renderer",
    "ytd-rich-shelf-renderer[is-shorts]",
    'a[title="Shorts"]',
    'ytd-guide-entry-renderer a[href^="/shorts"]',
  ];

  function applyCalmDom(payload) {
    if (!payload) return;

    if (payload.calm_mode?.hide_shorts) {
      for (const sel of SHORTS_SELECTORS) {
        document.querySelectorAll(sel).forEach((el) => {
          el.style.display = "none";
        });
      }
      if (window.location.pathname.startsWith("/shorts/")) {
        showCalmOverlay(
          "Shorts are turned off in Calm Mode",
          "Your family safety policy hides short-form feeds to keep watching calm."
        );
      }
    }

    if (payload.calm_mode?.disable_autoplay) {
      const toggle = document.querySelector(".ytp-autonav-toggle-button[aria-checked='true']");
      if (toggle) toggle.click();
    }
  }

  function showCalmOverlay(title, detail) {
    if (document.getElementById("csdw-calm-overlay")) return;
    const overlay = document.createElement("div");
    overlay.id = "csdw-calm-overlay";
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:999999;background:#f4f7f5;color:#1c2d27;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;padding:24px;";
    overlay.innerHTML = `
      <div style="max-width:460px;background:#fff;border:1px solid #d7e3dd;border-radius:14px;padding:24px;text-align:center;">
        <h2 style="margin-top:0;color:#2c6e5b;">${title}</h2>
        <p style="color:#526860;">${detail}</p>
        <button id="csdw-go-home" style="padding:10px 16px;border-radius:8px;border:0;background:#2c6e5b;color:#fff;font-weight:600;cursor:pointer;">
          Back to YouTube Home
        </button>
      </div>`;
    document.body.appendChild(overlay);
    document.getElementById("csdw-go-home")?.addEventListener("click", () => {
      window.location.href = "https://www.youtube.com/";
    });
  }

  function run() {
    chrome.storage.local.get(["signedBundle"], ({ signedBundle }) => {
      applyCalmDom(signedBundle?.payload);
    });
  }

  run();
  const observer = new MutationObserver(() => run());
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
