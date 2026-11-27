import { BN } from "@anchor-lang/core";
import { Keypair } from "@solana/web3.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type ChainContext,
  clearShopStatsCache,
  fetchCommissionStatus,
  getShopStats,
  parseWallet,
  setChainForTests,
} from "@/lib/chain";
import { centsFromUsd, usdFromCents, usdFromUnits } from "@/lib/usd";

const shopFetch = vi.fn();
const commissionFetch = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  shopFetch.mockReset();
  commissionFetch.mockReset();
  clearShopStatsCache();
  setChainForTests({
    connection: {},
    program: {
      account: {
        shop: { fetchNullable: shopFetch },
        commission: { fetchNullable: commissionFetch },
      },
    },
  } as unknown as ChainContext);
});

afterEach(() => {
  vi.useRealTimers();
  setChainForTests(undefined);
});

describe("getShopStats", () => {
  const authority = Keypair.generate().publicKey.toBase58();

  it("derives the refund rate and caches the account for 60 s", async () => {
    shopFetch.mockResolvedValue({
      commissionBps: 1500,
      ordersLocked: new BN(8),
      ordersCancelled: new BN(2),
    });
    expect(await getShopStats(authority)).toEqual({
      commissionBps: 1500,
      ordersLocked: 8,
      ordersCancelled: 2,
      refundRate: 0.25,
    });
    await getShopStats(authority);
    expect(shopFetch).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(60_001);
    await getShopStats(authority);
    expect(shopFetch).toHaveBeenCalledTimes(2);
  });

  it("uses max(orders_locked, 1) and returns null for a missing Shop account", async () => {
    shopFetch.mockResolvedValueOnce({
      commissionBps: 1000,
      ordersLocked: new BN(0),
      ordersCancelled: new BN(0),
    });
    expect((await getShopStats(authority))?.refundRate).toBe(0);

    clearShopStatsCache();
    shopFetch.mockResolvedValueOnce(null);
    expect(await getShopStats(authority)).toBeNull();
  });
});

describe("fetchCommissionStatus", () => {
  it("maps the Anchor enum to the DB status", async () => {
    commissionFetch.mockResolvedValueOnce({ status: { released: {} } });
    const authority = Keypair.generate().publicKey.toBase58();
    expect(await fetchCommissionStatus(authority, "ab".repeat(32))).toBe("Released");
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

describe("usd helpers", () => {
  it("formats units and cents with at least two decimals", () => {
    expect(usdFromUnits(3_000_000)).toBe("3.00");
    expect(usdFromUnits(1_250_000n)).toBe("1.25");
    expect(usdFromUnits(2_255_000)).toBe("2.255");
    expect(usdFromUnits(0)).toBe("0.00");
    expect(usdFromCents(4505)).toBe("45.05");
  });

  it("parses USD amounts into cents", () => {
    expect(centsFromUsd("50")).toBe(5000);
    expect(centsFromUsd("25.5")).toBe(2550);
    expect(centsFromUsd("25.55")).toBe(2555);
    expect(centsFromUsd("2.555")).toBeNull();
    expect(centsFromUsd("-1")).toBeNull();
  });
});
