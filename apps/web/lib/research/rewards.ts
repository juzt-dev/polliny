import { createHash } from "node:crypto";
import type { PublicKey } from "@solana/web3.js";

// The gross-up lives in ./fees so the browser can show a draft's cost; re-exported for server callers.
export { grossForPayout, payoutOf } from "./fees";

/**
 * 32-byte reference of one wallet's reward in one study:
 * sha256("research" || study account || wallet). The program recomputes it,
 * so the verifier cannot pick another, and it seeds the reward account, so a
 * second allocation for the same pair fails on chain: one reward per wallet
 * per study.
 */
export function rewardRef(study: PublicKey, wallet: PublicKey): Uint8Array {
  return Uint8Array.from(
    createHash("sha256").update("research").update(study.toBytes()).update(wallet.toBytes()).digest(),
  );
}

export const toHex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
