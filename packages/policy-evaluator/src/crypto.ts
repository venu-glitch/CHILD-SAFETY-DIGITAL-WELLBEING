import crypto from "node:crypto";
import type { CompiledPolicyPayload, SignedPolicyBundle } from "@csdw/policy-schema";

export interface SigningKeyPair {
  keyId: string;
  privateKeyPem: string;
  publicKeyPem: string;
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return "[" + value.map((item) => canonicalJson(item)).join(",") + "]";
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const entries: string[] = [];
  for (const key of keys) {
    const val = obj[key];
    if (val !== undefined) {
      entries.push(`${JSON.stringify(key)}:${canonicalJson(val)}`);
    }
  }
  return "{" + entries.join(",") + "}";
}

export function sha256Hex(input: string): string {
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
}

export function generateEd25519KeyPair(keyId = "csdw-k1"): SigningKeyPair {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
  return {
    keyId,
    privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
}

export function signPolicyPayload(
  payload: CompiledPolicyPayload,
  privateKeyPem: string,
  keyId: string
): SignedPolicyBundle {
  const canonical = canonicalJson(payload);
  const compiled_hash = sha256Hex(canonical);
  const signature = crypto.sign(null, Buffer.from(canonical, "utf8"), privateKeyPem);
  return {
    payload,
    compiled_hash,
    signature_alg: "Ed25519",
    key_id: keyId,
    signature_b64: signature.toString("base64"),
  };
}

export function verifySignedPolicyBundle(
  bundle: SignedPolicyBundle,
  publicKeyPem: string
): { valid: boolean; reason?: string } {
  try {
    const canonical = canonicalJson(bundle.payload);
    const expectedHash = sha256Hex(canonical);
    if (expectedHash !== bundle.compiled_hash) {
      return { valid: false, reason: "COMPILED_HASH_MISMATCH" };
    }
    const sigBuf = Buffer.from(bundle.signature_b64, "base64");
    const ok = crypto.verify(null, Buffer.from(canonical, "utf8"), publicKeyPem, sigBuf);
    return ok ? { valid: true } : { valid: false, reason: "INVALID_ED25519_SIGNATURE" };
  } catch {
    return { valid: false, reason: "SIGNATURE_VERIFICATION_ERROR" };
  }
}
