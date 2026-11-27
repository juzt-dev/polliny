import { BN } from "@anchor-lang/core";
import { Keypair } from "@solana/web3.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ChainContext, fetchRewardVault, parseWallet, setChainForTests } from "@/lib/chain";
import { rewardStateOf } from "@/lib/escrow";

const vaultFetch = vi.fn();

beforeEach(() => {
  vaultFetch.mockReset();
  setChainForTests({
    connection: {},
    program: { account: { shop: { fetchNullable: vaultFetch } } },
  } as unknown as ChainContext);
});

afterEach(() => {
  setChainForTests(undefined);
});

describe("fetchRewardVault", () => {
  const sponsor = Keypair.generate().publicKey.toBase58();

  it("returns the vault balances as base-unit strings", async () => {
    vaultFetch.mockResolvedValueOnce({
      holdSeconds: new BN(0),
      freeBalance: new BN(12_000_000),
      lockedBalance: new BN(1_020_408),
      amountReleased: new BN(2_000_000),
    });
    expect(await fetchRewardVault(sponsor)).toEqual({
      holdSeconds: 0,
      freeUnits: "12000000",
      lockedUnits: "1020408",
    });
  });

  it("returns null when the vault does not exist", async () => {
    vaultFetch.mockResolvedValueOnce(null);
    expect(await fetchRewardVault(sponsor)).toBeNull();
  });

  it("rejects a sponsor that is not a wallet address", async () => {
    await expect(fetchRewardVault("not-a-wallet")).rejects.toThrow(/Invalid sponsor wallet/);
  });
});

describe("rewardStateOf", () => {
  it("maps the program's status enum to research states", () => {
    expect(rewardStateOf({ locked: {} })).toBe("allocated");
    expect(rewardStateOf({ released: {} })).toBe("paid");
    expect(rewardStateOf({ cancelled: {} })).toBe("cancelled");
    expect(rewardStateOf({ unfunded: {} })).toBe("unfunded");
    expect(() => rewardStateOf({ other: {} })).toThrow(/Unknown/);
  });
});

describe("parseWallet", () => {
  it("accepts only canonical base58 32-byte keys", () => {
    const wallet = Keypair.generate().publicKey.toBase58();
    expect(parseWallet(wallet)?.toBase58()).toBe(wallet);
    // `${wallet}x` was flaky: a 43-char key plus one char can be another valid key.
    for (const bad of [undefined, 42, "", "abc", "0".repeat(44), `${wallet}xx`]) {
      expect(parseWallet(bad)).toBeNull();
    }
  });
});
