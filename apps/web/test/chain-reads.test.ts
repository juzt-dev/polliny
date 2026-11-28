import { BN } from "@anchor-lang/core";
import { Keypair } from "@solana/web3.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ChainContext, fetchRewardVault, fetchStudy, fetchVaultMoves, parseWallet, setChainForTests } from "@/lib/chain";
import { rewardStateOf, studyId, vaultTokenAddress } from "@/lib/escrow";

const vaultFetch = vi.fn();
const studyFetch = vi.fn();
const CAMPAIGN = "4f6c1a52-9d1e-4b7a-8c3e-2a5b6d7e8f90";

beforeEach(() => {
  vaultFetch.mockReset();
  studyFetch.mockReset();
  setChainForTests({
    connection: {},
    program: { account: { rewardVault: { fetchNullable: vaultFetch }, study: { fetchNullable: studyFetch } } },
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

describe("fetchVaultMoves", () => {
  it("reads a history that holds a version 1 transaction", async () => {
    const sponsor = Keypair.generate().publicKey;
    const token = vaultTokenAddress(sponsor);
    const other = Keypair.generate().publicKey;
    const parsed = (version: 0 | 1, pre: string, post: string) => ({
      version,
      transaction: { message: { accountKeys: [{ pubkey: other }, { pubkey: token }] } },
      meta: {
        preTokenBalances: [{ accountIndex: 1, uiTokenAmount: { amount: pre } }],
        postTokenBalances: [{ accountIndex: 1, uiTokenAmount: { amount: post } }],
      },
    });
    const history = [
      { sig: "pay", blockTime: 1_795_900_000, tx: parsed(1, "12000000", "6897959") },
      { sig: "fund", blockTime: 1_795_800_000, tx: parsed(0, "0", "12000000") },
    ];
    const connection = {
      async getSignaturesForAddress() {
        return history.map((h) => ({ signature: h.sig, blockTime: h.blockTime, err: null }));
      },
      // Like the RPC: one transaction newer than the version asked for fails the whole batch.
      async getParsedTransactions(sigs: string[], { maxSupportedTransactionVersion }: { maxSupportedTransactionVersion: number }) {
        const txs = sigs.map((s) => history.find((h) => h.sig === s)!.tx);
        const newest = Math.max(...txs.map((t) => t.version));
        if (newest > maxSupportedTransactionVersion) {
          throw new Error(`failed to get transactions: Transaction version (${newest}) is not supported by the requesting client.`);
        }
        return txs;
      },
    };
    setChainForTests({ connection, program: {} } as unknown as ChainContext);

    expect(await fetchVaultMoves(sponsor.toBase58(), 10)).toEqual([
      { signature: "pay", at: new Date(1_795_900_000_000).toISOString(), delta: -5_102_041n },
      { signature: "fund", at: new Date(1_795_800_000_000).toISOString(), delta: 12_000_000n },
    ]);
  });
});

describe("rewardStateOf", () => {
  it("maps the program's status enum, including retired encodings", () => {
    expect(rewardStateOf({ allocated: {} })).toBe("allocated");
    expect(rewardStateOf({ paid: {} })).toBe("paid");
    expect(rewardStateOf({ reserved1: {} })).toBe("unavailable");
    expect(rewardStateOf({ reserved3: {} })).toBe("unavailable");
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
