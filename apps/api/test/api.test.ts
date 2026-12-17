import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { verifySignedPolicyBundle } from "@csdw/policy-evaluator";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";

describe("CSDW Production API End-to-End Integration", () => {
  let app: FastifyInstance;
  let accessToken = "";
  let refreshToken = "";
  let familyId = "";
  let youngProfileId = "";
  let olderProfileId = "";
  let deviceId = "";
  let deviceToken = "";
  let publicKeyPem = "";

  beforeAll(async () => {
    const cfg = loadConfig({ dbPath: ":memory:" });
    publicKeyPem = cfg.signingKey.publicKeyPem;
    app = buildApp(cfg);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it("healthz & signing key endpoint work", async () => {
    const h = await app.inject({ method: "GET", url: "/healthz" });
    expect(h.statusCode).toBe(200);
    const k = await app.inject({ method: "GET", url: "/v1/keys/policy-signing" });
    expect(k.statusCode).toBe(200);
    expect(k.json().algorithm).toBe("Ed25519");
  });

  it("registers guardian, rotates refresh token, and detects refresh reuse", async () => {
    const reg = await app.inject({
      method: "POST",
      url: "/v1/auth/register",
      payload: {
        email: "owner@example.ca",
        password: "StrongPassword123!",
        display_name: "Alex Owner",
        family_name: "North Family",
        region: "CA",
      },
    });
    expect(reg.statusCode).toBe(201);
    const data = reg.json();
    accessToken = data.access_token;
    refreshToken = data.refresh_token;
    familyId = data.family.id;

    // Rotate refresh token
    const r1 = await app.inject({
      method: "POST",
      url: "/v1/auth/refresh",
      payload: { refresh_token: refreshToken },
    });
    expect(r1.statusCode).toBe(200);
    const oldToken = refreshToken;
    refreshToken = r1.json().refresh_token;
    accessToken = r1.json().access_token;

    // Reusing the old refresh token revokes the token family
    const reuse = await app.inject({
      method: "POST",
      url: "/v1/auth/refresh",
      payload: { refresh_token: oldToken },
    });
    expect(reuse.statusCode).toBe(401);
  });

  it("creates child profiles with signed policies, supports shared-device pairing & PIN-gated profile switch", async () => {
    const p1 = await app.inject({
      method: "POST",
      url: "/v1/profiles",
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { display_name: "Mia", age_band: "4-7" },
    });
    expect(p1.statusCode).toBe(201);
    youngProfileId = p1.json().profile.id;
    expect(verifySignedPolicyBundle(p1.json().signed_bundle, publicKeyPem).valid).toBe(true);

    const p2 = await app.inject({
      method: "POST",
      url: "/v1/profiles",
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { display_name: "Sam", age_band: "13-16" },
    });
    expect(p2.statusCode).toBe(201);
    olderProfileId = p2.json().profile.id;

    // Create shared-device pairing session for both profiles
    const pair = await app.inject({
      method: "POST",
      url: "/v1/devices/pairing-sessions",
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { profile_ids: [youngProfileId, olderProfileId], tamper_pin: "4321" },
    });
    expect(pair.statusCode).toBe(201);
    const code = pair.json().code;

    // Enrol shared tablet
    const enrol = await app.inject({
      method: "POST",
      url: "/v1/devices/enrol",
      payload: { code, display_name: "Family iPad", platform: "child_web_player" },
    });
    expect(enrol.statusCode).toBe(201);
    deviceId = enrol.json().device_id;
    deviceToken = enrol.json().device_token;

    // Fetch signed policy bundle as device
    const pol = await app.inject({
      method: "GET",
      url: `/v1/devices/${deviceId}/policy`,
      headers: { "x-device-token": deviceToken },
    });
    expect(pol.statusCode).toBe(200);
    expect(pol.json().active_profile.id).toBe(youngProfileId);
    expect(verifySignedPolicyBundle(pol.json().signed_bundle, publicKeyPem).valid).toBe(true);

    // Switching from 4-7 to 13-16 without PIN fails
    const failSwitch = await app.inject({
      method: "POST",
      url: `/v1/devices/${deviceId}/switch-profile`,
      headers: { "x-device-token": deviceToken },
      payload: { profile_id: olderProfileId },
    });
    expect(failSwitch.statusCode).toBe(403);

    // Switching with valid tamper PIN succeeds
    const okSwitch = await app.inject({
      method: "POST",
      url: `/v1/devices/${deviceId}/switch-profile`,
      headers: { "x-device-token": deviceToken },
      payload: { profile_id: olderProfileId, tamper_pin: "4321" },
    });
    expect(okSwitch.statusCode).toBe(200);

    // Switch back to young profile (downgrade requires no PIN)
    const backSwitch = await app.inject({
      method: "POST",
      url: `/v1/devices/${deviceId}/switch-profile`,
      headers: { "x-device-token": deviceToken },
      payload: { profile_id: youngProfileId },
    });
    expect(backSwitch.statusCode).toBe(200);
  });

  it("handles approval request -> parent approval -> policy version bump -> signed bundle update", async () => {
    const reqRes = await app.inject({
      method: "POST",
      url: "/v1/approval-requests",
      headers: { "x-device-token": deviceToken },
      payload: {
        profile_id: youngProfileId,
        dimension: "channel",
        resource_reference: "UC_SCISHOW_KIDS",
        minimal_context: "Requested SciShow Kids channel",
      },
    });
    expect(reqRes.statusCode).toBe(201);
    const reqId = reqRes.json().approval_request.id;

    const resolve = await app.inject({
      method: "POST",
      url: `/v1/approval-requests/${reqId}/resolve`,
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { decision: "approved", scope: "time_limited", duration_hours: 24 },
    });
    expect(resolve.statusCode).toBe(200);
    expect(resolve.json().updated_policy_version).toBe(2);

    // Evaluate newly approved channel -> allow
    const evalRes = await app.inject({
      method: "POST",
      url: "/v1/decisions/evaluate",
      headers: { "x-device-token": deviceToken },
      payload: {
        profile_id: youngProfileId,
        input: {
          platform: "child_web_player",
          surface: "watch",
          channel_id: "UC_SCISHOW_KIDS",
          now_utc: new Date().toISOString(),
          local_hour: 14,
        },
      },
    });
    expect(evalRes.statusCode).toBe(200);
    expect(evalRes.json().result.decision).toBe("allow");
    expect(evalRes.json().result.reason_codes).toContain("PARENT_APPROVAL_GRANT");
  });

  it("detects backward clock tampering in heartbeat and blocks revoked device", async () => {
    const backInTime = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const hb = await app.inject({
      method: "POST",
      url: `/v1/devices/${deviceId}/heartbeat`,
      headers: { "x-device-token": deviceToken },
      payload: { device_wall_time_utc: backInTime, policy_version: 2 },
    });
    expect(hb.statusCode).toBe(200);
    expect(hb.json().clock_tamper_suspected).toBe(true);
    expect(hb.json().capability_state).toBe("stale_policy");

    // Revoke device
    const rev = await app.inject({
      method: "POST",
      url: `/v1/devices/${deviceId}/revoke`,
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(rev.statusCode).toBe(200);

    // Subsequent policy fetch is rejected
    const afterRev = await app.inject({
      method: "GET",
      url: `/v1/devices/${deviceId}/policy`,
      headers: { "x-device-token": deviceToken },
    });
    expect(afterRev.statusCode).toBe(401);
  });

  it("exports family privacy data and cascade-deletes child profile", async () => {
    const exp = await app.inject({
      method: "GET",
      url: "/v1/privacy/export",
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(exp.statusCode).toBe(200);
    expect(exp.json().family.id).toBe(familyId);
    expect(exp.json().profiles.length).toBe(2);

    const del = await app.inject({
      method: "POST",
      url: "/v1/privacy/delete-request",
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { scope: "profile", profile_id: olderProfileId },
    });
    expect(del.statusCode).toBe(200);

    const list = await app.inject({
      method: "GET",
      url: "/v1/profiles",
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(list.json().profiles.length).toBe(1);
  });

  it("classifies content contextually and serves Positive Discovery feed + safe alternatives", async () => {
    const zombieRes = await app.inject({
      method: "POST",
      url: "/v1/classify",
      payload: {
        title: "Scary Zombie Jumpscare Blood Prank",
        age_band: "5-8",
      },
    });
    expect(zombieRes.statusCode).toBe(200);
    expect(zombieRes.json().severity).toBe("block");

    const historyRes = await app.inject({
      method: "POST",
      url: "/v1/classify",
      payload: {
        title: "How Medieval Castles & Shields Worked — Museum History Explained",
        age_band: "9-12",
      },
    });
    expect(historyRes.statusCode).toBe(200);
    expect(historyRes.json().severity).toBe("safe");

    const feedRes = await app.inject({
      method: "GET",
      url: "/v1/discovery/feed?age_band=5-8&goals=learning,creativity,confidence&limit=5",
    });
    expect(feedRes.statusCode).toBe(200);
    const feed = feedRes.json();
    expect(feed.items.length).toBeGreaterThanOrEqual(3);
    expect(feed.healthy_break_prompt.length).toBeGreaterThan(10);

    const altRes = await app.inject({
      method: "POST",
      url: "/v1/discovery/alternatives",
      payload: {
        blocked_title: "Scary Zombie Jumpscare Blood Prank",
        age_band: "5-8",
        limit: 3,
      },
    });
    expect(altRes.statusCode).toBe(200);
    expect(altRes.json().alternatives.length).toBe(3);

    // Parent feedback loop
    const fbRes = await app.inject({
      method: "POST",
      url: "/v1/classify/feedback",
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        title: "Medieval Castles Explained",
        age_band: "9-12",
        reported_severity: "caution",
        parent_expected_severity: "safe",
        note: "Great museum documentary",
      },
    });
    expect(fbRes.statusCode).toBe(200);
    expect(fbRes.json().recorded).toBe(true);
  });
});
