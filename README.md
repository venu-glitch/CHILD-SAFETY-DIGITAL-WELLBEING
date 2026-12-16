# Child Safety & Digital Wellbeing Platform (CalmGuard)

Standalone, privacy-by-default child safety and digital wellbeing platform. Parents define one age-aware family policy (`4–7`, `8–12`, `13–16` · `Strict` / `Guided` / `Flexible`), compile and sign it with **Ed25519**, and apply it consistently across desktop browsers and the curated child player with honest per-device capability coverage.

## Documentation
- **[PRD v2.0 (Production Baseline)](docs/PRD_v2.0.md)** — Full requirements resolving all 7 review gaps
- **[System Architecture & Threat Model](docs/ARCHITECTURE.md)** — Ed25519 signing, shared-device bindings, monotonic clock-tamper detection
- **[Day-1 Store & Compliance Checklist](docs/STORE_COMPLIANCE_CHECKLIST.md)** — Apple Family Controls, Google Play `VpnService`, Chrome Web Store, Canada PIPEDA / Quebec Law 25

## Monorepo Structure
- `packages/policy-schema` — Canonical Zod schemas & `policy-bundle.schema.json`
- `packages/policy-evaluator` — Ed25519 policy compiler/verifier & deterministic 8-tier policy evaluator
- `packages/test-fixtures` — Golden cross-client test vectors (`policy-eval-cases.json`) for TypeScript, Kotlin, and Swift CI parity
- `apps/api` — Fastify + TypeScript API (scrypt + JWT + rotating refresh tokens, shared-device pairing, approvals, coverage, PIPEDA export & cascade delete)
- `apps/parent-web` — React Parent Dashboard (Profiles, Policy Builder + Live Preview, Devices & 7-State Coverage, Approval Inbox, Privacy & Audit)
- `apps/child-web` — Curated Calm Child Player (sandboxed `youtube-nocookie.com` embed, zero Shorts/autoplay, shared-device PIN profile switcher, Ask Parent flow)
- `apps/extension-chrome` — Manifest V3 Chrome Extension for YouTube Web (Shorts removal, autoplay disable, signed policy sync)
- `infra/` — Dockerfiles & `docker-compose.yml` (PostgreSQL 16 + Redis 7 + API + Web)

## Quick Start (Local)
```bash
pnpm install
pnpm build
pnpm test
```

Run all three services locally:
```bash
pnpm dev:api     # http://localhost:4000 (OpenAPI: /v1/openapi.json)
pnpm dev:parent  # http://localhost:5173 (click "Load Maple Family Demo")
pnpm dev:child   # http://localhost:5174 (click "Connect Demo Shared Tablet")
```

Load the Chrome Extension:
1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select `apps/extension-chrome`.
3. Generate a 6-digit pairing code in the Parent Dashboard and enter it in the extension popup.
