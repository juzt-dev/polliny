import { BN } from "@anchor-lang/core";
import { Keypair } from "@solana/web3.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ChainContext, fetchRewardVault, fetchStudy, parseWallet, setChainForTests } from "@/lib/chain";
import { rewardStateOf, studyId } from "@/lib/escrow";

const vaultFetch = vi.fn();
const studyFetch = vi.fn();
const CAMPAIGN = "4f6c1a52-9d1e-4b7a-8c3e-2a5b6d7e8f90";

beforeEach(() => {
  vaultFetch.mockReset();
  studyFetch.mockReset();
  setChainForTests({
    connection: {},
    program: { account: { shop: { fetchNullable: vaultFetch }, study: { fetchNullable: studyFetch } } },
  } as unknown as ChainContext);
});

describe("studyId", () => {
  it("is the campaign UUID as 16 bytes", () => {
    expect(Buffer.from(studyId(CAMPAIGN)).toString("hex")).toBe(CAMPAIGN.replaceAll("-", ""));
    expect(() => studyId("c1")).toThrow(/not a UUID/);
  });
});

describe("fetchStudy", () => {
  const sponsor = Keypair.generate().publicKey.toBase58();

  it("returns the study's terms and budget as base-unit strings", async () => {
    studyFetch.mockResolvedValueOnce({
      rewardUnits: new BN(5_000_000),
      grossUnits: new BN(5_102_041),
      feeBps: 200,
      maxRewards: 3,
      rewardsAllocated: 1,
      reservedUnits: new BN(10_204_082),
      closed: false,
    });
    expect(await fetchStudy(sponsor, CAMPAIGN)).toEqual({
      rewardUnits: "5000000",
      grossUnits: "5102041",
      feeBps: 200,
      maxRewards: 3,
      rewardsAllocated: 1,
      reservedUnits: "10204082",
      closed: false,
    });
  });

  it("returns null before the sponsor reserved the budget", async () => {
    studyFetch.mockResolvedValueOnce(null);
    expect(await fetchStudy(sponsor, CAMPAIGN)).toBeNull();
  });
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
