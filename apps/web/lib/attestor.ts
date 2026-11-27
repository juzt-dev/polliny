import "server-only";
import { utils } from "@anchor-lang/core";
import { Keypair } from "@solana/web3.js";

/** Program errors (errors.rs) that make a retry pointless. */
const PERMANENT_PROGRAM_ERRORS: { name: string; code: number }[] = [
  { name: "NotLocked", code: 6004 },
  { name: "InvalidRefund", code: 6006 },
  { name: "AgentNotRegistered", code: 6007 },
];

export type ChainErrorKind =
  | { kind: "already_in_use" }
  | { kind: "permanent"; name: string }
  | { kind: "transient" };

/**
 * Classify a send/confirm failure from its message and simulation logs:
 * `already in use` means the reward (Commission) PDA exists, so it was locked
 * before; listed program errors are permanent; anything else is transient.
 */
export function classifyChainError(err: unknown): ChainErrorKind {
  const parts = [err instanceof Error ? err.message : String(err)];
  const logs = typeof err === "object" && err !== null ? (err as { logs?: unknown }).logs : undefined;
  if (Array.isArray(logs)) parts.push(...logs.map(String));
  const text = parts.join("\n");

  if (/already in use/i.test(text)) return { kind: "already_in_use" };
  for (const { name, code } of PERMANENT_PROGRAM_ERRORS) {
    if (
      text.includes(`Error Code: ${name}`) ||
      text.includes(`custom program error: 0x${code.toString(16)}`) ||
      text.includes(`"Custom":${code}`)
    ) {
      return { kind: "permanent", name };
    }
  }
  return { kind: "transient" };
}

const SECRET_KEY_FORMAT = "ATTESTOR_SECRET_KEY must be a JSON array of 64 bytes or a base58 64-byte secret key";

/** The 64 secret-key bytes of a JSON array or base58 string, or null. */
function secretKeyBytes(value: string): Uint8Array | null {
  if (value.startsWith("[")) {
    let bytes: unknown;
    try {
      bytes = JSON.parse(value);
    } catch {
      return null;
    }
    const valid =
      Array.isArray(bytes) && bytes.length === 64 && bytes.every((b) => Number.isInteger(b) && b >= 0 && b <= 255);
    return valid ? Uint8Array.from(bytes as number[]) : null;
  }
  try {
    const bytes = utils.bytes.bs58.decode(value);
    return bytes.length === 64 ? Uint8Array.from(bytes) : null;
  } catch {
    return null;
  }
}

/**
 * `ATTESTOR_SECRET_KEY` (the verifier key in `Config.attestor`): a Solana
 * keypair file's content (JSON array of 64 bytes) or the same 64 bytes in
 * base58. Errors never echo the value: it is a private key.
 */
export function parseSecretKey(raw: string | undefined): Keypair {
  const value = raw?.trim();
  if (!value) {
    throw new Error("Missing required environment variable: ATTESTOR_SECRET_KEY");
  }
  const bytes = secretKeyBytes(value);
  if (!bytes) throw new Error(SECRET_KEY_FORMAT);
  try {
    return Keypair.fromSecretKey(bytes);
  } catch {
    throw new Error(`${SECRET_KEY_FORMAT} (its public-key half does not match)`);
  }
}
