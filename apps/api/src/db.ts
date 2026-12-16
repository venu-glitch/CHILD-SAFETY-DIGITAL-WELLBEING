import { DatabaseSync } from "node:sqlite";

export type AppDatabase = DatabaseSync;

export function openDatabase(dbPath: string): AppDatabase {
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys = ON;");
  if (dbPath !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL;");
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS families (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      region TEXT NOT NULL DEFAULT 'CA',
      plan TEXT NOT NULL DEFAULT 'family_trial',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS guardian_memberships (
      id TEXT PRIMARY KEY,
      family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK(role IN ('owner', 'co_parent')),
      permissions_json TEXT NOT NULL,
      consent_state TEXT NOT NULL DEFAULT 'granted',
      created_at TEXT NOT NULL,
      UNIQUE(family_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id TEXT PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
      token_family TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS child_profiles (
      id TEXT PRIMARY KEY,
      family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
      display_name TEXT NOT NULL,
      age_band TEXT NOT NULL CHECK(age_band IN ('4-7', '8-12', '13-16')),
      access_mode TEXT NOT NULL CHECK(access_mode IN ('strict', 'guided', 'flexible')),
      locale TEXT NOT NULL DEFAULT 'en-CA',
      active_policy_id TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS policies (
      id TEXT PRIMARY KEY,
      family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
      profile_id TEXT NOT NULL REFERENCES child_profiles(id) ON DELETE CASCADE,
      version INTEGER NOT NULL,
      config_json TEXT NOT NULL,
      signed_bundle_json TEXT,
      compiled_hash TEXT,
      status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'compiled', 'active', 'archived')),
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      effective_at TEXT
    );

    CREATE TABLE IF NOT EXISTS pairing_sessions (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
      initial_profile_ids_json TEXT NOT NULL,
      tamper_pin_hash TEXT NOT NULL,
      created_by TEXT NOT NULL REFERENCES users(id),
      expires_at TEXT NOT NULL,
      claimed_device_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY,
      family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
      display_name TEXT NOT NULL,
      platform TEXT NOT NULL,
      app_version TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      tamper_pin_hash TEXT NOT NULL,
      capability_state TEXT NOT NULL DEFAULT 'active',
      capabilities_json TEXT NOT NULL DEFAULT '{}',
      last_seen_at TEXT NOT NULL,
      last_policy_version INTEGER NOT NULL DEFAULT 0,
      clock_tamper_flagged INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'revoked')),
      revoked_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS device_profile_bindings (
      id TEXT PRIMARY KEY,
      device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
      profile_id TEXT NOT NULL REFERENCES child_profiles(id) ON DELETE CASCADE,
      is_active INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      UNIQUE(device_id, profile_id)
    );

    CREATE TABLE IF NOT EXISTS approval_requests (
      id TEXT PRIMARY KEY,
      family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
      profile_id TEXT NOT NULL REFERENCES child_profiles(id) ON DELETE CASCADE,
      device_id TEXT REFERENCES devices(id) ON DELETE SET NULL,
      dimension TEXT NOT NULL CHECK(dimension IN ('domain', 'channel', 'video', 'app')),
      resource_reference TEXT NOT NULL,
      minimal_context TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'denied')),
      grant_scope TEXT,
      expires_at TEXT,
      resolved_by TEXT REFERENCES users(id),
      resolved_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS decision_events (
      id TEXT PRIMARY KEY,
      family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
      profile_id TEXT NOT NULL REFERENCES child_profiles(id) ON DELETE CASCADE,
      device_id TEXT REFERENCES devices(id) ON DELETE SET NULL,
      adapter_id TEXT NOT NULL,
      policy_version INTEGER NOT NULL,
      decision TEXT NOT NULL,
      reason_codes_json TEXT NOT NULL,
      origin_label TEXT NOT NULL DEFAULT 'unknown',
      occurred_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS consent_records (
      id TEXT PRIMARY KEY,
      family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
      subject_scope TEXT NOT NULL,
      purpose TEXT NOT NULL,
      version TEXT NOT NULL,
      granted_by TEXT NOT NULL REFERENCES users(id),
      granted_at TEXT NOT NULL,
      withdrawn_at TEXT
    );

    CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY,
      family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
      actor_id TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      occurred_at TEXT NOT NULL
    );
  `);

  return db;
}
