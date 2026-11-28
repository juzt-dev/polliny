"use client";

import { utils } from "@anchor-lang/core";
import { assertDevnet, toUnits } from "@polliny/chain";
import idl from "@polliny/chain/idl";
import { Connection, PublicKey, Transaction, type TransactionInstruction } from "@solana/web3.js";
import { looksOffNetwork, setOffNetwork } from "@/lib/client/network";
import type { WalletState } from "@/lib/client/wallet";
import { closeStudyIx, depositIx, openVaultIx, reserveStudyIx, withdrawIx } from "@/lib/escrow";

/**
 * Browser-side transaction building. Reads use a public devnet RPC (the
 * server's RPC key never reaches the browser); the wallet signs and sends.
 */

const RPC_URL = process.env.NEXT_PUBLIC_SOLANA_RPC_URL || "https://api.devnet.solana.com";

let connection: Connection | undefined;
let devnetChecked: Promise<void> | undefined;

function getConnection(): Connection {
  connection ??= new Connection(RPC_URL, "confirmed");
  return connection;
}

/** Program errors by code, from the IDL, for readable failures. */
const PROGRAM_ERRORS = new Map(
  (idl as { errors?: { code: number; msg: string }[] }).errors?.map((e) => [e.code, e.msg]) ?? [],
);

/** A user-facing message for a failed transaction or rejected signature. */
export function describeTxError(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  const custom = /custom program error: 0x([0-9a-f]+)/i.exec(text) ?? /"Custom":(\d+)/.exec(text);
  if (custom) {
    const code = custom[0].startsWith("custom") ? parseInt(custom[1], 16) : Number(custom[1]);
    const msg = PROGRAM_ERRORS.get(code);
    if (msg) return msg;
  }
  if (/reject|denied|cancel/i.test(text)) return "You declined the request in your wallet.";
  if (looksOffNetwork(err)) {
    return "The transaction did not reach Solana devnet. Check that your wallet is set to Devnet, then try again.";
  }
  if (/insufficient (funds|lamports)|0x1\b/i.test(text)) {
    return "Not enough SOL or USDC in the wallet for this transaction.";
  }
  return text.length > 240 ? `${text.slice(0, 240)}…` : text;
}

/**
 * Builds a transaction from `ixs` with the wallet as fee payer, has the
 * wallet sign and send it on devnet, and waits for confirmation.
 * Returns the base58 signature.
 */
export async function sendInstructions(
  wallet: WalletState,
  ixs: TransactionInstruction[],
): Promise<string> {
  try {
    const signature = await signSendConfirm(wallet, ixs);
    setOffNetwork(false);
    return signature;
  } catch (err) {
    if (looksOffNetwork(err)) setOffNetwork(true);
    throw err;
  }
}

async function signSendConfirm(wallet: WalletState, ixs: TransactionInstruction[]): Promise<string> {
  if (!wallet.address) throw new Error("Connect your wallet first");
  const conn = getConnection();
  devnetChecked ??= assertDevnet(conn).catch((err: unknown) => {
    devnetChecked = undefined;
    throw err;
  });
  await devnetChecked;

  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const tx = new Transaction({
    feePayer: new PublicKey(wallet.address),
    blockhash,
    lastValidBlockHeight,
  }).add(...ixs);
  const raw = await wallet.signAndSend(
    tx.serialize({ requireAllSignatures: false, verifySignatures: false }),
  );
  const signature = utils.bytes.bs58.encode(raw);
  const result = await conn.confirmTransaction(
    { signature, blockhash, lastValidBlockHeight },
    "confirmed",
  );
  if (result.value.err) {
    throw new Error(`Transaction failed: ${JSON.stringify(result.value.err)}`);
  }
  return signature;
}

const key = (address: string) => new PublicKey(address);

/** The sponsor's reward vault and study budget, signed by the connected sponsor wallet. */
export const vaultTx = {
  open: async (wallet: WalletState) => sendInstructions(wallet, [await openVaultIx(key(wallet.address!))]),

  /** `usd` like "20" or "2.5". */
  deposit: async (wallet: WalletState, usd: string) =>
    sendInstructions(wallet, [await depositIx(key(wallet.address!), toUnits(usd))]),

  /** Deposits base units; opens the vault in the same transaction when it does not exist yet. */
  depositUnits: async (wallet: WalletState, units: bigint, openFirst: boolean) => {
    const sponsor = key(wallet.address!);
    return sendInstructions(wallet, [...(openFirst ? [await openVaultIx(sponsor)] : []), await depositIx(sponsor, units)]);
  },

  /** Sends free vault balance back to the signed-in wallet's USDC account. */
  withdraw: async (wallet: WalletState, units: bigint) => sendInstructions(wallet, [await withdrawIx(key(wallet.address!), units)]),

  reserveStudy: async (wallet: WalletState, campaignId: string, rewardUnits: string, maxParticipants: number) =>
    sendInstructions(wallet, [
      await reserveStudyIx(key(wallet.address!), campaignId, BigInt(rewardUnits), maxParticipants),
    ]),

  /** Closes the study on chain: its unallocated budget goes back to the vault's free balance. */
  closeStudy: async (wallet: WalletState, campaignId: string) =>
    sendInstructions(wallet, [await closeStudyIx(key(wallet.address!), campaignId)]),
};
