import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

export interface JwtPayload {
  userId: string;
  organizationId: string;
  role: "owner" | "admin" | "member";
}

export interface JwtRuntimeConfig {
  algorithm: "RS256" | "HS256";
  privateKey?: string;
  publicKey?: string;
  keyId?: string;
  previousPublicKey?: string;
  previousKeyId?: string;
  secret?: string;
  expiresIn: string;
}

const getDefaultConfig = (): JwtRuntimeConfig => ({
  algorithm: env.JWT_ALGORITHM,
  privateKey: env.JWT_PRIVATE_KEY,
  publicKey: env.JWT_PUBLIC_KEY,
  keyId: env.JWT_KEY_ID,
  previousPublicKey: env.JWT_PREVIOUS_PUBLIC_KEY,
  previousKeyId: env.JWT_PREVIOUS_KEY_ID,
  secret: env.JWT_SECRET,
  expiresIn: env.JWT_EXPIRES_IN,
});

/**
 * Signs an access token using RS256 (RSA PKCS#1 v1.5 with SHA-256) when
 * asymmetric keys are configured, or HS256 in legacy dev fallback mode.
 */
export const generateToken = (
  payload: JwtPayload,
  config: JwtRuntimeConfig = getDefaultConfig()
): string => {
  if (config.algorithm === "RS256") {
    if (!config.privateKey) {
      throw new Error("RS256 private key is required for signing");
    }
    const options: jwt.SignOptions = {
      algorithm: "RS256",
      expiresIn: config.expiresIn as NonNullable<jwt.SignOptions["expiresIn"]>,
      ...(config.keyId ? { keyid: config.keyId } : {}),
    };
    return jwt.sign(payload, config.privateKey, options);
  }

  if (!config.secret) {
    throw new Error("JWT secret is required for HS256 signing");
  }

  const options: jwt.SignOptions = {
    algorithm: "HS256",
    expiresIn: config.expiresIn as NonNullable<jwt.SignOptions["expiresIn"]>,
  };

  return jwt.sign(payload, config.secret, options);
};

const selectVerificationKey = (
  token: string,
  config: JwtRuntimeConfig
): string => {
  if (!config.publicKey) {
    throw new Error("RS256 public key is required for verification");
  }

  const decodedComplete = jwt.decode(token, { complete: true });
  if (!decodedComplete || typeof decodedComplete === "string") {
    throw new Error("Invalid token");
  }

  const header = decodedComplete.header;
  if (header.alg !== "RS256") {
    throw new Error("Unsupported JWT algorithm");
  }

  if (header.kid) {
    if (config.keyId && header.kid === config.keyId) {
      return config.publicKey;
    }
    if (
      config.previousPublicKey &&
      config.previousKeyId &&
      header.kid === config.previousKeyId
    ) {
      return config.previousPublicKey;
    }
    throw new Error("Unknown JWT key ID");
  }

  return config.publicKey;
};

/**
 * Verifies a JWT strictly against the configured algorithm and returns
 * validated identity claims.
 */
export const verifyToken = (
  token: string,
  config: JwtRuntimeConfig = getDefaultConfig()
): JwtPayload => {
  let decoded: string | jwt.JwtPayload;

  if (config.algorithm === "RS256") {
    const publicKey = selectVerificationKey(token, config);
    decoded = jwt.verify(token, publicKey, {
      algorithms: ["RS256"],
    });
  } else {
    if (!config.secret) {
      throw new Error("JWT secret is required for verification");
    }
    decoded = jwt.verify(token, config.secret, {
      algorithms: ["HS256"],
    });
  }

  if (
    typeof decoded === "string" ||
    typeof decoded.userId !== "string" ||
    typeof decoded.organizationId !== "string" ||
    !["owner", "admin", "member"].includes(decoded.role as string)
  ) {
    throw new Error("Invalid token payload");
  }

  return {
    userId: decoded.userId,
    organizationId: decoded.organizationId,
    role: decoded.role as JwtPayload["role"],
  };
};
