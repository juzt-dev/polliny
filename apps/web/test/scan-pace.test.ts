import { PublicKey } from "@solana/web3.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ActivityRpc, pacedRpc, pacer } from "@/lib/research/analytics";

describe("pacer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
  });
  afterEach(() => vi.useRealTimers());

  it("starts calls at least the gap apart, in the order they ask", async () => {
    const pace = pacer(100);
    const started: number[] = [];
    const calls = [1, 2, 3].map((n) =>
      pace(async () => {
        started.push(Date.now());
        return n;
      }),
    );
    await vi.runAllTimersAsync();
    expect(await Promise.all(calls)).toEqual([1, 2, 3]);
    expect(started).toEqual([0, 100, 200]);
  });

  it("measures the gap from each actual start, so a late timer pushes the rest back", async () => {
    let t = 0;
    // Every sleep fires 70 ms late, as a busy event loop would.
    const late = { now: () => t, sleep: async (ms: number) => void (t += ms + 70) };
    const pace = pacer(100, late);
    const started: number[] = [];
    await Promise.all([1, 2, 3, 4].map(() => pace(async () => started.push(t))));
    expect(started).toEqual([0, 170, 340, 510]);
    for (let i = 1; i < started.length; i++) expect(started[i] - started[i - 1]).toBeGreaterThanOrEqual(100);
  });

  it("rounds a fractional gap up, so truncating timers never start calls early", async () => {
    let t = 0;
    const slept: number[] = [];
    const clock = { now: () => t, sleep: async (ms: number) => void (slept.push(ms), (t += Math.trunc(ms))) };
    const pace = pacer(1000 / 60, clock);
    const started: number[] = [];
    await Promise.all(Array.from({ length: 7 }, () => pace(async () => started.push(t))));
    expect(slept.every(Number.isInteger)).toBe(true);
    // Seven calls at 60 per second need at least 100 ms between the first and the last.
    expect(started[6] - started[0]).toBeGreaterThanOrEqual(100);
  });

  it("does not wait once the gap has already passed", async () => {
    const pace = pacer(100);
    await pace(async () => undefined);
    vi.setSystemTime(500);
    const started: number[] = [];
    const call = pace(async () => started.push(Date.now()));
    await vi.runAllTimersAsync();
    await call;
    expect(started).toEqual([500]);
  });
});

describe("pacedRpc", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
  });
  afterEach(() => vi.useRealTimers());

  it("shares one pace between signature pages and transactions", async () => {
    const started: [string, number][] = [];
    const rpc: ActivityRpc = {
      getSignaturesForAddress: async () => {
        started.push(["sigs", Date.now()]);
        return [];
      },
      getTransaction: async (signature) => {
        started.push([signature, Date.now()]);
        return null;
      },
    };
    const paced = pacedRpc(rpc, 10);
    const wallet = new PublicKey("11111111111111111111111111111111");
    const calls = Promise.all([
      paced.getSignaturesForAddress(wallet, { limit: 5 }),
      paced.getTransaction("a", { maxSupportedTransactionVersion: 1 }),
      paced.getTransaction("b", { maxSupportedTransactionVersion: 1 }),
    ]);
    await vi.runAllTimersAsync();
    await calls;
    expect(started).toEqual([
      ["sigs", 0],
      ["a", 100],
      ["b", 200],
    ]);
  });
});
