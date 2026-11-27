import { utils } from "@anchor-lang/core";
import { ed25519 } from "@noble/curves/ed25519";
import { Keypair } from "@solana/web3.js";
import { beforeEach, describe, expect, it } from "vitest";
import {
  SESSION_COOKIE,
  checkLogin,
  readCookie,
  requireSponsorSession,
  sessionCookie,
  signSession,
  verifySession,
} from "@/lib/session";
import { sponsorLoginMessage } from "@/lib/research/login";

const SECRET = "x".repeat(32);
const sponsor = Keypair.generate();
const AUTHORITY = sponsor.publicKey.toBase58();
const NOW = 1_800_000_000;

function sign(message: string, kp: Keypair = sponsor): string {
  return utils.bytes.bs58.encode(
    ed25519.sign(new TextEncoder().encode(message), kp.secretKey.slice(0, 32)),
  );
}

beforeEach(() => {
  process.env.SESSION_SECRET = SECRET;
});

describe("session token", () => {
  it("round-trips the authority until it expires", () => {
    const token = signSession(AUTHORITY, NOW + 60);
    expect(verifySession(token, NOW)).toBe(AUTHORITY);
    expect(verifySession(token, NOW + 59)).toBe(AUTHORITY);
    expect(verifySession(token, NOW + 60)).toBeNull();
  });

  it("rejects a tampered authority, expiry or mac", () => {
    const token = signSession(AUTHORITY, NOW + 60);
    const [, exp, mac] = token.split(".");
    const other = Keypair.generate().publicKey.toBase58();
    expect(verifySession(`${other}.${exp}.${mac}`, NOW)).toBeNull();
    expect(verifySession(`${AUTHORITY}.${Number(exp) + 3600}.${mac}`, NOW)).toBeNull();
    expect(verifySession(`${AUTHORITY}.${exp}.${mac.startsWith("A") ? "B" : "A"}${mac.slice(1)}`, NOW)).toBeNull();
    expect(verifySession(`${AUTHORITY}.${exp}`, NOW)).toBeNull();
    expect(verifySession("", NOW)).toBeNull();
  });

  it("rejects a token signed with another secret", () => {
    const token = signSession(AUTHORITY, NOW + 60, "y".repeat(32));
    expect(verifySession(token, NOW)).toBeNull();
  });

  it("refuses to work without a strong SESSION_SECRET", () => {
    process.env.SESSION_SECRET = "short";
    expect(() => signSession(AUTHORITY, NOW + 60)).toThrow(/SESSION_SECRET/);
  });

  it("is set as an httpOnly SameSite=Lax 12 h cookie and cleared with Max-Age=0", () => {
    const cookie = sessionCookie("abc");
    expect(cookie).toContain(`${SESSION_COOKIE}=abc`);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Max-Age=43200");
    expect(sessionCookie(null)).toContain("Max-Age=0");
  });

  it("reads the cookie and guards with 401", async () => {
    const token = signSession(AUTHORITY, Math.floor(Date.now() / 1000) + 60);
    const req = new Request("http://x/", {
      headers: { cookie: `a=1; ${SESSION_COOKIE}=${token}` },
    });
    expect(readCookie(req, SESSION_COOKIE)).toBe(token);
    expect(requireSponsorSession(req)).toEqual({ authority: AUTHORITY });
    const denied = requireSponsorSession(new Request("http://x/"));
    expect(denied).toBeInstanceOf(Response);
    expect((denied as Response).status).toBe(401);
  });
});

describe("checkLogin", () => {
  const message = sponsorLoginMessage(AUTHORITY, NOW - 10);

  it("accepts a fresh message signed by the authority", () => {
    expect(checkLogin({ authority: AUTHORITY, message, signature: sign(message) }, NOW)).toEqual({
      ok: true,
      authority: AUTHORITY,
    });
  });

  it("rejects a message older than 5 minutes or from the future", () => {
    const old = sponsorLoginMessage(AUTHORITY, NOW - 301);
    expect(checkLogin({ authority: AUTHORITY, message: old, signature: sign(old) }, NOW).ok).toBe(false);
    const future = sponsorLoginMessage(AUTHORITY, NOW + 120);
    expect(
      checkLogin({ authority: AUTHORITY, message: future, signature: sign(future) }, NOW).ok,
    ).toBe(false);
  });

  it("rejects another wallet's signature or a message for another authority", () => {
    const other = Keypair.generate();
    expect(
      checkLogin({ authority: AUTHORITY, message, signature: sign(message, other) }, NOW).ok,
    ).toBe(false);
    const theirs = sponsorLoginMessage(other.publicKey.toBase58(), NOW);
    expect(
      checkLogin({ authority: AUTHORITY, message: theirs, signature: sign(theirs, other) }, NOW).ok,
    ).toBe(false);
  });

  it("rejects a malformed message or signature", () => {
    const loose = `${message} `;
    expect(checkLogin({ authority: AUTHORITY, message: loose, signature: sign(loose) }, NOW).ok).toBe(false);
    expect(checkLogin({ authority: AUTHORITY, message, signature: "nope" }, NOW).ok).toBe(false);
    expect(checkLogin({ authority: "bad", message, signature: sign(message) }, NOW).ok).toBe(false);
  });
});
