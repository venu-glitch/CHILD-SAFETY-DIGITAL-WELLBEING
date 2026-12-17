# Chrome Web Store Listing & Tamper-Resistance Guide

## Store Listing Metadata
- **Name:** Kids Safe ALGO — Calm YouTube for Kids
- **Category:** Family / Productivity
- **Summary (≤132 chars):** Age-aware YouTube for kids: ~270+ positive videos on Home, no Shorts/autoplay/AI slop, bedtime & daily limits, Parent PIN lock.

## Permissions Justification (for Chrome Web Store Review)
- `storage`: Stores local child profiles, age-band preferences, Parent PIN, custom/blocked channels, and 7-day local usage summary.
- `alarms`: Refreshes official public YouTube channel Atom feeds every 6 hours and runs optional Family Cloud sync when paired.
- `host_permissions` (`https://www.youtube.com/*`, `https://m.youtube.com/*`): Applies calm YouTube DOM controls (hiding Shorts, autoplay, comments, end-screens), filters unsafe video cards, injects the Positive Discovery Home shelf, and reads public channel Atom feeds.

## Preventing Older Kids from Disabling the Extension (Tamper Resistance)
Chrome does not allow any standard extension to block `chrome://extensions` on its own. For children aged 8+ on shared laptops or Chromebooks, recommend parents enable **Google Family Link / Chrome Supervised User** or managed browser policies (`ExtensionInstallForcelist`), which locks the extension so it cannot be removed without parent approval.
