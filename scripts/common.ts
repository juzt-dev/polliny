import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  sendAndConfirmTransaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import { assertDevnet, explorerTx, parseRpcUrl } from "@polliny/chain";

export function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing env var ${name}`);
  return value;
}

/**
 * Connects to SOLANA_RPC_URL and verifies by genesis hash that it is devnet
 * (the Solana CLI default may point at mainnet). Read-only RPC call; nothing
 * is signed before this resolves.
 */
export async function devnetConnection(): Promise<Connection> {
  const url = parseRpcUrl(requireEnv("SOLANA_RPC_URL")).toString();
  const connection = new Connection(url, "confirmed");
  await assertDevnet(connection);
  return connection;
}

/** Loads a keypair from the JSON file named by `envName`. Never falls back to ~/.config/solana/id.json. */
export function loadKeypair(envName: string): Keypair {
  const raw = requireEnv(envName);
  const path = raw.startsWith("~/") ? `${homedir()}${raw.slice(1)}` : raw;
  const bytes = JSON.parse(readFileSync(path, "utf8")) as number[];
  return Keypair.fromSecretKey(Uint8Array.from(bytes));
}

export function parsePubkey(envName: string): PublicKey {
  const value = requireEnv(envName);
  try {
    return new PublicKey(value);
  } catch {
    throw new Error(`${envName} is not a valid public key`);
  }
}

export async function send(
  connection: Connection,
  label: string,
  instructions: TransactionInstruction[],
  signers: Keypair[],
): Promise<string> {
  const [payer] = signers;
  if (!payer) throw new Error("send requires at least one signer");
  const sig = await sendAndConfirmTransaction(connection, new Transaction().add(...instructions), signers, {
    commitment: "confirmed",
  });
  console.log(`${label}: ${explorerTx(sig)}`);
  return sig;
}
