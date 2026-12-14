import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const NODE_ENV = process.env.NODE_ENV || "development";

if (!process.env.CENTRAL_DB_URI) {
  throw new Error("Missing required environment variable: CENTRAL_DB_URI");
}

if (NODE_ENV === "production" && !process.env.REDIS_URL) {
  throw new Error("Missing required environment variable: REDIS_URL");
}

const normalizePem = (raw: string): string =>
  raw.replace(/\\n/g, "\n").trim();

const loadPemKey = (
  inlineValue: string | undefined,
  filePathValue: string | undefined,
  label: string
): string => {
  if (inlineValue && inlineValue.trim()) {
    return normalizePem(inlineValue);
  }
  if (filePathValue && filePathValue.trim()) {
    const resolved = path.resolve(process.cwd(), filePathValue.trim());
    if (!fs.existsSync(resolved)) {
      throw new Error(`${label} file not found at: ${resolved}`);
    }
    return fs.readFileSync(resolved, "utf8").trim();
  }
  return "";
};

const jwtPrivateKey = loadPemKey(
  process.env.JWT_PRIVATE_KEY,
  process.env.JWT_PRIVATE_KEY_PATH,
  "JWT_PRIVATE_KEY_PATH"
);
const jwtPublicKey = loadPemKey(
  process.env.JWT_PUBLIC_KEY,
  process.env.JWT_PUBLIC_KEY_PATH,
  "JWT_PUBLIC_KEY_PATH"
);
const jwtPreviousPublicKey = loadPemKey(
  process.env.JWT_PREVIOUS_PUBLIC_KEY,
  process.env.JWT_PREVIOUS_PUBLIC_KEY_PATH,
  "JWT_PREVIOUS_PUBLIC_KEY_PATH"
);

const hasRsaPair = Boolean(jwtPrivateKey && jwtPublicKey);

if ((jwtPrivateKey && !jwtPublicKey) || (!jwtPrivateKey && jwtPublicKey)) {
  throw new Error(
    "Both JWT private key and JWT public key must be configured for RS256"
  );
}

if (hasRsaPair) {
  // Validate RSA key format at startup so invalid keys fail fast.
  crypto.createPrivateKey(jwtPrivateKey);
  crypto.createPublicKey(jwtPublicKey);
  if (jwtPreviousPublicKey) {
    crypto.createPublicKey(jwtPreviousPublicKey);
  }
} else if (NODE_ENV === "production") {
  throw new Error(
    "RS256 requires JWT_PRIVATE_KEY(_PATH) and JWT_PUBLIC_KEY(_PATH) in production"
  );
} else if (!process.env.JWT_SECRET) {
  throw new Error(
    "Missing JWT configuration: set JWT_PRIVATE_KEY/JWT_PUBLIC_KEY (RS256) or JWT_SECRET for local development"
  );
} else {
  console.warn(
    "WARNING: RS256 keys not configured; falling back to legacy HS256 JWT_SECRET in non-production mode."
  );
}

export const env = {
  PORT: Number(process.env.PORT) || 5000,
  NODE_ENV,
  CENTRAL_DB_URI: process.env.CENTRAL_DB_URI,
  REDIS_URL: process.env.REDIS_URL || "",
  JWT_ALGORITHM: hasRsaPair ? ("RS256" as const) : ("HS256" as const),
  JWT_PRIVATE_KEY: jwtPrivateKey,
  JWT_PUBLIC_KEY: jwtPublicKey,
  JWT_KEY_ID: process.env.JWT_KEY_ID || "ledgerguard-rsa-1",
  JWT_PREVIOUS_PUBLIC_KEY: jwtPreviousPublicKey,
  JWT_PREVIOUS_KEY_ID: process.env.JWT_PREVIOUS_KEY_ID || "ledgerguard-rsa-0",
  JWT_SECRET: process.env.JWT_SECRET || "",
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || "1h",
  CORS_ORIGIN: process.env.CORS_ORIGIN || "http://localhost:5173",
};
