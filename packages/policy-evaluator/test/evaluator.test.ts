import { describe, expect, it } from "vitest";
import fixtures from "@csdw/test-fixtures/policy-eval-cases.json" with { type: "json" };
import { PolicyConfigSchema, EvaluationInputSchema } from "@csdw/policy-schema";
import {
  compileAndSignPolicy,
  evaluatePolicy,
  generateEd25519KeyPair,
  verifySignedPolicyBundle,
} from "../src/index.js";

const keyPair = generateEd25519KeyPair("test-key-1");

describe("Golden Cross-Client Policy Evaluation Vectors", () => {
  for (const tc of fixtures.cases) {
    it(tc.name, () => {
      const config = PolicyConfigSchema.parse(tc.policy);
      const signed = compileAndSignPolicy({
        policyId: "pol_test",
        familyId: "fam_test",
        profileId: "prof_test",
        version: 1,
        config,
        privateKeyPem: keyPair.privateKeyPem,
        keyId: keyPair.keyId,
        nowUtc: new Date("2026-12-16T12:00:00.000Z"),
      });

      const verified = verifySignedPolicyBundle(signed, keyPair.publicKeyPem);
      expect(verified.valid).toBe(true);

      const input = EvaluationInputSchema.parse(tc.input);
      const result = evaluatePolicy(signed.payload, input);

      expect(result.decision).toBe(tc.expected.decision);
      for (const code of tc.expected.reason_codes_include) {
        expect(result.reason_codes).toContain(code);
      }
      if ("origin_label" in tc.expected && tc.expected.origin_label) {
        expect(result.origin_label).toBe(tc.expected.origin_label);
      }
      if ("capability_warning" in tc.expected && tc.expected.capability_warning) {
        expect(result.capability_warning).toBe(tc.expected.capability_warning);
      }
    });
  }
});

describe("Ed25519 Bundle Integrity & Performance", () => {
  it("rejects tampered policy payload", () => {
    const signed = compileAndSignPolicy({
      policyId: "pol_1",
      familyId: "fam_1",
      profileId: "prof_1",
      version: 3,
      config: PolicyConfigSchema.parse({ age_band: "4-7", access_mode: "strict" }),
      privateKeyPem: keyPair.privateKeyPem,
      keyId: keyPair.keyId,
    });

    const tampered = structuredClone(signed);
    tampered.payload.access_mode = "flexible";
    expect(verifySignedPolicyBundle(tampered, keyPair.publicKeyPem)).toEqual({
      valid: false,
      reason: "COMPILED_HASH_MISMATCH",
    });
  });

  it("rejects bundle signed by wrong key", () => {
    const otherKey = generateEd25519KeyPair("other-key");
    const signed = compileAndSignPolicy({
      policyId: "pol_1",
      familyId: "fam_1",
      profileId: "prof_1",
      version: 1,
      config: PolicyConfigSchema.parse({ age_band: "8-12", access_mode: "guided" }),
      privateKeyPem: keyPair.privateKeyPem,
      keyId: keyPair.keyId,
    });

    expect(verifySignedPolicyBundle(signed, otherKey.publicKeyPem)).toEqual({
      valid: false,
      reason: "INVALID_ED25519_SIGNATURE",
    });
  });

  it("evaluates 1000 decisions well under 100ms p95 target", () => {
    const signed = compileAndSignPolicy({
      policyId: "pol_perf",
      familyId: "fam_1",
      profileId: "prof_1",
      version: 1,
      config: PolicyConfigSchema.parse({
        age_band: "8-12",
        access_mode: "guided",
        rules: [
          {
            id: "r1",
            dimension: "channel",
            value: "UC_KHAN_ACADEMY",
            action: "allow",
            author_role: "owner",
            owner_override: false,
            enabled: true,
          },
        ],
      }),
      privateKeyPem: keyPair.privateKeyPem,
      keyId: keyPair.keyId,
    });

    const input = EvaluationInputSchema.parse({
      platform: "youtube_web",
      surface: "watch",
      channel_id: "UC_KHAN_ACADEMY",
      now_utc: "2026-12-16T15:00:00.000Z",
      local_hour: 10,
    });

    const start = performance.now();
    for (let i = 0; i < 1000; i++) {
      evaluatePolicy(signed.payload, input);
    }
    const avgMs = (performance.now() - start) / 1000;
    expect(avgMs).toBeLessThan(10);
  });
});
