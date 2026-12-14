import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";

const { privateKey: rsaPrivateKey1, publicKey: rsaPublicKey1 } =
  crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });

const { privateKey: rsaPrivateKey2, publicKey: rsaPublicKey2 } =
  crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });

// Provide test-only RS256 environment values before importing env/jwt.
process.env.CENTRAL_DB_URI ??=
  "mongodb://127.0.0.1:27017/ledgerguard_test";
process.env.JWT_PRIVATE_KEY = rsaPrivateKey1;
process.env.JWT_PUBLIC_KEY = rsaPublicKey1;
process.env.JWT_KEY_ID = "ledgerguard-rsa-1";

const { generateToken, verifyToken } = await import("../src/utils/jwt.js");

const validPayload = {
  userId: "user123",
  organizationId: "org123",
  role: "member" as const,
};

test("should generate and verify a valid RS256 JWT with kid header", () => {
  const token = generateToken(validPayload);
  const decodedHeader = jwt.decode(token, { complete: true });

  assert.ok(decodedHeader && typeof decodedHeader !== "string");
  assert.equal(decodedHeader.header.alg, "RS256");
  assert.equal(decodedHeader.header.kid, "ledgerguard-rsa-1");

  const decoded = verifyToken(token);
  assert.equal(decoded.userId, validPayload.userId);
  assert.equal(decoded.organizationId, validPayload.organizationId);
  assert.equal(decoded.role, validPayload.role);
});

test("should reject an invalid token", () => {
  assert.throws(() => verifyToken("invalid.token.value"));
});

test("should reject an RS256 token signed with another RSA private key", () => {
  const token = jwt.sign(validPayload, rsaPrivateKey2, {
    algorithm: "RS256",
    keyid: "ledgerguard-rsa-1",
  });

  assert.throws(() => verifyToken(token));
});

test("should reject an expired RS256 token", () => {
  const token = jwt.sign(validPayload, rsaPrivateKey1, {
    algorithm: "RS256",
    keyid: "ledgerguard-rsa-1",
    expiresIn: -1,
  });

  assert.throws(() => verifyToken(token));
});

test("should reject a token with an invalid role", () => {
  const token = jwt.sign(
    {
      userId: "user123",
      organizationId: "org123",
      role: "superuser",
    },
    rsaPrivateKey1,
    { algorithm: "RS256", keyid: "ledgerguard-rsa-1" }
  );

  assert.throws(() => verifyToken(token), { message: "Invalid token payload" });
});

test("should reject HS256 key-confusion and alg=none attacks against RS256 verifier", () => {
  // Attempt to sign with HS256 using the RSA public key as the HMAC secret
  const hs256AttackToken = jwt.sign(validPayload, rsaPublicKey1, {
    algorithm: "HS256",
  });

  assert.throws(() => verifyToken(hs256AttackToken), {
    message: "Unsupported JWT algorithm",
  });

  // Attempt alg: none unsigned token
  const headerB64 = Buffer.from(
    JSON.stringify({ alg: "none", typ: "JWT" })
  ).toString("base64url");
  const payloadB64 = Buffer.from(JSON.stringify(validPayload)).toString(
    "base64url"
  );
  assert.throws(() => verifyToken(`${headerB64}.${payloadB64}.`), {
    message: "Unsupported JWT algorithm",
  });
});

test("should support key rotation using previousPublicKey and kid, and reject unknown kid", () => {
  const rotatedConfig = {
    algorithm: "RS256" as const,
    privateKey: rsaPrivateKey2,
    publicKey: rsaPublicKey2,
    keyId: "ledgerguard-rsa-2",
    previousPublicKey: rsaPublicKey1,
    previousKeyId: "ledgerguard-rsa-1",
    expiresIn: "1h",
  };

  // Token signed by old key (kid=ledgerguard-rsa-1) still verifies during rotation window
  const oldToken = generateToken(validPayload);
  const verifiedOld = verifyToken(oldToken, rotatedConfig);
  assert.equal(verifiedOld.userId, validPayload.userId);

  // Token with unknown kid is rejected
  const unknownKidToken = jwt.sign(validPayload, rsaPrivateKey2, {
    algorithm: "RS256",
    keyid: "unknown-key-99",
  });
  assert.throws(() => verifyToken(unknownKidToken, rotatedConfig), {
    message: "Unknown JWT key ID",
  });
});
