import { describe, expect, it } from "vitest";
import type { WalletAccount } from "@wallet-standard/base";
import { devnetSendInput } from "@/lib/client/walletSend";

describe("devnetSendInput", () => {
  it("asks for a devnet send with no options, which Solflare refuses", () => {
    const account = { address: "6EDa", publicKey: new Uint8Array(32), chains: [], features: [] } as WalletAccount;
    const transaction = new Uint8Array([1, 2, 3]);
    const input = devnetSendInput(account, transaction);
    expect(input).toEqual({ account, chain: "solana:devnet", transaction });
    expect(input).not.toHaveProperty("options");
  });
});
