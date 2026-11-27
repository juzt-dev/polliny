import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { parseWallet } from "@/lib/chain";
import { jsonError } from "@/lib/http";
import { LOGIN_MESSAGE_TTL_SECONDS, sponsorLoginMessage } from "@/lib/research/login";
import { verifyWalletSignature } from "@/lib/walletSignature";

/** Sign-In-With-Solana-lite: a signed login message buys an HMAC-signed sponsor session cookie. */

export const SESSION_COOKIE = "polliny_sponsor";
export const SESSION_TTL_SECONDS = 12 * 60 * 60;
/** A login message dated this far in the future is still accepted (clock skew). */
const MAX_CLOCK_SKEW_SECONDS = 60;
const MIN_SECRET_LENGTH = 32;

function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(`SESSION_SECRET must be set to at least ${MIN_SECRET_LENGTH} characters`);
  }
  return secret;
}

function mac(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

/** `{sponsor}.{expiresAtUnix}.{hmac}`; the sponsor wallet is base58, so `.` never appears in it. */
export function signSession(sponsor: string, expiresAtUnix: number, secret = sessionSecret()): string {
  const payload = `${sponsor}.${expiresAtUnix}`;
  return `${payload}.${mac(payload, secret)}`;
}

/** The session's sponsor wallet when the token is untampered and unexpired, else null. */
export function verifySession(
  token: string | undefined | null,
  nowUnix = Math.floor(Date.now() / 1000),
  secret = sessionSecret(),
): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [sponsor, exp, given] = parts;
  const expected = Buffer.from(mac(`${sponsor}.${exp}`, secret));
  const actual = Buffer.from(given);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  if (!/^\d+$/.test(exp) || Number(exp) <= nowUnix) return null;
  return parseWallet(sponsor) ? sponsor : null;
}

export type LoginCheck = { ok: true; sponsor: string } | { ok: false; error: string };

/**
 * Checks a login: `message` must be exactly `sponsorLoginMessage(sponsor, issuedAt)`
 * for an issuedAt within the last 5 minutes, signed (base58 ed25519) by `sponsor`.
 */
export function checkLogin(
  input: { sponsor: unknown; message: unknown; signature: unknown },
  nowUnix = Math.floor(Date.now() / 1000),
): LoginCheck {
  const wallet = parseWallet(input.sponsor);
  if (!wallet) return { ok: false, error: "invalid sponsor wallet" };
  const sponsor = wallet.toBase58();
  if (typeof input.message !== "string") return { ok: false, error: "missing message" };
  const match = /^Polliny sponsor sign-in: ([1-9A-HJ-NP-Za-km-z]{32,44}):(\d{1,12})$/.exec(input.message);
  if (!match || match[1] !== sponsor) return { ok: false, error: "malformed message" };
  const issuedAt = Number(match[2]);
  if (input.message !== sponsorLoginMessage(sponsor, issuedAt)) {
    return { ok: false, error: "malformed message" };
  }
  if (issuedAt > nowUnix + MAX_CLOCK_SKEW_SECONDS || nowUnix - issuedAt > LOGIN_MESSAGE_TTL_SECONDS) {
    return { ok: false, error: "login message expired; sign a new one" };
  }
  if (!verifyWalletSignature(wallet, input.message, input.signature)) {
    return { ok: false, error: "invalid signature" };
  }
  return { ok: true, sponsor };
}

/** The `Set-Cookie` value for a new session (or for clearing it when `token` is null). */
export function sessionCookie(token: string | null): string {
  const attrs = [
    `${SESSION_COOKIE}=${token ?? ""}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${token ? SESSION_TTL_SECONDS : 0}`,
  ];
  if (process.env.NODE_ENV === "production") attrs.push("Secure");
  return attrs.join("; ");
}

/** One cookie's value from a request's `Cookie` header. */
export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return null;
}

/** The signed-in sponsor wallet, or a 401 response to return as is. */
export function requireSponsorSession(request: Request): { sponsor: string } | Response {
  const sponsor = verifySession(readCookie(request, SESSION_COOKIE));
  if (!sponsor) return jsonError(401, "sign in with the sponsor wallet first");
  return { sponsor };
}
