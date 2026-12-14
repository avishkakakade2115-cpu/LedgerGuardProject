import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const keysDir = path.resolve(process.cwd(), "keys");
fs.mkdirSync(keysDir, { recursive: true });

const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

const privatePath = path.join(keysDir, "jwt-private.pem");
const publicPath = path.join(keysDir, "jwt-public.pem");

fs.writeFileSync(privatePath, privateKey, { mode: 0o600 });
fs.writeFileSync(publicPath, publicKey, { mode: 0o644 });

console.log(`Generated 2048-bit RSA keypair for RS256 JWT signing:
  Private key: ${privatePath} (keep secret, gitignored)
  Public key:  ${publicPath}
Set in backend/.env:
  JWT_KEY_ID=ledgerguard-rsa-1
  JWT_PRIVATE_KEY_PATH=./keys/jwt-private.pem
  JWT_PUBLIC_KEY_PATH=./keys/jwt-public.pem`);
