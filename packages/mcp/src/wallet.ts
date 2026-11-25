import { readFileSync } from "node:fs";
import { utils } from "@anchor-lang/core";
import { ed25519 } from "@noble/curves/ed25519";
import { Keypair, type PublicKey } from "@solana/web3.js";

/** What the tools get: the public key and a message signer, never the secret key. */
export type AgentWallet = {
  readonly publicKey: PublicKey;
  /** Base58 ed25519 signature of the UTF-8 message. */
  signMessage(message: string): string;
};

/**
 * Loads a Solana CLI keypair file (a JSON array of 64 bytes). Errors name the
 * path only: parser messages can quote file contents, so they are dropped.
 */
export function loadKeypair(path: string): Keypair {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code ?? "unknown error";
    throw new Error(`Cannot read keypair file ${path} (${code})`);
  }
  const invalid = () =>
    new Error(`${path} is not a Solana keypair file (expected a JSON array of 64 numbers)`);
  let bytes: unknown;
  try {
    bytes = JSON.parse(text);
  } catch {
    throw invalid();
  }
  if (
    !Array.isArray(bytes) ||
    bytes.length !== 64 ||
    !bytes.every((b) => Number.isInteger(b) && b >= 0 && b <= 255)
  ) {
    throw invalid();
  }
  try {
    return Keypair.fromSecretKey(Uint8Array.from(bytes));
  } catch {
    throw invalid();
  }
}

export function createWallet(keypair: Keypair): AgentWallet {
  // The seed lives only in this closure; the returned object holds no key bytes.
  const seed = keypair.secretKey.slice(0, 32);
  return Object.freeze({
    publicKey: keypair.publicKey,
    signMessage: (message: string) =>
      utils.bytes.bs58.encode(ed25519.sign(new TextEncoder().encode(message), seed)),
  });
}
