
import { test } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";

// Provide test-only environment values if they are not already set.
process.env.CENTRAL_DB_URI ??=
  "mongodb://127.0.0.1:27017/ledgerguard_test";

process.env.JWT_SECRET ??=
  "ledgerguard_test_secret_key_123456789";

const { generateToken, verifyToken } = await import(
  "../src/utils/jwt.js"
);

const validPayload = {
  userId: "user123",
  organizationId: "org123",
  role: "member" as const,
};

test("should generate and verify a valid JWT", () => {
  const token = generateToken(validPayload);
  const decoded = verifyToken(token);

  assert.equal(decoded.userId, validPayload.userId);
  assert.equal(decoded.organizationId, validPayload.organizationId);
  assert.equal(decoded.role, validPayload.role);
});

test("should reject an invalid token", () => {
  assert.throws(() => verifyToken("invalid.token.value"));
});

test("should reject a token signed with another secret", () => {
  const token = jwt.sign(validPayload, "different_secret");

  assert.throws(() => verifyToken(token));
});

test("should reject an expired token", () => {
  const token = jwt.sign(validPayload, process.env.JWT_SECRET!, {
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
    process.env.JWT_SECRET!
  );

  assert.throws(
    () => verifyToken(token),
    { message: "Invalid token payload" }
  );
});
