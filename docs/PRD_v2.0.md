# Child Safety & Digital Wellbeing — Standalone Product Requirements Document (v2.0)

**Version:** 2.0 (Production-Ready Baseline)  
**Date:** 16 December 2026  
**Status:** Engineering & Compliance Baseline (resolves all v1.0 review gaps)  
**Repository:** `venu-glitch/CHILD-SAFETY-DIGITAL-WELLBEING`

---

## 1. Executive Summary & Positioning

**Purpose:** Build an independent, cross-platform child safety and digital wellbeing platform that lets parents define one age-aware family policy and apply it consistently across supported devices, browsers, and curated child players. The product has its own identity, accounts, data model, backend, clients, release process, and commercial roadmap.

**Core Product Promise:** A calmer, allowlist-first, anti-surveillance digital experience with transparent protection coverage. Families curate what children access, eliminate high-stimulation engagement traps (Shorts, autoplay, infinite scroll), filter disclosed/reputational AI-generated spam, and see honest per-device protection status.

**Non-Goal & Honesty Commitment:** The product never claims universal protection or guaranteed content detection. Native mobile OSes restrict third-party inspection inside apps like YouTube, Instagram, and TikTok. Every control exposes one of seven observed states (`Active`, `Partially active`, `Needs permission`, `Unsupported`, `Paused`, `Error`, `Stale policy`) computed from live device telemetry—never assumed from installation.

**Launch Market & Commercial Wedge:**
- **Launch Market 1:** Canada (PIPEDA, Quebec Law 25, Alberta/BC PIPA, 2026 OPC Children's Privacy Code).
- **Initial Wedge:** Ages 4–12 calm YouTube & Web experience (zero Shorts, zero autoplay, zero AI-slop spam, zero spying) across desktop/Chromebook and shared family tablets/phones, expanding to teens (13–16) and iOS Family Controls.
- **Commercial Model Baseline:** Free tier (1 child profile, 1 device, Chrome extension + curated child player); Family subscription (up to 5 child profiles, unlimited shared/personal devices, mobile agents, co-parent roles, priority approvals); School/Library managed tier (Phase 4).

---

## 2. Target Users, Roles & Co-Parent Governance

| Role | Capabilities | Constraints |
|---|---|---|
| **Family Owner (Primary Guardian)** | Full family administration, billing, co-parent invites, device enrollment/revocation, policy override resolution, data export/deletion. | All overrides logged in immutable `AuditEvent`. |
| **Co-Parent / Caregiver** | Delegated policy editing, approval resolution, coverage viewing (scoped by `permissions`). | Cannot delete family or remove Owner. |
| **Child 4–7 (Early Explorer)** | Curated calm home, approved topic/channel cards, sandboxed video player, gentle break prompts. | Strict mode default; no free search; unknown sources held for parent. |
| **Child 8–12 (Growing Explorer)** | Guided discovery within approved topics/sources, "Ask Parent" approval requests, session progress. | Shorts/autoplay removed where supported; synthetic spam filtered. |
| **Teen 13–16 (Teen Explorer)** | Broader age-filtered access, clear block explanations, graduated autonomy, break reminders. | Mandatory safety rules and parent hard blocks remain active. |
| **Trust & Safety / Support** | Operational health metadata only (sync status, adapter errors). | No routine access to child activity or content titles. |

**Co-Parent Policy Conflict Resolution (Gap #7 Fix):**
- When multiple guardians configure rules for the same profile and target, **strictest active rule wins**: `hard_block > hold_for_parent > warn > allow`.
- Only the **Family Owner** may explicitly override a co-parent's `hard_block`, and every override writes an `AuditEvent` with actor, reason, and prior rule state.
- **Anti-coercion safeguard:** No raw browsing timelines, no covert screen capture, no keylogging, no GPS location by default, and visible protection badges on the child device so monitoring is never secret.

---

## 3. Age Bands, Access Modes & Policy Precedence

**Age Bands (no full DOB collected):** `4-7`, `8-12`, `13-16`. Parent selects the band; exact birth date is never collected unless required by a future jurisdiction-specific legal gate.

**Access Modes:**
- **Strict (Default for 4–7):** Allowlist-first. Only parent-approved domains, channels, topics, or curated collections are permitted. Unknown sources return `hold_for_parent` (or `block` offline).
- **Guided (Default for 8–12):** Approved topics/sources plus controlled discovery. Uncertain or unverified sources are downgraded, warned, or held for parent according to age and deterministic signals.
- **Flexible (Default for 13–16):** Broader age-filtered access with mandatory safety categories, time/bedtime boundaries, and calm-experience rules. Never unrestricted.

**Deterministic Evaluation Precedence (highest to lowest):**
1. Legal / platform restrictions & emergency safety categories (CSAM, self-harm, explicit adult, malware/phishing) — **cannot be overridden by any allowlist**.
2. Offline monotonic-clock tamper / stale-policy fail-closed guard (in Strict mode).
3. Schedule & daily-allowance enforcement (bedtime / daily limit reached).
4. Parent / co-parent `hard_block` rules (strictest wins).
5. Age-band mandatory restrictions (including 3-tier AI-origin defaults).
6. Active temporary/permanent `ApprovalGrant` exceptions (subject to #1–#4).
7. Access-mode rules (`Strict` allowlist-first, `Guided`, `Flexible`).
8. Parent allowlists and preference rules.

---

## 4. Three-Tier AI-Origin Policy (Gap #1 Fix)

AI origin is evaluated as an **independent dimension** from safety and educational quality. To uphold `<100ms` local evaluation and zero raw-media collection, v2.0 replaces unverified probabilistic video scoring with a **3-tier deterministic signal hierarchy**:

| Tier | Signal Source | Latency & Privacy | MVP Behavior |
|---|---|---|---|
| **Tier 1 (Disclosed)** | Platform synthetic-content labels (YouTube altered/synthetic disclosure, C2PA provenance metadata) | `<1ms` local, zero media upload | `4–7`: `hold_for_parent` unless explicitly allowlisted educational exception; `8–12`: label + filter non-educational; `13–16`: allow with visible label. |
| **Tier 2 (Reputation)** | Signed, versioned channel & domain reputation list bundled in policy snapshot (verified educational vs. known synthetic-spam farms) | `<5ms` local lookup | Known synthetic-spam channels blocked for `4–7` and `8–12`; warned/configurable for `13–16`. |
| **Tier 3 (Human / Parent)** | Unknown origin + unapproved source | Async parent review | In `4–7` Strict mode -> `hold_for_parent`; never claims "AI detected" without Tier 1/2 provenance. |

Future ML classifiers may only enter as optional advisory signals after passing an offline evaluation benchmark (`FPR < 2%`, `FNR < 5%`) and privacy review.

---

## 5. Platform Strategy, Mobile YouTube & Capability Matrix (Gap #2 & #6 Fix)

| Platform / Surface | Enforcement Mechanism | What Is Supported | What Is Explicitly `Unsupported` |
|---|---|---|---|
| **YouTube Web (Desktop / Chromebook)** | Manifest V3 Chrome/Edge/Firefox extension | Hide Shorts shelves & nav, disable autoplay, channel allowlist/blocklist, Tier 1/2 AI-origin labels, calm session timer, local `<100ms` evaluation. | Native mobile apps; server-side control of YouTube's recommendation algorithm. |
| **Curated Child Web / Mobile Player** | Sandboxed `child-web` PWA / embedded mobile WebView (`youtube-nocookie.com` with `rel=0&modestbranding=1`) | **Closes Mobile YouTube gap for ages 4–12:** approved channels/videos only, zero Shorts, zero autoplay, zero related-video rabbit holes, shared-device profile switcher, "Ask Parent" button. | Uncurated free-form native YouTube app browsing. |
| **Android Companion** | Kotlin native agent: `VpnService` domain/DNS filtering + app time limits + curated child player | Domain/category blocking, blocking/time-boxing native YouTube app, routing kids to curated player, capability health reporting. | In-app semantic filtering inside native YouTube/TikTok/Instagram apps; Accessibility/Notification Listener omitted in Play-compliant limited profile. |
| **iOS / iPadOS Companion** | Swift/SwiftUI: `FamilyControls`, `ManagedSettings`, `DeviceActivity` | Guardian-authorized app/category blocking, web domain filtering, schedules, curated child player. | Inspecting individual videos/posts inside third-party native apps. |
| **Router / DNS (Phase 3)** | Optional DoH/DoT home network profile | Network-wide domain/category blocking for Smart TVs & consoles. | Page-level or per-video filtering on shared domains. |

**Store & Entitlement Lead-Time Rule (Gap #6 Fix):** Apple Developer Organization enrollment + `FamilyControls` entitlement request and Google Play Console organization verification + `VpnService` Data Safety declaration are **Day-1 Phase 0 gates**, never deferred to Phase 3. See `docs/STORE_COMPLIANCE_CHECKLIST.md`.

---

## 6. Shared Devices, Pairing & Clock-Tamper Protection (Gap #4 & #7 Fix)

**Shared-Device Support:** Families routinely share tablets, Chromebooks, and PCs across multiple children (ages 4–12).
- `Device` is decoupled from a single child via `DeviceProfileBinding(device_id, profile_id, is_active, pin_required)`.
- Switching active child profiles on a shared device immediately swaps the active signed policy bundle; switching to a higher-autonomy profile (e.g. `4–7` -> `13–16`) requires that profile's PIN or guardian approval.

**Tamper-Resistant Pairing & Unenrollment:**
- Guardian generates a short-lived 6-digit / QR `PairingSession` (10-minute TTL, single-use).
- Child device exchanges the pairing code for a scoped `device_token` + Ed25519 public key for verifying policy bundles.
- Pausing protection or unenrolling requires a guardian tamper PIN (stored hashed); revoking OS permissions/extension triggers a `PROTECTION_DISABLED` alert on the parent dashboard.

**Offline Monotonic-Clock Tamper Detection:**
- Each heartbeat and policy bundle carries `server_time_utc`.
- The device persists `(last_server_time_utc, last_monotonic_ms)`.
- During local evaluation, if `wall_clock_utc` jumps backward by `> 5 minutes` relative to `last_server_time_utc + monotonic_delta`, the evaluator sets capability state `Stale policy`, emits a `CLOCK_TAMPER_SUSPECTED` event, and fails closed in Strict mode.

---

## 7. Cross-Client Policy Determinism (Gap #5 Fix)

- **Canonical Schema:** `packages/policy-schema` publishes `policy-bundle.schema.json` (generated from strict Zod definitions) and Ed25519 signature envelope rules.
- **Golden Test Vectors:** `packages/test-fixtures/policy-eval-cases.json` defines canonical input/output vectors covering all precedence levels, co-parent conflicts, age bands, 3-tier AI-origin rules, schedules, offline mode, and clock tampering.
- **CI Enforcement:** Every evaluator implementation (TypeScript for Web/Extension/API, Kotlin for Android, Swift for iOS) must pass 100% of `policy-eval-cases.json` in CI before release.

---

## 8. Production Architecture & Non-Functional Requirements

- **Backend:** Modular TypeScript API (`apps/api`, Fastify + strict Zod + OpenAPI 3.1), relational persistence (PostgreSQL in production via `DATABASE_URL`; zero-config SQLite for local/CI), Redis for distributed rate limiting & async jobs.
- **Cryptography:** Ed25519 signed policy bundles (SHA-256 canonical payload hash + detached signature verified offline by all clients); `scrypt` password hashing; short-lived JWT access tokens (15m) + rotating hashed refresh tokens (14d) with reuse detection; device-scoped bearer tokens with instant remote revocation.
- **Observability & SLOs:** Structured JSON logs (Pino, PII-redacted), `/healthz` and `/readyz` probes, local policy decision `p95 < 100ms`, policy sync `p95 < 10s`, dashboard load `p95 < 2.5s`.
- **Data Retention Defaults (Canada Launch Market 1):**
  - Aggregated decision summaries: **30 days**
  - Resolved approval requests: **90 days**
  - Guardian audit events: **365 days**
  - Raw page text, full query-string URLs, screenshots, video frames: **0 days (never collected)**
  - Child profile deletion: **Immediate cascade delete** of profile, bindings, policies, approvals, and events.

---

## 9. Production Delivery Roadmap

| Phase | Scope | Exit Gate |
|---|---|---|
| **Phase 0 (Implemented Here)** | Production PRD v2.0, canonical policy schema, Ed25519 compiler/evaluator, golden test vectors, working API + Parent Web + Curated Child Player + Chrome Extension + Docker/CI + Store compliance checklist. | All unit, golden-vector, and API integration tests pass in CI; real browser E2E verified; Apple/Google store applications submitted. |
| **Phase 1 (Weeks 1–4)** | Production Postgres + Redis deployment, TLS/secrets/KMS for Ed25519 signing keys, guardian MFA/passkeys, pilot with 20 Canadian families. | `<100ms` local p95, zero P0/P1 privacy defects, >80% parent setup completion. |
| **Phase 2 (Weeks 5–10)** | Android Kotlin companion (`VpnService` + curated WebView player + golden-vector CI) & Play Store launch. | Passes Play Policy review & real-device OEM matrix (Pixel, Samsung, Lenovo tablets). |
| **Phase 3 (Weeks 11–18)** | iOS SwiftUI companion (`FamilyControls`, `ManagedSettings`, `DeviceActivity` + golden-vector CI) & App Store launch. | Apple entitlement approved; real-device Screen Time enforcement verified. |
| **Phase 4 (Weeks 19+)** | Firefox/Safari extensions, optional DoH/router DNS profile, bilingual EN/FR (Quebec Law 25), school/library managed deployments, independent pen-test & PIA sign-off. | External security & privacy audit signed off. |
