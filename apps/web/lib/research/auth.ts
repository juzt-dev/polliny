import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { jsonError } from "@/lib/http";
import { type ParticipantRow, getParticipant } from "@/lib/research/store";

/** Wallet challenges live this long. */
export const CHALLENGE_TTL_MS = 5 * 60_000;
export const CHALLENGE_PURPOSE = "research-participation";

/** The participant's public origin, bound into the signed message. */
export function appDomain(request: Request): string {
  const base = process.env.PUBLIC_BASE_URL?.trim();
  try {
    return new URL(base || request.url).host;
  } catch {
    return new URL(request.url).host;
  }
}

/**
 * The exact message a participant signs. Binds domain, purpose, campaign,
 * wallet, nonce and expiry, so a signature cannot be replayed elsewhere.
 */
export function challengeMessage(c: {
  domain: string;
  campaignId: string;
  wallet: string;
  nonce: string;
  expiresAt: string;
}): string {
  return [
    `${c.domain} wants you to prove you own this Solana wallet.`,
    "",
    "Purpose: join a Polliny research study (no transaction, no cost).",
    `Study: ${c.campaignId}`,
    `Wallet: ${c.wallet}`,
    `Nonce: ${c.nonce}`,
    `Expires: ${c.expiresAt}`,
  ].join("\n");
}

export function newNonce(): string {
  return randomBytes(16).toString("hex");
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** `{participantId}.{secret}`; only the secret's hash is stored. */
export function issueToken(): { secret: string; hash: string } {
  const secret = randomBytes(32).toString("base64url");
  return { secret, hash: sha(secret) };
}

export function formatToken(participantId: string, secret: string): string {
  return `${participantId}.${secret}`;
}

/** The participant of a valid `Authorization: Bearer` token, or a 401 response. */
export async function requireParticipant(request: Request): Promise<ParticipantRow | Response> {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer ([0-9a-f-]{36})\.([A-Za-z0-9_-]{20,})$/i.exec(header.trim());
  if (!match) return jsonError(401, "verify your wallet first");
  const participant = await getParticipant(match[1]);
  if (!participant) return jsonError(401, "verify your wallet first");
  const expected = Buffer.from(participant.token_hash, "hex");
  const given = Buffer.from(sha(match[2]), "hex");
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return jsonError(401, "verify your wallet first");
  }
  return participant;
}
