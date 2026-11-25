import { PublicKey } from "@solana/web3.js";
import idl from "./idl/polliny.json";

/** Program id; must match `declare_id!` and `Anchor.toml`. */
export const PROGRAM_ID = new PublicKey(idl.address);

/** Circle's devnet USDC mint (6 decimals). */
export const USDC_MINT = new PublicKey("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");

/** Loader that owns upgradeable programs; its ProgramData PDA holds the upgrade authority. */
export const BPF_UPGRADEABLE_LOADER_ID = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");

export function explorerTx(sig: string): string {
  return `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
}
