import { utils } from "@anchor-lang/core";
import { ed25519 } from "@noble/curves/ed25519";
import type { PublicKey } from "@solana/web3.js";

/** Base58 decode, or null when the string is not base58. */
export function decodeBase58(value: unknown): Uint8Array | null {
  if (typeof value !== "string" || value.length === 0) return null;
  try {
    return Uint8Array.from(utils.bytes.bs58.decode(value));
  } catch {
    return null;
  }
}

/** Whether `signature` (base58) is the wallet's ed25519 signature of the UTF-8 `message`. */
export function verifyWalletSignature(
  wallet: PublicKey,
  message: string,
  signature: unknown,
): boolean {
  const sig = decodeBase58(signature);
  if (!sig || sig.length !== 64) return false;
  try {
    return ed25519.verify(sig, new TextEncoder().encode(message), wallet.toBytes());
  } catch {
    return false;
  }
}
