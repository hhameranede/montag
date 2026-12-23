import test from "node:test";
import assert from "node:assert/strict";
import {
  clearSessionCookie,
  constantTimeEqual,
  createSessionCookie,
  isSameOriginMutation,
  parseCookies,
  sha256Hex,
} from "../server/auth.js";

test("SHA-256 hashes session material deterministically", async () => {
  assert.equal(
    await sha256Hex("abc"),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
});

test("constantTimeEqual accepts equal values and rejects different lengths or content", () => {
  assert.equal(constantTimeEqual("same", "same"), true);
  assert.equal(constantTimeEqual("same", "sand"), false);
  assert.equal(constantTimeEqual("same", "same!"), false);
});

test("cookie parser handles multiple cookies and encoded values", () => {
  assert.deepEqual(parseCookies("a=one; __Host-orgarank_session=abc%2F123; theme=dark"), {
    a: "one",
    "__Host-orgarank_session": "abc/123",
    theme: "dark",
  });
  assert.deepEqual(parseCookies("broken; =empty; valid=%E0%A4%A"), { valid: "%E0%A4%A" });
});

test("session cookie is host-only, secure, HttpOnly and SameSite=Lax", () => {
  const cookie = createSessionCookie("opaque-token", 900);
  assert.match(cookie, /^__Host-orgarank_session=opaque-token;/);
  assert.match(cookie, /Path=\//);
  assert.match(cookie, /Max-Age=900/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Lax/);
});

test("logout cookie clears the same host-only session cookie", () => {
  const cookie = clearSessionCookie();
  assert.match(cookie, /^__Host-orgarank_session=;/);
  assert.match(cookie, /Max-Age=0/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
});

test("state-changing requests require an exact same-origin Origin header", () => {
  const same = new Request("https://orgarank.tech/api/auth/logout", {
    method: "POST",
    headers: { Origin: "https://orgarank.tech" },
  });
  const cross = new Request("https://orgarank.tech/api/auth/logout", {
    method: "POST",
    headers: { Origin: "https://evil.example" },
  });
  const missing = new Request("https://orgarank.tech/api/auth/logout", { method: "POST" });
  assert.equal(isSameOriginMutation(same), true);
  assert.equal(isSameOriginMutation(cross), false);
  assert.equal(isSameOriginMutation(missing), false);
});
