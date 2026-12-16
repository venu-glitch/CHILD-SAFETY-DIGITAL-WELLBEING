import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { generateEd25519KeyPair, type SigningKeyPair } from "@csdw/policy-evaluator";

export interface AppConfig {
  port: number;
  host: string;
  dbPath: string;
  jwtSecret: string;
  signingKey: SigningKeyPair;
  allowDemoSeed: boolean;
  corsOrigins: string[];
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const dataDir = process.env.DATA_DIR ?? path.resolve(process.cwd(), "data");
  const dbPath = overrides.dbPath ?? process.env.SQLITE_PATH ?? path.join(dataDir, "csdw.sqlite");

  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  let signingKey: SigningKeyPair;
  if (overrides.signingKey) {
    signingKey = overrides.signingKey;
  } else if (process.env.POLICY_SIGNING_PRIVATE_KEY_PEM && process.env.POLICY_SIGNING_PUBLIC_KEY_PEM) {
    signingKey = {
      keyId: process.env.POLICY_SIGNING_KEY_ID ?? "csdw-prod-k1",
      privateKeyPem: process.env.POLICY_SIGNING_PRIVATE_KEY_PEM,
      publicKeyPem: process.env.POLICY_SIGNING_PUBLIC_KEY_PEM,
    };
  } else if (dbPath === ":memory:") {
    signingKey = generateEd25519KeyPair("csdw-test-k1");
  } else {
    const keyFile = path.join(path.dirname(dbPath), "signing-key.json");
    if (fs.existsSync(keyFile)) {
      signingKey = JSON.parse(fs.readFileSync(keyFile, "utf8")) as SigningKeyPair;
    } else {
      signingKey = generateEd25519KeyPair("csdw-local-k1");
      fs.writeFileSync(keyFile, JSON.stringify(signingKey, null, 2), { mode: 0o600 });
    }
  }

  return {
    port: overrides.port ?? Number(process.env.PORT ?? 4000),
    host: overrides.host ?? process.env.HOST ?? "0.0.0.0",
    dbPath,
    jwtSecret:
      overrides.jwtSecret ??
      process.env.JWT_SECRET ??
      crypto.createHash("sha256").update(signingKey.privateKeyPem).digest("hex"),
    signingKey,
    allowDemoSeed: overrides.allowDemoSeed ?? process.env.ALLOW_DEMO_SEED !== "false",
    corsOrigins: overrides.corsOrigins ?? (process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(",") : ["*"]),
  };
}
