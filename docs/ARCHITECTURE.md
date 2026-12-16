# System Architecture & Security Design

## 1. High-Level Architecture

```
+-------------------+     +-------------------+     +-----------------------+
|   Parent Web UI   |     |  Curated Child    |     |   Chrome Extension    |
|  (React + Vite)   |     |  Player (PWA)     |     |   (Manifest V3)       |
+---------+---------+     +---------+---------+     +-----------+-----------+
          | HTTPS/JWT               | Device Token              | Device Token
          v                         v                           v
+---------------------------------------------------------------------------+
|                     Modular API (Fastify + TypeScript)                    |
|  Auth/RBAC | Families/Profiles | Policy Compiler (Ed25519) | Pairing      |
|  Devices/Bindings | Approvals | Coverage/Summary | Privacy Export/Delete  |
+------------------------------------+--------------------------------------+
                                     |
                   +-----------------+-----------------+
                   v                                   v
         +-------------------+               +-------------------+
         | PostgreSQL /      |               | Redis (Prod)      |
         | SQLite (Local/CI) |               | Rate Limit / Jobs |
         +-------------------+               +-------------------+
```

## 2. Signed Policy Bundle Flow

1. Guardian edits rules in `apps/parent-web` and inspects **Policy Preview** (`GET /v1/policies/:id/preview`).
2. Guardian activates the policy (`POST /v1/policies/:id/activate`).
3. `packages/policy-evaluator` compiles a deterministic `CompiledPolicyBundle` (canonical sorted keys), computes its SHA-256 `compiled_hash`, and signs the canonical payload with the server's **Ed25519** private key.
4. Enrolled devices fetch the signed bundle via `GET /v1/devices/:deviceId/policy` using their scoped `device_token`.
5. Devices verify the Ed25519 signature locally against the pinned public key before activating or caching the bundle offline.

## 3. Shared-Device & Clock-Tamper Model

- **Multi-profile devices:** `devices` table stores hardware/browser identity and tamper PIN hash; `device_profile_bindings` links 1..N `child_profiles` with a single `is_active` profile at a time.
- **Clock-tamper guard:** Every `POST /v1/devices/:deviceId/heartbeat` returns `server_time_utc`. Clients record `(last_server_time_utc, last_monotonic_ms)`. If `Date.now()` drifts backward by `> 300,000 ms` from expected monotonic time, the local evaluator raises `CLOCK_TAMPER_SUSPECTED`, transitions capability state to `stale_policy`, and fails closed in `strict` mode.

## 4. Threat Model Summary

| Threat | Mitigation |
|---|---|
| Policy tampering on device | Ed25519 detached signature verified before every activation & evaluation. |
| Child disables extension / VPN | Guardian tamper PIN required for unenroll/pause; missed heartbeats or revoked permissions raise `PROTECTION_DISABLED` alert. |
| Clock rollback to bypass bedtime | Monotonic uptime vs. `last_server_time_utc` drift detection (`>5m` backward jump). |
| Refresh token theft | Rotating refresh tokens stored as SHA-256 hashes; reuse revokes the token family. |
| Coercive surveillance | No raw browsing URLs, no page text, no screenshots, no GPS; visible protection indicator on child UI. |
| Cross-family data leakage | Strict `family_id` scoping on every query and authorization middleware. |
