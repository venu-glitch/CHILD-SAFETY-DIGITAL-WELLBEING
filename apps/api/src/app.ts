import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import { z } from "zod";
import {
  AccessModeSchema,
  AgeBandSchema,
  CapabilityStateSchema,
  ContentClassificationInputSchema,
  EvaluationInputSchema,
  PlatformSchema,
  PolicyConfigSchema,
  PositivePillarSchema,
  defaultAccessModeForAgeBand,
  defaultAiOriginPolicyForAgeBand,
  type AgeBand,
  type PolicyConfig,
  type PositivePillar,
  type SignedPolicyBundle,
} from "@csdw/policy-schema";
import {
  buildPositiveDiscoveryFeed,
  classifyContentContextual,
  compileAndSignPolicy,
  evaluatePolicy,
  findSafeAlternatives,
} from "@csdw/policy-evaluator";
import { CURATED_KIDS_CATALOG, fetchAuthorizedYouTubeVideos } from "./catalog.js";
import type { AppConfig } from "./config.js";
import { openDatabase } from "./db.js";
import {
  generateOpaqueToken,
  generatePairingCode,
  hashPassword,
  newId,
  sha256,
  signJwt,
  verifyJwt,
  verifyPassword,
  type AccessTokenClaims,
} from "./security.js";

const AGE_RANK: Record<string, number> = {
  "0-4": 1,
  "4-7": 2,
  "5-8": 2,
  "8-12": 3,
  "9-12": 3,
  "13-15": 4,
  "13-16": 4,
  "16-17": 5,
};

interface DeviceAuth {
  device_id: string;
  family_id: string;
  platform: string;
}

declare module "fastify" {
  interface FastifyRequest {
    guardian?: AccessTokenClaims;
    deviceAuth?: DeviceAuth;
  }
}

export function buildApp(config: AppConfig): FastifyInstance {
  const db = openDatabase(config.dbPath);

  const app = Fastify({
    logger:
      process.env.NODE_ENV === "test"
        ? false
        : {
            level: process.env.LOG_LEVEL ?? "info",
            redact: ["req.headers.authorization", "req.headers['x-device-token']"],
          },
  });

  app.addHook("onClose", async () => {
    db.close();
  });

  app.register(helmet, { contentSecurityPolicy: false });
  app.register(cors, {
    origin: config.corsOrigins.includes("*") ? true : config.corsOrigins,
    credentials: true,
  });
  app.register(rateLimit, {
    max: process.env.NODE_ENV === "test" ? 5000 : 300,
    timeWindow: "1 minute",
  });

  function writeAudit(
    familyId: string,
    actorId: string,
    action: string,
    targetType: string,
    targetId: string,
    metadata: Record<string, unknown> = {}
  ): void {
    db.prepare(
      `INSERT INTO audit_events (id, family_id, actor_id, action, target_type, target_id, metadata_json, occurred_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId("aud"),
      familyId,
      actorId,
      action,
      targetType,
      targetId,
      JSON.stringify(metadata),
      new Date().toISOString()
    );
  }

  function requireGuardian(req: FastifyRequest): AccessTokenClaims {
    const auth = req.headers.authorization;
    if (!auth?.startsWith("Bearer ")) {
      throw Object.assign(new Error("Missing guardian bearer token"), { statusCode: 401 });
    }
    const claims = verifyJwt(auth.slice(7), config.jwtSecret);
    if (!claims) {
      throw Object.assign(new Error("Invalid or expired access token"), { statusCode: 401 });
    }
    req.guardian = claims;
    return claims;
  }

  function requireDevice(req: FastifyRequest, expectedDeviceId?: string): DeviceAuth {
    const token =
      (req.headers["x-device-token"] as string | undefined) ??
      (req.headers.authorization?.startsWith("Device ")
        ? req.headers.authorization.slice(7)
        : undefined);
    if (!token) {
      throw Object.assign(new Error("Missing device token"), { statusCode: 401 });
    }
    const row = db
      .prepare(
        `SELECT id, family_id, platform, status FROM devices WHERE token_hash = ?`
      )
      .get(sha256(token)) as
      | { id: string; family_id: string; platform: string; status: string }
      | undefined;

    if (!row || row.status !== "active") {
      throw Object.assign(new Error("Device token revoked or invalid"), { statusCode: 401 });
    }
    if (expectedDeviceId && row.id !== expectedDeviceId) {
      throw Object.assign(new Error("Device token does not match deviceId"), { statusCode: 403 });
    }
    const auth = { device_id: row.id, family_id: row.family_id, platform: row.platform };
    req.deviceAuth = auth;
    return auth;
  }

  function compileAndActivatePolicyRow(policyId: string, actorId: string): SignedPolicyBundle {
    const row = db
      .prepare(
        `SELECT id, family_id, profile_id, version, config_json FROM policies WHERE id = ?`
      )
      .get(policyId) as
      | { id: string; family_id: string; profile_id: string; version: number; config_json: string }
      | undefined;
    if (!row) {
      throw Object.assign(new Error("Policy not found"), { statusCode: 404 });
    }
    const parsedConfig = PolicyConfigSchema.parse(JSON.parse(row.config_json));
    const bundle = compileAndSignPolicy({
      policyId: row.id,
      familyId: row.family_id,
      profileId: row.profile_id,
      version: row.version,
      config: parsedConfig,
      privateKeyPem: config.signingKey.privateKeyPem,
      keyId: config.signingKey.keyId,
    });
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE policies SET status = 'archived' WHERE profile_id = ? AND status = 'active' AND id != ?`
    ).run(row.profile_id, row.id);
    db.prepare(
      `UPDATE policies
       SET signed_bundle_json = ?, compiled_hash = ?, status = 'active', effective_at = ?
       WHERE id = ?`
    ).run(JSON.stringify(bundle), bundle.compiled_hash, now, row.id);
    db.prepare(
      `UPDATE child_profiles SET active_policy_id = ?, access_mode = ?, age_band = ? WHERE id = ?`
    ).run(row.id, parsedConfig.access_mode, parsedConfig.age_band, row.profile_id);

    writeAudit(row.family_id, actorId, "POLICY_ACTIVATED", "policy", row.id, {
      profile_id: row.profile_id,
      version: row.version,
      compiled_hash: bundle.compiled_hash,
    });
    return bundle;
  }

  function createDefaultPolicyForProfile(
    familyId: string,
    profileId: string,
    ageBand: AgeBand,
    accessMode: "strict" | "guided" | "flexible",
    actorId: string,
    extraConfig: Partial<PolicyConfig> = {}
  ): { policyId: string; bundle: SignedPolicyBundle } {
    const policyId = newId("pol");
    const policyConfig: PolicyConfig = PolicyConfigSchema.parse({
      age_band: ageBand,
      access_mode: accessMode,
      ai_origin_policy: defaultAiOriginPolicyForAgeBand(ageBand),
      rules: [
        {
          id: newId("rul"),
          dimension: "channel",
          value: "UC_PBS_KIDS",
          action: "allow",
          author_guardian_id: actorId,
          author_role: "owner",
          owner_override: false,
          enabled: true,
          note: "PBS KIDS curated educational",
        },
        {
          id: newId("rul"),
          dimension: "channel",
          value: "UC_KHAN_ACADEMY_KIDS",
          action: "allow",
          author_guardian_id: actorId,
          author_role: "owner",
          owner_override: false,
          enabled: true,
          note: "Khan Academy Kids",
        },
        {
          id: newId("rul"),
          dimension: "channel",
          value: "UC_KHAN_KIDS",
          action: "allow",
          author_guardian_id: actorId,
          author_role: "owner",
          owner_override: false,
          enabled: true,
          note: "Curated Kids Safe ALGO Educational",
        },
        {
          id: newId("rul"),
          dimension: "channel",
          value: "UC_NATGEO_KIDS",
          action: "allow",
          author_guardian_id: actorId,
          author_role: "owner",
          owner_override: false,
          enabled: true,
          note: "National Geographic Kids",
        },
      ],
      reputation_entries: [
        {
          dimension: "channel",
          value: "UC_AI_SLOP_FARM",
          origin_label: "reputation_synthetic_spam",
          educational: false,
          safety_categories: [],
        },
        {
          dimension: "channel",
          value: "UC_PBS_KIDS",
          origin_label: "verified_human",
          educational: true,
          safety_categories: [],
        },
        {
          dimension: "channel",
          value: "UC_KHAN_ACADEMY_KIDS",
          origin_label: "verified_human",
          educational: true,
          safety_categories: [],
        },
      ],
      ...extraConfig,
    });

    db.prepare(
      `INSERT INTO policies (id, family_id, profile_id, version, config_json, status, created_by, created_at)
       VALUES (?, ?, ?, 1, ?, 'draft', ?, ?)`
    ).run(
      policyId,
      familyId,
      profileId,
      JSON.stringify(policyConfig),
      actorId,
      new Date().toISOString()
    );

    const bundle = compileAndActivatePolicyRow(policyId, actorId);
    return { policyId, bundle };
  }

  function issueAuthTokens(userId: string, email: string, familyId: string, role: "owner" | "co_parent") {
    const access_token = signJwt({ sub: userId, email, family_id: familyId, role }, config.jwtSecret, 900);
    const refresh_token = generateOpaqueToken(32);
    const tokenFamily = newId("rfam");
    const expiresAt = new Date(Date.now() + 14 * 86400 * 1000).toISOString();
    db.prepare(
      `INSERT INTO refresh_tokens (id, token_hash, user_id, family_id, token_family, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(newId("rt"), sha256(refresh_token), userId, familyId, tokenFamily, expiresAt, new Date().toISOString());
    return { access_token, refresh_token, token_type: "Bearer", expires_in: 900 };
  }

  // Error handler for Zod & domain errors
  app.setErrorHandler((err: unknown, _req, reply) => {
    if (err instanceof z.ZodError) {
      return reply.status(400).send({ error: "VALIDATION_ERROR", details: err.flatten() });
    }
    const e = err as { statusCode?: number; message?: string };
    const status = e.statusCode ?? 500;
    return reply.status(status).send({ error: e.message ?? "Internal server error" });
  });

  // Health & Keys
  app.get("/healthz", async () => ({ status: "ok", service: "csdw-api", version: "2.0.0" }));
  app.get("/readyz", async () => {
    db.prepare("SELECT 1").get();
    return { status: "ready", db: "ok" };
  });
  app.get("/v1/keys/policy-signing", async () => ({
    key_id: config.signingKey.keyId,
    algorithm: "Ed25519",
    public_key_pem: config.signingKey.publicKeyPem,
  }));
  app.get("/v1/openapi.json", async () => ({
    openapi: "3.1.0",
    info: { title: "Child Safety & Digital Wellbeing API", version: "2.0.0" },
    paths: {
      "/healthz": { get: { summary: "Liveness probe" } },
      "/v1/auth/register": { post: { summary: "Register guardian & family" } },
      "/v1/auth/login": { post: { summary: "Login guardian" } },
      "/v1/auth/refresh": { post: { summary: "Rotate refresh token" } },
      "/v1/profiles": { get: { summary: "List child profiles" }, post: { summary: "Create child profile" } },
      "/v1/policies/{policyId}/activate": { post: { summary: "Compile, Ed25519-sign, and activate policy" } },
      "/v1/devices/pairing-sessions": { post: { summary: "Create 6-digit shared-device pairing session" } },
      "/v1/devices/enrol": { post: { summary: "Enrol child device with pairing code" } },
      "/v1/devices/{deviceId}/policy": { get: { summary: "Fetch signed policy bundle for active profile" } },
      "/v1/approval-requests": { get: { summary: "List approval requests" }, post: { summary: "Submit child approval request" } },
      "/v1/reports/coverage": { get: { summary: "Observed device protection coverage" } },
      "/v1/privacy/export": { get: { summary: "PIPEDA / Law 25 family data export" } },
    },
  }));

  // 1. Auth
  app.post("/v1/auth/register", async (req, reply) => {
    const body = z
      .object({
        email: z.string().email(),
        password: z.string().min(8),
        display_name: z.string().min(1).max(80),
        family_name: z.string().min(1).max(80).default("My Family"),
        region: z.string().default("CA"),
      })
      .parse(req.body);

    const email = body.email.trim().toLowerCase();
    const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
    if (existing) {
      return reply.status(409).send({ error: "Email already registered" });
    }

    const now = new Date().toISOString();
    const userId = newId("usr");
    const familyId = newId("fam");

    db.prepare(
      `INSERT INTO users (id, email, display_name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)`
    ).run(userId, email, body.display_name, hashPassword(body.password), now);
    db.prepare(
      `INSERT INTO families (id, name, owner_user_id, region, plan, status, created_at) VALUES (?, ?, ?, ?, 'family_trial', 'active', ?)`
    ).run(familyId, body.family_name, userId, body.region, now);
    db.prepare(
      `INSERT INTO guardian_memberships (id, family_id, user_id, role, permissions_json, consent_state, created_at)
       VALUES (?, ?, ?, 'owner', ?, 'granted', ?)`
    ).run(newId("gm"), familyId, userId, JSON.stringify(["*"]), now);
    db.prepare(
      `INSERT INTO consent_records (id, family_id, subject_scope, purpose, version, granted_by, granted_at)
       VALUES (?, ?, 'family', 'child_safety_policy_enforcement', '2.0', ?, ?)`
    ).run(newId("cns"), familyId, userId, now);

    writeAudit(familyId, userId, "FAMILY_CREATED", "family", familyId, { region: body.region });
    const tokens = issueAuthTokens(userId, email, familyId, "owner");

    return reply.status(201).send({
      user: { id: userId, email, display_name: body.display_name, role: "owner" },
      family: { id: familyId, name: body.family_name, region: body.region, plan: "family_trial" },
      ...tokens,
    });
  });

  app.post("/v1/auth/login", async (req, reply) => {
    const body = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(req.body);
    const email = body.email.trim().toLowerCase();
    const user = db
      .prepare("SELECT id, email, display_name, password_hash FROM users WHERE email = ?")
      .get(email) as { id: string; email: string; display_name: string; password_hash: string } | undefined;

    if (!user || !verifyPassword(body.password, user.password_hash)) {
      return reply.status(401).send({ error: "Invalid email or password" });
    }

    const membership = db
      .prepare(
        `SELECT gm.family_id, gm.role, f.name as family_name, f.region, f.plan
         FROM guardian_memberships gm JOIN families f ON f.id = gm.family_id
         WHERE gm.user_id = ? LIMIT 1`
      )
      .get(user.id) as
      | { family_id: string; role: "owner" | "co_parent"; family_name: string; region: string; plan: string }
      | undefined;

    if (!membership) {
      return reply.status(403).send({ error: "No active family membership" });
    }

    const tokens = issueAuthTokens(user.id, user.email, membership.family_id, membership.role);
    return {
      user: { id: user.id, email: user.email, display_name: user.display_name, role: membership.role },
      family: {
        id: membership.family_id,
        name: membership.family_name,
        region: membership.region,
        plan: membership.plan,
      },
      ...tokens,
    };
  });

  app.post("/v1/auth/refresh", async (req, reply) => {
    const body = z.object({ refresh_token: z.string().min(1) }).parse(req.body);
    const hash = sha256(body.refresh_token);
    const row = db
      .prepare(
        `SELECT id, user_id, family_id, token_family, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = ?`
      )
      .get(hash) as
      | {
          id: string;
          user_id: string;
          family_id: string;
          token_family: string;
          expires_at: string;
          revoked_at: string | null;
        }
      | undefined;

    if (!row) {
      return reply.status(401).send({ error: "Invalid refresh token" });
    }
    if (row.revoked_at) {
      // Reuse detection: revoke entire token family
      db.prepare("UPDATE refresh_tokens SET revoked_at = ? WHERE token_family = ?").run(
        new Date().toISOString(),
        row.token_family
      );
      return reply.status(401).send({ error: "Refresh token reuse detected; session revoked" });
    }
    if (Date.parse(row.expires_at) < Date.now()) {
      return reply.status(401).send({ error: "Refresh token expired" });
    }

    const now = new Date().toISOString();
    db.prepare("UPDATE refresh_tokens SET revoked_at = ? WHERE id = ?").run(now, row.id);

    const user = db.prepare("SELECT email FROM users WHERE id = ?").get(row.user_id) as { email: string };
    const gm = db
      .prepare("SELECT role FROM guardian_memberships WHERE family_id = ? AND user_id = ?")
      .get(row.family_id, row.user_id) as { role: "owner" | "co_parent" };

    const access_token = signJwt(
      { sub: row.user_id, email: user.email, family_id: row.family_id, role: gm.role },
      config.jwtSecret,
      900
    );
    const newRefresh = generateOpaqueToken(32);
    db.prepare(
      `INSERT INTO refresh_tokens (id, token_hash, user_id, family_id, token_family, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId("rt"),
      sha256(newRefresh),
      row.user_id,
      row.family_id,
      row.token_family,
      new Date(Date.now() + 14 * 86400 * 1000).toISOString(),
      now
    );

    return { access_token, refresh_token: newRefresh, token_type: "Bearer", expires_in: 900 };
  });

  app.post("/v1/auth/logout", async (req) => {
    const body = z.object({ refresh_token: z.string().optional() }).parse(req.body ?? {});
    if (body.refresh_token) {
      db.prepare("UPDATE refresh_tokens SET revoked_at = ? WHERE token_hash = ?").run(
        new Date().toISOString(),
        sha256(body.refresh_token)
      );
    }
    return { logged_out: true };
  });

  app.get("/v1/auth/me", async (req) => {
    const g = requireGuardian(req);
    const user = db.prepare("SELECT id, email, display_name FROM users WHERE id = ?").get(g.sub);
    const family = db
      .prepare("SELECT id, name, region, plan, status FROM families WHERE id = ?")
      .get(g.family_id);
    return { user, role: g.role, family };
  });

  // 2. Families & Co-Parents
  app.get("/v1/families/:familyId", async (req, reply) => {
    const g = requireGuardian(req);
    const { familyId } = req.params as { familyId: string };
    if (familyId !== g.family_id) return reply.status(403).send({ error: "Forbidden" });
    const family = db.prepare("SELECT * FROM families WHERE id = ?").get(familyId);
    const guardians = db
      .prepare(
        `SELECT gm.user_id, gm.role, gm.permissions_json, gm.consent_state, u.email, u.display_name
         FROM guardian_memberships gm JOIN users u ON u.id = gm.user_id WHERE gm.family_id = ?`
      )
      .all(familyId);
    return { family, guardians };
  });

  app.post("/v1/families/:familyId/guardians", async (req, reply) => {
    const g = requireGuardian(req);
    const { familyId } = req.params as { familyId: string };
    if (familyId !== g.family_id || g.role !== "owner") {
      return reply.status(403).send({ error: "Only the family owner can add co-parents" });
    }
    const body = z
      .object({
        email: z.string().email(),
        display_name: z.string().min(1),
        password: z.string().min(8),
        permissions: z.array(z.string()).default(["policy:edit", "approvals:resolve", "coverage:read"]),
      })
      .parse(req.body);

    const email = body.email.trim().toLowerCase();
    let userRow = db.prepare("SELECT id FROM users WHERE email = ?").get(email) as { id: string } | undefined;
    const now = new Date().toISOString();
    if (!userRow) {
      const uid = newId("usr");
      db.prepare(
        `INSERT INTO users (id, email, display_name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)`
      ).run(uid, email, body.display_name, hashPassword(body.password), now);
      userRow = { id: uid };
    }

    db.prepare(
      `INSERT OR REPLACE INTO guardian_memberships (id, family_id, user_id, role, permissions_json, consent_state, created_at)
       VALUES (?, ?, ?, 'co_parent', ?, 'granted', ?)`
    ).run(newId("gm"), familyId, userRow.id, JSON.stringify(body.permissions), now);

    writeAudit(familyId, g.sub, "COPARENT_ADDED", "guardian", userRow.id, { email });
    return reply.status(201).send({ user_id: userRow.id, email, role: "co_parent", permissions: body.permissions });
  });

  // 3. Child Profiles
  app.get("/v1/profiles", async (req) => {
    const g = requireGuardian(req);
    const profiles = db
      .prepare("SELECT * FROM child_profiles WHERE family_id = ? ORDER BY created_at ASC")
      .all(g.family_id);
    return { profiles };
  });

  app.post("/v1/profiles", async (req, reply) => {
    const g = requireGuardian(req);
    const body = z
      .object({
        display_name: z.string().min(1).max(60),
        age_band: AgeBandSchema,
        access_mode: AccessModeSchema.optional(),
        locale: z.string().default("en-CA"),
      })
      .parse(req.body);

    const accessMode = body.access_mode ?? defaultAccessModeForAgeBand(body.age_band);
    const profileId = newId("prf");
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO child_profiles (id, family_id, display_name, age_band, access_mode, locale, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?)`
    ).run(profileId, g.family_id, body.display_name, body.age_band, accessMode, body.locale, now);

    const { policyId, bundle } = createDefaultPolicyForProfile(
      g.family_id,
      profileId,
      body.age_band,
      accessMode,
      g.sub
    );

    writeAudit(g.family_id, g.sub, "PROFILE_CREATED", "child_profile", profileId, {
      age_band: body.age_band,
      access_mode: accessMode,
    });

    const profile = db.prepare("SELECT * FROM child_profiles WHERE id = ?").get(profileId);
    return reply.status(201).send({ profile, active_policy_id: policyId, signed_bundle: bundle });
  });

  app.get("/v1/profiles/:profileId", async (req, reply) => {
    const g = requireGuardian(req);
    const { profileId } = req.params as { profileId: string };
    const profile = db
      .prepare("SELECT * FROM child_profiles WHERE id = ? AND family_id = ?")
      .get(profileId, g.family_id);
    if (!profile) return reply.status(404).send({ error: "Profile not found" });
    return { profile };
  });

  app.patch("/v1/profiles/:profileId", async (req, reply) => {
    const g = requireGuardian(req);
    const { profileId } = req.params as { profileId: string };
    const existing = db
      .prepare("SELECT * FROM child_profiles WHERE id = ? AND family_id = ?")
      .get(profileId, g.family_id) as Record<string, string> | undefined;
    if (!existing) return reply.status(404).send({ error: "Profile not found" });

    const body = z
      .object({
        display_name: z.string().min(1).max(60).optional(),
        age_band: AgeBandSchema.optional(),
        access_mode: AccessModeSchema.optional(),
        locale: z.string().optional(),
      })
      .parse(req.body);

    db.prepare(
      `UPDATE child_profiles
       SET display_name = ?, age_band = ?, access_mode = ?, locale = ?
       WHERE id = ?`
    ).run(
      body.display_name ?? existing.display_name ?? "",
      body.age_band ?? existing.age_band ?? "8-12",
      body.access_mode ?? existing.access_mode ?? "guided",
      body.locale ?? existing.locale ?? "en-CA",
      profileId
    );
    writeAudit(g.family_id, g.sub, "PROFILE_UPDATED", "child_profile", profileId, body);
    return { profile: db.prepare("SELECT * FROM child_profiles WHERE id = ?").get(profileId) };
  });

  app.delete("/v1/profiles/:profileId", async (req, reply) => {
    const g = requireGuardian(req);
    const { profileId } = req.params as { profileId: string };
    const existing = db
      .prepare("SELECT id FROM child_profiles WHERE id = ? AND family_id = ?")
      .get(profileId, g.family_id);
    if (!existing) return reply.status(404).send({ error: "Profile not found" });

    db.prepare("DELETE FROM child_profiles WHERE id = ?").run(profileId);
    writeAudit(g.family_id, g.sub, "PROFILE_CASCADE_DELETED", "child_profile", profileId);
    return { deleted: true, profile_id: profileId };
  });

  // 4. Policies (Create, Compile, Activate, Preview)
  app.get("/v1/profiles/:profileId/policies/current", async (req, reply) => {
    const g = requireGuardian(req);
    const { profileId } = req.params as { profileId: string };
    const row = db
      .prepare(
        `SELECT * FROM policies WHERE profile_id = ? AND family_id = ? AND status = 'active' ORDER BY version DESC LIMIT 1`
      )
      .get(profileId, g.family_id) as Record<string, string | number | null> | undefined;
    if (!row) return reply.status(404).send({ error: "No active policy found" });
    return {
      policy: {
        id: row.id,
        profile_id: row.profile_id,
        version: row.version,
        status: row.status,
        compiled_hash: row.compiled_hash,
        effective_at: row.effective_at,
        config: JSON.parse(String(row.config_json)),
      },
      signed_bundle: row.signed_bundle_json ? JSON.parse(String(row.signed_bundle_json)) : null,
    };
  });

  app.post("/v1/profiles/:profileId/policies", async (req, reply) => {
    const g = requireGuardian(req);
    const { profileId } = req.params as { profileId: string };
    const profile = db
      .prepare("SELECT id FROM child_profiles WHERE id = ? AND family_id = ?")
      .get(profileId, g.family_id);
    if (!profile) return reply.status(404).send({ error: "Profile not found" });

    const body = z
      .object({
        config: PolicyConfigSchema,
        activate: z.boolean().default(false),
      })
      .parse(req.body);

    // Stamp guardian role on rules without explicit author
    const stampedRules = body.config.rules.map((r) => ({
      ...r,
      author_guardian_id: r.author_guardian_id ?? g.sub,
      author_role: r.author_guardian_id ? r.author_role : g.role,
      owner_override: g.role === "owner" ? r.owner_override : false,
    }));
    const stampedConfig = { ...body.config, rules: stampedRules };

    const maxVer = db
      .prepare("SELECT COALESCE(MAX(version), 0) as v FROM policies WHERE profile_id = ?")
      .get(profileId) as { v: number };
    const version = maxVer.v + 1;
    const policyId = newId("pol");

    db.prepare(
      `INSERT INTO policies (id, family_id, profile_id, version, config_json, status, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, 'draft', ?, ?)`
    ).run(
      policyId,
      g.family_id,
      profileId,
      version,
      JSON.stringify(stampedConfig),
      g.sub,
      new Date().toISOString()
    );

    let signedBundle: SignedPolicyBundle | null = null;
    if (body.activate) {
      signedBundle = compileAndActivatePolicyRow(policyId, g.sub);
    }

    return reply.status(201).send({
      policy_id: policyId,
      version,
      status: body.activate ? "active" : "draft",
      signed_bundle: signedBundle,
    });
  });

  app.post("/v1/policies/:policyId/compile", async (req, reply) => {
    const g = requireGuardian(req);
    const { policyId } = req.params as { policyId: string };
    const row = db
      .prepare("SELECT * FROM policies WHERE id = ? AND family_id = ?")
      .get(policyId, g.family_id) as
      | { id: string; family_id: string; profile_id: string; version: number; config_json: string }
      | undefined;
    if (!row) return reply.status(404).send({ error: "Policy not found" });

    const bundle = compileAndSignPolicy({
      policyId: row.id,
      familyId: row.family_id,
      profileId: row.profile_id,
      version: row.version,
      config: PolicyConfigSchema.parse(JSON.parse(row.config_json)),
      privateKeyPem: config.signingKey.privateKeyPem,
      keyId: config.signingKey.keyId,
    });
    db.prepare(
      `UPDATE policies SET signed_bundle_json = ?, compiled_hash = ?, status = CASE WHEN status = 'draft' THEN 'compiled' ELSE status END WHERE id = ?`
    ).run(JSON.stringify(bundle), bundle.compiled_hash, row.id);
    return { signed_bundle: bundle };
  });

  app.post("/v1/policies/:policyId/activate", async (req, reply) => {
    const g = requireGuardian(req);
    const { policyId } = req.params as { policyId: string };
    const row = db
      .prepare("SELECT id FROM policies WHERE id = ? AND family_id = ?")
      .get(policyId, g.family_id);
    if (!row) return reply.status(404).send({ error: "Policy not found" });

    const bundle = compileAndActivatePolicyRow(policyId, g.sub);
    return { activated: true, signed_bundle: bundle };
  });

  app.post("/v1/policies/:policyId/preview", async (req, reply) => {
    const g = requireGuardian(req);
    const { policyId } = req.params as { policyId: string };
    const row = db
      .prepare("SELECT * FROM policies WHERE id = ? AND family_id = ?")
      .get(policyId, g.family_id) as
      | { id: string; family_id: string; profile_id: string; version: number; config_json: string }
      | undefined;
    if (!row) return reply.status(404).send({ error: "Policy not found" });

    const body = z
      .object({
        samples: z.array(EvaluationInputSchema).optional(),
      })
      .parse(req.body ?? {});

    const bundle = compileAndSignPolicy({
      policyId: row.id,
      familyId: row.family_id,
      profileId: row.profile_id,
      version: row.version,
      config: PolicyConfigSchema.parse(JSON.parse(row.config_json)),
      privateKeyPem: config.signingKey.privateKeyPem,
      keyId: config.signingKey.keyId,
    });

    const nowIso = new Date().toISOString();
    const defaultSamples = [
      {
        label: "Approved Educational Channel (PBS KIDS)",
        input: EvaluationInputSchema.parse({
          platform: "youtube_web",
          surface: "watch",
          channel_id: "UC_PBS_KIDS",
          topics: ["science"],
          now_utc: nowIso,
          local_hour: 15,
        }),
      },
      {
        label: "YouTube Shorts Surface",
        input: EvaluationInputSchema.parse({
          platform: "youtube_web",
          surface: "shorts",
          channel_id: "UC_ANY",
          now_utc: nowIso,
          local_hour: 15,
        }),
      },
      {
        label: "Disclosed AI Video (Non-Educational)",
        input: EvaluationInputSchema.parse({
          platform: "youtube_web",
          surface: "watch",
          channel_id: "UC_AI_ENTERTAINMENT",
          disclosed_ai_origin: true,
          is_educational: false,
          now_utc: nowIso,
          local_hour: 15,
        }),
      },
      {
        label: "Known Synthetic-Spam Farm Channel",
        input: EvaluationInputSchema.parse({
          platform: "youtube_web",
          surface: "watch",
          channel_id: "UC_AI_SLOP_FARM",
          now_utc: nowIso,
          local_hour: 15,
        }),
      },
      {
        label: "Unknown Creator (Online)",
        input: EvaluationInputSchema.parse({
          platform: "child_web_player",
          surface: "watch",
          channel_id: "UC_RANDOM_VLOG",
          now_utc: nowIso,
          local_hour: 15,
        }),
      },
      {
        label: "Bedtime Watch Attempt (21:30)",
        input: EvaluationInputSchema.parse({
          platform: "child_web_player",
          surface: "watch",
          channel_id: "UC_PBS_KIDS",
          now_utc: nowIso,
          local_hour: 21,
        }),
      },
    ];

    const results = body.samples
      ? body.samples.map((s, idx) => ({
          label: `Sample ${idx + 1}`,
          result: evaluatePolicy(bundle.payload, s),
        }))
      : defaultSamples.map((s) => ({
          label: s.label,
          result: evaluatePolicy(bundle.payload, s.input),
        }));

    return {
      policy_id: row.id,
      version: row.version,
      unsupported_notice: [
        "Native iOS/Android YouTube in-app video filtering is Unsupported; use Curated Child Player on mobile.",
      ],
      preview_results: results,
    };
  });

  // 5. Shared Devices, Pairing & Capabilities
  app.post("/v1/devices/pairing-sessions", async (req, reply) => {
    const g = requireGuardian(req);
    const body = z
      .object({
        profile_ids: z.array(z.string().min(1)).min(1),
        tamper_pin: z.string().regex(/^\d{4,8}$/, "Tamper PIN must be 4-8 digits"),
      })
      .parse(req.body);

    for (const pid of body.profile_ids) {
      const exists = db
        .prepare("SELECT id FROM child_profiles WHERE id = ? AND family_id = ?")
        .get(pid, g.family_id);
      if (!exists) return reply.status(404).send({ error: `Profile ${pid} not found` });
    }

    const code = generatePairingCode();
    const id = newId("pair");
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    db.prepare(
      `INSERT INTO pairing_sessions (id, code, family_id, initial_profile_ids_json, tamper_pin_hash, created_by, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      code,
      g.family_id,
      JSON.stringify(body.profile_ids),
      hashPassword(body.tamper_pin),
      g.sub,
      expiresAt,
      new Date().toISOString()
    );

    writeAudit(g.family_id, g.sub, "PAIRING_SESSION_CREATED", "pairing_session", id, {
      profile_count: body.profile_ids.length,
    });
    return reply.status(201).send({ pairing_session_id: id, code, expires_at: expiresAt });
  });

  app.post("/v1/devices/enrol", async (req, reply) => {
    const body = z
      .object({
        code: z.string().length(6),
        display_name: z.string().min(1).max(80),
        platform: PlatformSchema,
        app_version: z.string().default("2.0.0"),
      })
      .parse(req.body);

    const session = db
      .prepare("SELECT * FROM pairing_sessions WHERE code = ?")
      .get(body.code) as
      | {
          id: string;
          family_id: string;
          initial_profile_ids_json: string;
          tamper_pin_hash: string;
          expires_at: string;
          claimed_device_id: string | null;
        }
      | undefined;

    if (!session || session.claimed_device_id || Date.parse(session.expires_at) < Date.now()) {
      return reply.status(400).send({ error: "Invalid, used, or expired pairing code" });
    }

    const deviceId = newId("dev");
    const deviceToken = generateOpaqueToken(32);
    const now = new Date().toISOString();
    const profileIds = JSON.parse(session.initial_profile_ids_json) as string[];

    db.prepare(
      `INSERT INTO devices (id, family_id, display_name, platform, app_version, token_hash, tamper_pin_hash, capability_state, capabilities_json, last_seen_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`
    ).run(
      deviceId,
      session.family_id,
      body.display_name,
      body.platform,
      body.app_version,
      sha256(deviceToken),
      session.tamper_pin_hash,
      JSON.stringify({
        youtube_web_shorts_filter: body.platform === "chrome_extension" || body.platform === "youtube_web" ? "active" : "unsupported",
        curated_child_player: body.platform === "child_web_player" ? "active" : "unsupported",
        native_youtube_app_filter: "unsupported",
      }),
      now,
      now
    );

    profileIds.forEach((pid, idx) => {
      db.prepare(
        `INSERT INTO device_profile_bindings (id, device_id, profile_id, is_active, created_at)
         VALUES (?, ?, ?, ?, ?)`
      ).run(newId("dpb"), deviceId, pid, idx === 0 ? 1 : 0, now);
    });

    db.prepare("UPDATE pairing_sessions SET claimed_device_id = ? WHERE id = ?").run(deviceId, session.id);
    writeAudit(session.family_id, deviceId, "DEVICE_ENROLLED", "device", deviceId, {
      platform: body.platform,
      bound_profiles: profileIds,
    });

    const boundProfiles = db
      .prepare(
        `SELECT cp.id, cp.display_name, cp.age_band, cp.access_mode, dpb.is_active
         FROM device_profile_bindings dpb JOIN child_profiles cp ON cp.id = dpb.profile_id
         WHERE dpb.device_id = ?`
      )
      .all(deviceId);

    return reply.status(201).send({
      device_id: deviceId,
      family_id: session.family_id,
      device_token: deviceToken,
      server_time_utc: now,
      policy_signing_public_key_pem: config.signingKey.publicKeyPem,
      bound_profiles: boundProfiles,
    });
  });

  app.get("/v1/devices", async (req) => {
    const g = requireGuardian(req);
    const devices = db
      .prepare(
        `SELECT id, display_name, platform, app_version, capability_state, capabilities_json, last_seen_at, last_policy_version, clock_tamper_flagged, status, revoked_at, created_at
         FROM devices WHERE family_id = ? ORDER BY created_at DESC`
      )
      .all(g.family_id) as Array<Record<string, unknown>>;

    const enriched = devices.map((d) => {
      const bindings = db
        .prepare(
          `SELECT cp.id as profile_id, cp.display_name, cp.age_band, cp.access_mode, dpb.is_active
           FROM device_profile_bindings dpb JOIN child_profiles cp ON cp.id = dpb.profile_id
           WHERE dpb.device_id = ?`
        )
        .all(String(d.id));
      return {
        ...d,
        capabilities: JSON.parse(String(d.capabilities_json ?? "{}")),
        clock_tamper_flagged: Boolean(d.clock_tamper_flagged),
        bound_profiles: bindings,
      };
    });
    return { devices: enriched };
  });

  app.post("/v1/devices/:deviceId/bindings", async (req, reply) => {
    const g = requireGuardian(req);
    const { deviceId } = req.params as { deviceId: string };
    const body = z.object({ profile_id: z.string().min(1) }).parse(req.body);
    const dev = db
      .prepare("SELECT id FROM devices WHERE id = ? AND family_id = ?")
      .get(deviceId, g.family_id);
    const prf = db
      .prepare("SELECT id FROM child_profiles WHERE id = ? AND family_id = ?")
      .get(body.profile_id, g.family_id);
    if (!dev || !prf) return reply.status(404).send({ error: "Device or profile not found" });

    db.prepare(
      `INSERT OR IGNORE INTO device_profile_bindings (id, device_id, profile_id, is_active, created_at)
       VALUES (?, ?, ?, 0, ?)`
    ).run(newId("dpb"), deviceId, body.profile_id, new Date().toISOString());
    return reply.status(201).send({ bound: true, device_id: deviceId, profile_id: body.profile_id });
  });

  app.post("/v1/devices/:deviceId/switch-profile", async (req, reply) => {
    const { deviceId } = req.params as { deviceId: string };
    requireDevice(req, deviceId);
    const body = z
      .object({
        profile_id: z.string().min(1),
        tamper_pin: z.string().optional(),
      })
      .parse(req.body);

    const target = db
      .prepare(
        `SELECT cp.id, cp.age_band FROM device_profile_bindings dpb
         JOIN child_profiles cp ON cp.id = dpb.profile_id
         WHERE dpb.device_id = ? AND dpb.profile_id = ?`
      )
      .get(deviceId, body.profile_id) as { id: string; age_band: string } | undefined;
    if (!target) return reply.status(404).send({ error: "Profile not bound to this device" });

    const current = db
      .prepare(
        `SELECT cp.age_band FROM device_profile_bindings dpb
         JOIN child_profiles cp ON cp.id = dpb.profile_id
         WHERE dpb.device_id = ? AND dpb.is_active = 1`
      )
      .get(deviceId) as { age_band: string } | undefined;

    if (current && (AGE_RANK[target.age_band] ?? 0) > (AGE_RANK[current.age_band] ?? 0)) {
      const dev = db.prepare("SELECT tamper_pin_hash FROM devices WHERE id = ?").get(deviceId) as {
        tamper_pin_hash: string;
      };
      if (!body.tamper_pin || !verifyPassword(body.tamper_pin, dev.tamper_pin_hash)) {
        return reply
          .status(403)
          .send({ error: "Guardian tamper PIN required to switch to an older age-band profile" });
      }
    }

    db.prepare("UPDATE device_profile_bindings SET is_active = 0 WHERE device_id = ?").run(deviceId);
    db.prepare(
      "UPDATE device_profile_bindings SET is_active = 1 WHERE device_id = ? AND profile_id = ?"
    ).run(deviceId, body.profile_id);

    return { switched: true, active_profile_id: body.profile_id };
  });

  app.get("/v1/devices/:deviceId/policy", async (req, reply) => {
    const { deviceId } = req.params as { deviceId: string };
    const devAuth = requireDevice(req, deviceId);

    const activeBinding = db
      .prepare(
        `SELECT cp.id as profile_id, cp.display_name, cp.age_band, cp.access_mode, cp.active_policy_id
         FROM device_profile_bindings dpb JOIN child_profiles cp ON cp.id = dpb.profile_id
         WHERE dpb.device_id = ? AND dpb.is_active = 1 LIMIT 1`
      )
      .get(deviceId) as
      | {
          profile_id: string;
          display_name: string;
          age_band: string;
          access_mode: string;
          active_policy_id: string | null;
        }
      | undefined;

    if (!activeBinding?.active_policy_id) {
      return reply.status(404).send({ error: "No active policy for this device" });
    }

    const pol = db
      .prepare("SELECT version, signed_bundle_json FROM policies WHERE id = ? AND family_id = ?")
      .get(activeBinding.active_policy_id, devAuth.family_id) as
      | { version: number; signed_bundle_json: string }
      | undefined;

    if (!pol?.signed_bundle_json) {
      return reply.status(404).send({ error: "Compiled signed policy unavailable" });
    }

    const now = new Date().toISOString();
    db.prepare("UPDATE devices SET last_seen_at = ?, last_policy_version = ? WHERE id = ?").run(
      now,
      pol.version,
      deviceId
    );

    const allBindings = db
      .prepare(
        `SELECT cp.id as profile_id, cp.display_name, cp.age_band, cp.access_mode, dpb.is_active
         FROM device_profile_bindings dpb JOIN child_profiles cp ON cp.id = dpb.profile_id
         WHERE dpb.device_id = ?`
      )
      .all(deviceId);

    const devRow = db
      .prepare("SELECT capability_state FROM devices WHERE id = ?")
      .get(deviceId) as { capability_state: string } | undefined;

    return {
      server_time_utc: now,
      device_paused: devRow?.capability_state === "paused",
      active_profile: {
        id: activeBinding.profile_id,
        display_name: activeBinding.display_name,
        age_band: activeBinding.age_band,
        access_mode: activeBinding.access_mode,
      },
      bound_profiles: allBindings,
      signed_bundle: JSON.parse(pol.signed_bundle_json),
    };
  });

  app.post("/v1/devices/:deviceId/pause", async (req, reply) => {
    const g = requireGuardian(req);
    const { deviceId } = req.params as { deviceId: string };
    const body = z.object({ paused: z.boolean() }).parse(req.body);
    const dev = db
      .prepare("SELECT id, display_name FROM devices WHERE id = ? AND family_id = ?")
      .get(deviceId, g.family_id) as { id: string; display_name: string } | undefined;
    if (!dev) return reply.status(404).send({ error: "Device not found" });

    const nextState = body.paused ? "paused" : "active";
    db.prepare("UPDATE devices SET capability_state = ? WHERE id = ?").run(nextState, deviceId);
    writeAudit(g.family_id, g.sub, body.paused ? "DEVICE_PAUSED_REMOTE" : "DEVICE_RESUMED_REMOTE", "device", deviceId, {
      display_name: dev.display_name,
    });
    return { device_id: deviceId, paused: body.paused, capability_state: nextState };
  });

  app.post("/v1/devices/:deviceId/heartbeat", async (req) => {
    const { deviceId } = req.params as { deviceId: string };
    const devAuth = requireDevice(req, deviceId);
    const body = z
      .object({
        device_wall_time_utc: z.string().datetime().optional(),
        policy_version: z.number().int().optional(),
        capability_state: CapabilityStateSchema.optional(),
      })
      .parse(req.body ?? {});

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    let clockTamper = false;
    if (body.device_wall_time_utc) {
      const driftMs = nowMs - Date.parse(body.device_wall_time_utc);
      if (driftMs > 5 * 60 * 1000) {
        clockTamper = true;
      }
    }

    const nextState = clockTamper ? "stale_policy" : body.capability_state ?? "active";
    db.prepare(
      `UPDATE devices
       SET last_seen_at = ?, last_policy_version = COALESCE(?, last_policy_version),
           capability_state = ?, clock_tamper_flagged = ?
       WHERE id = ?`
    ).run(nowIso, body.policy_version ?? null, nextState, clockTamper ? 1 : 0, deviceId);

    if (clockTamper) {
      writeAudit(devAuth.family_id, deviceId, "CLOCK_TAMPER_SUSPECTED", "device", deviceId, {
        reported_wall_time: body.device_wall_time_utc,
        server_time_utc: nowIso,
      });
    }

    return { server_time_utc: nowIso, clock_tamper_suspected: clockTamper, capability_state: nextState };
  });

  app.post("/v1/devices/:deviceId/capabilities", async (req) => {
    const { deviceId } = req.params as { deviceId: string };
    const devAuth = requireDevice(req, deviceId);
    const body = z
      .object({
        capability_state: CapabilityStateSchema,
        capabilities: z.record(CapabilityStateSchema),
      })
      .parse(req.body);

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE devices SET capability_state = ?, capabilities_json = ?, last_seen_at = ? WHERE id = ?`
    ).run(body.capability_state, JSON.stringify(body.capabilities), now, deviceId);

    if (["paused", "needs_permission", "error"].includes(body.capability_state)) {
      writeAudit(devAuth.family_id, deviceId, "PROTECTION_DISABLED", "device", deviceId, {
        capability_state: body.capability_state,
      });
    }

    return { updated: true, capability_state: body.capability_state };
  });

  app.post("/v1/devices/:deviceId/revoke", async (req, reply) => {
    const g = requireGuardian(req);
    const { deviceId } = req.params as { deviceId: string };
    const dev = db
      .prepare("SELECT id FROM devices WHERE id = ? AND family_id = ?")
      .get(deviceId, g.family_id);
    if (!dev) return reply.status(404).send({ error: "Device not found" });

    const now = new Date().toISOString();
    db.prepare("UPDATE devices SET status = 'revoked', revoked_at = ?, capability_state = 'paused' WHERE id = ?").run(
      now,
      deviceId
    );
    writeAudit(g.family_id, g.sub, "DEVICE_REVOKED", "device", deviceId);
    return { revoked: true, device_id: deviceId };
  });

  // 6. Decisions & Privacy-Minimal Telemetry
  app.post("/v1/decisions/evaluate", async (req, reply) => {
    const body = z
      .object({
        profile_id: z.string().min(1),
        input: EvaluationInputSchema,
      })
      .parse(req.body);

    let familyId: string;
    if (req.headers["x-device-token"] || req.headers.authorization?.startsWith("Device ")) {
      familyId = requireDevice(req).family_id;
    } else {
      familyId = requireGuardian(req).family_id;
    }

    const row = db
      .prepare(
        `SELECT signed_bundle_json FROM policies
         WHERE profile_id = ? AND family_id = ? AND status = 'active'
         ORDER BY version DESC LIMIT 1`
      )
      .get(body.profile_id, familyId) as { signed_bundle_json: string } | undefined;

    if (!row?.signed_bundle_json) {
      return reply.status(404).send({ error: "No active policy for profile" });
    }
    const bundle = JSON.parse(row.signed_bundle_json) as SignedPolicyBundle;
    const result = evaluatePolicy(bundle.payload, body.input);
    return { result };
  });

  app.post("/v1/events/batch", async (req) => {
    const devAuth = requireDevice(req);
    const body = z
      .object({
        events: z
          .array(
            z.object({
              profile_id: z.string().min(1),
              adapter_id: z.string().min(1),
              policy_version: z.number().int(),
              decision: z.string().min(1),
              reason_codes: z.array(z.string()),
              origin_label: z.string().default("unknown"),
              occurred_at: z.string().datetime(),
            })
          )
          .max(100),
      })
      .parse(req.body);

    const stmt = db.prepare(
      `INSERT INTO decision_events (id, family_id, profile_id, device_id, adapter_id, policy_version, decision, reason_codes_json, origin_label, occurred_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const ev of body.events) {
      stmt.run(
        newId("evt"),
        devAuth.family_id,
        ev.profile_id,
        devAuth.device_id,
        ev.adapter_id,
        ev.policy_version,
        ev.decision,
        JSON.stringify(ev.reason_codes),
        ev.origin_label,
        ev.occurred_at
      );
    }
    return { ingested: body.events.length };
  });

  // 7. Approval Requests
  app.post("/v1/approval-requests", async (req, reply) => {
    let familyId: string;
    let deviceId: string | null = null;
    if (req.headers["x-device-token"] || req.headers.authorization?.startsWith("Device ")) {
      const dev = requireDevice(req);
      familyId = dev.family_id;
      deviceId = dev.device_id;
    } else {
      familyId = requireGuardian(req).family_id;
    }

    const body = z
      .object({
        profile_id: z.string().min(1),
        dimension: z.enum(["domain", "channel", "video", "app"]),
        resource_reference: z.string().min(1).max(160),
        minimal_context: z.string().min(1).max(240),
      })
      .parse(req.body);

    const prf = db
      .prepare("SELECT id FROM child_profiles WHERE id = ? AND family_id = ?")
      .get(body.profile_id, familyId);
    if (!prf) return reply.status(404).send({ error: "Profile not found" });

    const reqId = newId("apr");
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO approval_requests (id, family_id, profile_id, device_id, dimension, resource_reference, minimal_context, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
    ).run(
      reqId,
      familyId,
      body.profile_id,
      deviceId,
      body.dimension,
      body.resource_reference,
      body.minimal_context,
      now
    );

    return reply.status(201).send({
      approval_request: db.prepare("SELECT * FROM approval_requests WHERE id = ?").get(reqId),
    });
  });

  app.get("/v1/approval-requests", async (req) => {
    const g = requireGuardian(req);
    const requests = db
      .prepare(
        `SELECT ar.*, cp.display_name as profile_name, cp.age_band
         FROM approval_requests ar JOIN child_profiles cp ON cp.id = ar.profile_id
         WHERE ar.family_id = ? ORDER BY ar.created_at DESC`
      )
      .all(g.family_id);
    return { approval_requests: requests };
  });

  app.post("/v1/approval-requests/:requestId/resolve", async (req, reply) => {
    const g = requireGuardian(req);
    const { requestId } = req.params as { requestId: string };
    const body = z
      .object({
        decision: z.enum(["approved", "denied"]),
        scope: z.enum(["one_time", "time_limited", "permanent"]).default("time_limited"),
        duration_hours: z.number().int().min(1).max(168).default(24),
        educational_exception: z.boolean().default(false),
      })
      .parse(req.body);

    const ar = db
      .prepare("SELECT * FROM approval_requests WHERE id = ? AND family_id = ?")
      .get(requestId, g.family_id) as
      | {
          id: string;
          profile_id: string;
          dimension: "domain" | "channel" | "video" | "app";
          resource_reference: string;
          status: string;
        }
      | undefined;
    if (!ar) return reply.status(404).send({ error: "Approval request not found" });

    const now = new Date();
    const expiresAt =
      body.decision === "approved" && body.scope !== "permanent"
        ? new Date(
            now.getTime() + (body.scope === "one_time" ? 1 : body.duration_hours) * 3600 * 1000
          ).toISOString()
        : null;

    db.prepare(
      `UPDATE approval_requests
       SET status = ?, grant_scope = ?, expires_at = ?, resolved_by = ?, resolved_at = ?
       WHERE id = ?`
    ).run(body.decision, body.decision === "approved" ? body.scope : null, expiresAt, g.sub, now.toISOString(), ar.id);

    let updatedBundle: SignedPolicyBundle | null = null;
    if (body.decision === "approved") {
      const currentPol = db
        .prepare(
          `SELECT id, version, config_json FROM policies
           WHERE profile_id = ? AND family_id = ? AND status = 'active'
           ORDER BY version DESC LIMIT 1`
        )
        .get(ar.profile_id, g.family_id) as
        | { id: string; version: number; config_json: string }
        | undefined;

      if (currentPol) {
        const cfg = PolicyConfigSchema.parse(JSON.parse(currentPol.config_json));
        cfg.approval_grants.push({
          id: newId("grt"),
          dimension: ar.dimension,
          value: ar.resource_reference,
          scope: body.scope,
          expires_at: expiresAt,
          educational_exception: body.educational_exception,
        });
        const newPolId = newId("pol");
        db.prepare(
          `INSERT INTO policies (id, family_id, profile_id, version, config_json, status, created_by, created_at)
           VALUES (?, ?, ?, ?, ?, 'draft', ?, ?)`
        ).run(
          newPolId,
          g.family_id,
          ar.profile_id,
          currentPol.version + 1,
          JSON.stringify(cfg),
          g.sub,
          now.toISOString()
        );
        updatedBundle = compileAndActivatePolicyRow(newPolId, g.sub);
      }
    }

    writeAudit(g.family_id, g.sub, `APPROVAL_${body.decision.toUpperCase()}`, "approval_request", ar.id, {
      resource: ar.resource_reference,
      scope: body.scope,
    });

    return {
      approval_request: db.prepare("SELECT * FROM approval_requests WHERE id = ?").get(ar.id),
      updated_policy_version: updatedBundle?.payload.version ?? null,
    };
  });

  // 8. Reporting, Audit & Privacy (Canada PIPEDA / Quebec Law 25)
  app.get("/v1/reports/coverage", async (req) => {
    const g = requireGuardian(req);
    const devices = db
      .prepare(
        `SELECT id, display_name, platform, capability_state, capabilities_json, last_seen_at, last_policy_version, clock_tamper_flagged, status
         FROM devices WHERE family_id = ? AND status = 'active'`
      )
      .all(g.family_id) as Array<Record<string, unknown>>;

    const healthyCount = devices.filter((d) => d.capability_state === "active" && !d.clock_tamper_flagged).length;
    return {
      total_active_devices: devices.length,
      healthy_devices: healthyCount,
      coverage_percent: devices.length === 0 ? 0 : Math.round((healthyCount / devices.length) * 100),
      devices: devices.map((d) => ({
        ...d,
        capabilities: JSON.parse(String(d.capabilities_json ?? "{}")),
        clock_tamper_flagged: Boolean(d.clock_tamper_flagged),
      })),
    };
  });

  app.get("/v1/reports/summary", async (req) => {
    const g = requireGuardian(req);
    const counts = db
      .prepare(
        `SELECT decision, origin_label, COUNT(*) as count
         FROM decision_events WHERE family_id = ?
         GROUP BY decision, origin_label`
      )
      .all(g.family_id);
    const pendingApprovals = db
      .prepare("SELECT COUNT(*) as c FROM approval_requests WHERE family_id = ? AND status = 'pending'")
      .get(g.family_id) as { c: number };
    return {
      privacy_note: "Aggregated counts only — raw child browsing timelines are not collected by default.",
      retention_days: { decision_summaries: 30, approval_requests: 90, audit_events: 365 },
      pending_approvals: pendingApprovals.c,
      decision_counts: counts,
    };
  });

  app.get("/v1/audit-events", async (req) => {
    const g = requireGuardian(req);
    const events = db
      .prepare("SELECT * FROM audit_events WHERE family_id = ? ORDER BY occurred_at DESC LIMIT 100")
      .all(g.family_id);
    return { audit_events: events };
  });

  app.get("/v1/privacy/export", async (req) => {
    const g = requireGuardian(req);
    const family = db.prepare("SELECT * FROM families WHERE id = ?").get(g.family_id);
    const profiles = db.prepare("SELECT * FROM child_profiles WHERE family_id = ?").all(g.family_id);
    const devices = db
      .prepare("SELECT id, display_name, platform, capability_state, last_seen_at, status FROM devices WHERE family_id = ?")
      .all(g.family_id);
    const consents = db.prepare("SELECT * FROM consent_records WHERE family_id = ?").all(g.family_id);
    const approvals = db.prepare("SELECT * FROM approval_requests WHERE family_id = ?").all(g.family_id);
    const audit = db.prepare("SELECT * FROM audit_events WHERE family_id = ?").all(g.family_id);
    writeAudit(g.family_id, g.sub, "PRIVACY_DATA_EXPORTED", "family", g.family_id);
    return {
      exported_at: new Date().toISOString(),
      jurisdiction_reference: "PIPEDA / Quebec Law 25 / OPC Children's Privacy Code (2026)",
      family,
      profiles,
      devices,
      consents,
      approvals,
      audit_events: audit,
    };
  });

  app.post("/v1/privacy/delete-request", async (req, reply) => {
    const g = requireGuardian(req);
    const body = z
      .object({
        scope: z.enum(["profile", "family"]),
        profile_id: z.string().optional(),
      })
      .parse(req.body);

    if (body.scope === "profile") {
      if (!body.profile_id) return reply.status(400).send({ error: "profile_id is required" });
      db.prepare("DELETE FROM child_profiles WHERE id = ? AND family_id = ?").run(body.profile_id, g.family_id);
      writeAudit(g.family_id, g.sub, "PRIVACY_PROFILE_DELETED", "child_profile", body.profile_id);
      return { deleted: true, scope: "profile", profile_id: body.profile_id };
    }

    if (g.role !== "owner") {
      return reply.status(403).send({ error: "Only the family owner can delete the entire family" });
    }
    db.prepare("DELETE FROM families WHERE id = ?").run(g.family_id);
    return { deleted: true, scope: "family", family_id: g.family_id };
  });

  app.post("/v1/consents/withdraw", async (req) => {
    const g = requireGuardian(req);
    const body = z.object({ purpose: z.string().min(1) }).parse(req.body);
    const now = new Date().toISOString();
    db.prepare(
      "UPDATE consent_records SET withdrawn_at = ? WHERE family_id = ? AND purpose = ? AND withdrawn_at IS NULL"
    ).run(now, g.family_id, body.purpose);
    writeAudit(g.family_id, g.sub, "CONSENT_WITHDRAWN", "consent", body.purpose);
    return { withdrawn: true, purpose: body.purpose, withdrawn_at: now };
  });

  // Dev/Demo Seed Endpoint (for instant live preview & pilot walkthroughs)
  if (config.allowDemoSeed) {
    app.post("/v1/dev/seed-demo", async (_req, reply) => {
      const demoEmail = "parent@maplefamily.ca";
      const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(demoEmail) as
        | { id: string }
        | undefined;
      if (existing) {
        const gm = db
          .prepare("SELECT family_id, role FROM guardian_memberships WHERE user_id = ?")
          .get(existing.id) as { family_id: string; role: "owner" | "co_parent" };
        const tokens = issueAuthTokens(existing.id, demoEmail, gm.family_id, gm.role);
        const demoDev = db
          .prepare("SELECT id FROM devices WHERE family_id = ? AND status = 'active' LIMIT 1")
          .get(gm.family_id) as { id: string } | undefined;
        let demoDeviceToken: string | undefined;
        if (demoDev) {
          demoDeviceToken = generateOpaqueToken(24);
          db.prepare("UPDATE devices SET token_hash = ? WHERE id = ?").run(
            sha256(demoDeviceToken),
            demoDev.id
          );
        }
        return {
          already_seeded: true,
          email: demoEmail,
          password: "Password123!",
          demo_device_id: demoDev?.id,
          demo_device_token: demoDeviceToken,
          tamper_pin: "1234",
          ...tokens,
        };
      }

      const now = new Date().toISOString();
      const userId = newId("usr");
      const familyId = newId("fam");
      db.prepare(
        `INSERT INTO users (id, email, display_name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)`
      ).run(userId, demoEmail, "Maya Chen", hashPassword("Password123!"), now);
      db.prepare(
        `INSERT INTO families (id, name, owner_user_id, region, plan, status, created_at) VALUES (?, ?, ?, 'CA', 'family_plus', 'active', ?)`
      ).run(familyId, "Maple Family", userId, now);
      db.prepare(
        `INSERT INTO guardian_memberships (id, family_id, user_id, role, permissions_json, consent_state, created_at)
         VALUES (?, ?, ?, 'owner', '["*"]', 'granted', ?)`
      ).run(newId("gm"), familyId, userId, now);
      db.prepare(
        `INSERT INTO consent_records (id, family_id, subject_scope, purpose, version, granted_by, granted_at)
         VALUES (?, ?, 'family', 'child_safety_policy_enforcement', '2.0', ?, ?)`
      ).run(newId("cns"), familyId, userId, now);

      const miaId = newId("prf");
      const leoId = newId("prf");
      db.prepare(
        `INSERT INTO child_profiles (id, family_id, display_name, age_band, access_mode, locale, status, created_at)
         VALUES (?, ?, 'Mia', '4-7', 'strict', 'en-CA', 'active', ?)`
      ).run(miaId, familyId, now);
      db.prepare(
        `INSERT INTO child_profiles (id, family_id, display_name, age_band, access_mode, locale, status, created_at)
         VALUES (?, ?, 'Leo', '8-12', 'guided', 'en-CA', 'active', ?)`
      ).run(leoId, familyId, now);

      createDefaultPolicyForProfile(familyId, miaId, "4-7", "strict", userId);
      createDefaultPolicyForProfile(familyId, leoId, "8-12", "guided", userId);

      // Enrol a shared living-room tablet bound to both Mia & Leo
      const devId = newId("dev");
      const demoDeviceToken = generateOpaqueToken(24);
      db.prepare(
        `INSERT INTO devices (id, family_id, display_name, platform, app_version, token_hash, tamper_pin_hash, capability_state, capabilities_json, last_seen_at, last_policy_version, created_at)
         VALUES (?, ?, 'Living Room Shared Tablet', 'child_web_player', '2.0.0', ?, ?, 'active', ?, ?, 1, ?)`
      ).run(
        devId,
        familyId,
        sha256(demoDeviceToken),
        hashPassword("1234"),
        JSON.stringify({
          curated_child_player: "active",
          youtube_web_shorts_filter: "active",
          native_youtube_app_filter: "unsupported",
        }),
        now,
        now
      );
      db.prepare(
        `INSERT INTO device_profile_bindings (id, device_id, profile_id, is_active, created_at) VALUES (?, ?, ?, 1, ?)`
      ).run(newId("dpb"), devId, miaId, now);
      db.prepare(
        `INSERT INTO device_profile_bindings (id, device_id, profile_id, is_active, created_at) VALUES (?, ?, ?, 0, ?)`
      ).run(newId("dpb"), devId, leoId, now);

      // Pending approval request from Mia
      db.prepare(
        `INSERT INTO approval_requests (id, family_id, profile_id, device_id, dimension, resource_reference, minimal_context, status, created_at)
         VALUES (?, ?, ?, ?, 'channel', 'UC_SCISHOW_KIDS', 'Mia asked to watch SciShow Kids (Volcanoes episode)', 'pending', ?)`
      ).run(newId("apr"), familyId, miaId, devId, now);

      // Sample aggregated decision events
      db.prepare(
        `INSERT INTO decision_events (id, family_id, profile_id, device_id, adapter_id, policy_version, decision, reason_codes_json, origin_label, occurred_at)
         VALUES (?, ?, ?, ?, 'child_web_player', 1, 'allow', '["PARENT_ALLOWLIST"]', 'verified_human', ?)`
      ).run(newId("evt"), familyId, miaId, devId, now);
      db.prepare(
        `INSERT INTO decision_events (id, family_id, profile_id, device_id, adapter_id, policy_version, decision, reason_codes_json, origin_label, occurred_at)
         VALUES (?, ?, ?, ?, 'youtube_web', 1, 'block', '["AI_ORIGIN_SYNTHETIC_SPAM"]', 'reputation_synthetic_spam', ?)`
      ).run(newId("evt"), familyId, leoId, devId, now);
      db.prepare(
        `INSERT INTO decision_events (id, family_id, profile_id, device_id, adapter_id, policy_version, decision, reason_codes_json, origin_label, occurred_at)
         VALUES (?, ?, ?, ?, 'youtube_web', 1, 'block', '["CALM_MODE_SHORTS_DISABLED"]', 'unknown', ?)`
      ).run(newId("evt"), familyId, leoId, devId, now);

      const tokens = issueAuthTokens(userId, demoEmail, familyId, "owner");
      return reply.status(201).send({
        seeded: true,
        email: demoEmail,
        password: "Password123!",
        demo_device_id: devId,
        demo_device_token: demoDeviceToken,
        tamper_pin: "1234",
        ...tokens,
      });
    });
  }

  // =========================================================================
  // KIDS SAFE ALGO: CONTEXTUAL CLASSIFIER & POSITIVE CONTENT DISCOVERY
  // =========================================================================

  app.post("/v1/classify", async (req) => {
    const input = ContentClassificationInputSchema.parse(req.body);
    return classifyContentContextual(input);
  });

  app.post("/v1/classify/feedback", async (req) => {
    const g = requireGuardian(req);
    const body = z
      .object({
        title: z.string().min(1),
        age_band: AgeBandSchema,
        reported_severity: z.enum(["safe", "caution", "age_restricted", "block"]),
        parent_expected_severity: z.enum(["safe", "caution", "age_restricted", "block"]),
        note: z.string().max(300).optional(),
      })
      .parse(req.body);
    writeAudit(g.family_id, g.sub, "CLASSIFIER_FEEDBACK", "classification", body.title.slice(0, 80), {
      age_band: body.age_band,
      reported_severity: body.reported_severity,
      parent_expected_severity: body.parent_expected_severity,
      note: body.note ?? "",
    });
    return { recorded: true, message: "Thank you — your feedback helps improve age accuracy." };
  });

  app.get("/v1/discovery/feed", async (req) => {
    const query = req.query as {
      age_band?: string;
      goals?: string;
      pillar?: string;
      language?: string;
      limit?: string;
      q?: string;
    };
    const ageBand = AgeBandSchema.catch("5-8").parse(query.age_band ?? "5-8");
    const rawGoals = (query.goals ?? "learning,creativity,confidence")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const parsedGoals: PositivePillar[] = rawGoals
      .map((g) => PositivePillarSchema.safeParse(g))
      .filter((r): r is { success: true; data: PositivePillar } => r.success)
      .map((r) => r.data);

    let catalog = [...CURATED_KIDS_CATALOG];
    if (query.q && query.q.trim().length >= 2) {
      const ytItems = await fetchAuthorizedYouTubeVideos(`${query.q.trim()} kids educational`, 4);
      catalog = [...catalog, ...ytItems];
    }
    if (query.pillar) {
      const p = PositivePillarSchema.safeParse(query.pillar);
      if (p.success) {
        catalog = catalog.filter((item) => item.pillar === p.data);
      }
    }

    const limit = query.limit ? Number(query.limit) : 6;
    const feed = buildPositiveDiscoveryFeed({
      catalog,
      age_band: ageBand,
      learning_goals: parsedGoals.length > 0 ? parsedGoals : ["learning", "creativity"],
      language: query.language ?? "English",
      limit: Number.isFinite(limit) ? limit : 6,
    });

    return {
      ...feed,
      youtube_api_enabled: Boolean(process.env.YOUTUBE_API_KEY),
    };
  });

  app.post("/v1/discovery/alternatives", async (req) => {
    const body = z
      .object({
        blocked_title: z.string().min(1),
        blocked_video_id: z.string().optional(),
        age_band: AgeBandSchema.default("5-8"),
        learning_goals: z.array(PositivePillarSchema).optional(),
        limit: z.number().int().min(1).max(6).default(3),
      })
      .parse(req.body);

    const playableCatalog = CURATED_KIDS_CATALOG.filter(
      (c) => c.channel_id !== "UC_SCISHOW_KIDS"
    );
    const alternatives = findSafeAlternatives({
      blocked_title: body.blocked_title,
      blocked_video_id: body.blocked_video_id,
      catalog: playableCatalog,
      age_band: body.age_band,
      learning_goals: body.learning_goals,
      limit: body.limit,
    });

    return {
      friendly_message:
        "This video isn't part of your viewing choices. Here's something else you might enjoy.",
      alternatives,
    };
  });

  return app;
}
