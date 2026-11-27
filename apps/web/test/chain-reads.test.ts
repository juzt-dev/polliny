import { BN } from "@anchor-lang/core";
import { Keypair } from "@solana/web3.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ChainContext, commissionStatusOf, fetchShopAccount, parseWallet, setChainForTests } from "@/lib/chain";

const shopFetch = vi.fn();

beforeEach(() => {
  shopFetch.mockReset();
  setChainForTests({
    connection: {},
    program: { account: { shop: { fetchNullable: shopFetch } } },
  } as unknown as ChainContext);
});

afterEach(() => {
  setChainForTests(undefined);
});

describe("fetchShopAccount", () => {
  const sponsor = Keypair.generate().publicKey.toBase58();

  it("returns the vault balances as base-unit strings", async () => {
    shopFetch.mockResolvedValueOnce({
      holdSeconds: new BN(0),
      freeBalance: new BN(12_000_000),
      lockedBalance: new BN(1_020_408),
      amountReleased: new BN(2_000_000),
    });
    expect(await fetchShopAccount(sponsor)).toEqual({
      holdSeconds: 0,
      freeUnits: "12000000",
      lockedUnits: "1020408",
      amountReleasedUnits: "2000000",
    });
  });

  it("returns null when the vault account does not exist", async () => {
    shopFetch.mockResolvedValueOnce(null);
    expect(await fetchShopAccount(sponsor)).toBeNull();
  });
});

describe("commissionStatusOf", () => {
  it("maps the Anchor enum to the status name", () => {
    expect(commissionStatusOf({ released: {} })).toBe("Released");
    expect(commissionStatusOf({ unfunded: {} })).toBe("Unfunded");
    expect(() => commissionStatusOf({ other: {} })).toThrow(/Unknown/);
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
