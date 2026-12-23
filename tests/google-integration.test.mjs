import test from "node:test";
import assert from "node:assert/strict";
import {
  decodeTokenEncryptionKey,
  decryptGoogleToken,
  encryptGoogleToken,
  hasRequiredGoogleScopes,
  parseGoogleScopes,
} from "../server/google-integration.js";

const key = Buffer.from(Array.from({ length: 32 }, (_, index) => index + 1)).toString("base64url");
const scopes = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/webmasters.readonly",
  "https://www.googleapis.com/auth/analytics.readonly",
].join(" ");

test("Google consent scope parser recognizes both read-only APIs", () => {
  assert.equal(hasRequiredGoogleScopes(scopes), true);
  assert.equal(hasRequiredGoogleScopes("openid email profile https://www.googleapis.com/auth/webmasters.readonly"), false);
  assert.equal(parseGoogleScopes(scopes).has("openid"), true);
});

test("Google token encryption key must decode to exactly 32 bytes", () => {
  assert.equal(decodeTokenEncryptionKey(key).byteLength, 32);
  assert.throws(() => decodeTokenEncryptionKey("not-a-valid-key"), /invalid_google_token_encryption_key/);
  assert.throws(() => decodeTokenEncryptionKey(""), /google_token_encryption_not_configured/);
});

test("Google OAuth tokens are encrypted with authenticated AES-GCM and can be decrypted", async () => {
  const encrypted = await encryptGoogleToken("refresh-token-secret", key);
  assert.notEqual(encrypted, "refresh-token-secret");
  assert.match(encrypted, /^v1\./);
  assert.equal(await decryptGoogleToken(encrypted, key), "refresh-token-secret");
  await assert.rejects(() => decryptGoogleToken(encrypted, Buffer.from(Array.from({ length: 32 }, () => 9)).toString("base64url")));
});
