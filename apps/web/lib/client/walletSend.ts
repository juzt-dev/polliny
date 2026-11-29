import type { SolanaSignAndSendTransactionInput } from "@solana/wallet-standard-features";
import type { WalletAccount } from "@wallet-standard/base";

/** Every transaction is sent on devnet. */
export const DEVNET_CHAIN = "solana:devnet" as const;

/**
 * What the wallet is asked to sign and send. It carries no send options: Solflare
 * rejects the standard `commitment` key ("Unrecognized key"), and sendInstructions
 * confirms the signature itself.
 */
export function devnetSendInput(account: WalletAccount, transaction: Uint8Array): SolanaSignAndSendTransactionInput {
  return { account, chain: DEVNET_CHAIN, transaction };
}
