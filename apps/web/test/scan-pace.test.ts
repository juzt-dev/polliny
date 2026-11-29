import { PublicKey } from "@solana/web3.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ActivityRpc, isRateLimited, pacedRpc, pacer } from "@/lib/research/analytics";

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

  it("holds a sleeping turn back when the gap widens during its sleep", async () => {
    let gap = 125;
    const pace = pacer(() => gap);
    const started: number[] = [];
    const calls = [0, 1, 2].map(() => pace(async () => started.push(Date.now())));
    // A refusal lands at 165 ms, while the third turn sleeps toward 250 ms.
    setTimeout(() => (gap = 250), 165);
    await vi.runAllTimersAsync();
    await Promise.all(calls);
    expect(started).toEqual([0, 125, 375]);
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

describe("pacedRpc rate-limit retries", () => {
  const tooMany = () => new Error("429 Too Many Requests: Too Many Requests");
  const wallet = new PublicKey("11111111111111111111111111111111");
  const opts = { maxSupportedTransactionVersion: 1 };

  /** A clock whose sleeps pass instantly, recording each one. */
  function virtualClock() {
    const clock = {
      t: 0,
      slept: [] as number[],
      now: () => clock.t,
      sleep: async (ms: number) => {
        clock.slept.push(ms);
        clock.t += ms;
      },
    };
    return clock;
  }

  /** An RPC whose getTransaction answers each call from `outcomes` in turn, logging start times. */
  function scriptedRpc(clock: { now(): number }, outcomes: ("ok" | "429" | "boom")[]) {
    const started: [string, number][] = [];
    const rpc: ActivityRpc = {
      getSignaturesForAddress: async () => [],
      getTransaction: async (signature) => {
        started.push([signature, clock.now()]);
        const next = outcomes.shift() ?? "ok";
        if (next === "429") throw tooMany();
        if (next === "boom") throw new Error("socket hang up");
        return null;
      },
    };
    return { rpc, started };
  }

  it("retries a refused call through the pace, then widens and eases the gap", async () => {
    const clock = virtualClock();
    const { rpc, started } = scriptedRpc(clock, ["429", "ok", "ok"]);
    const paced = pacedRpc(rpc, 10, { clock, random: () => 0.5 });
    await paced.getTransaction("a", opts);
    await paced.getTransaction("b", opts);
    // a: refused at 0, backs off 1 s, retried at 1000. The gap doubled to 200 ms, then eased 10% to 180.
    expect(started).toEqual([
      ["a", 0],
      ["a", 1000],
      ["b", 1180],
    ]);
  });

  it("backs off about 1, 2, 4, 8 s and gives up on the fifth refusal", async () => {
    const clock = virtualClock();
    const { rpc, started } = scriptedRpc(clock, ["429", "429", "429", "429", "429", "ok"]);
    const paced = pacedRpc(rpc, 10, { clock, random: () => 0.5 });
    await expect(paced.getTransaction("a", opts)).rejects.toThrow(/429/);
    expect(started).toHaveLength(5);
    expect(clock.slept.filter((ms) => ms >= 1000)).toEqual([1000, 2000, 4000, 8000]);
  });

  it("jitters each backoff by up to 25% either way", async () => {
    const low = virtualClock();
    await pacedRpc(scriptedRpc(low, ["429"]).rpc, 10, { clock: low, random: () => 0 }).getTransaction("a", opts);
    const high = virtualClock();
    await pacedRpc(scriptedRpc(high, ["429"]).rpc, 10, { clock: high, random: () => 1 }).getTransaction("a", opts);
    expect(low.slept[0]).toBe(750);
    expect(high.slept[0]).toBe(1250);
  });

  it("does not retry other errors", async () => {
    const clock = virtualClock();
    const { rpc, started } = scriptedRpc(clock, ["boom"]);
    await expect(pacedRpc(rpc, 10, { clock }).getTransaction("a", opts)).rejects.toThrow("socket hang up");
    expect(started).toHaveLength(1);
  });

  it("retries signature pages too", async () => {
    const clock = virtualClock();
    let calls = 0;
    const rpc: ActivityRpc = {
      getSignaturesForAddress: async () => {
        if (calls++ === 0) throw tooMany();
        return [];
      },
      getTransaction: async () => null,
    };
    await expect(pacedRpc(rpc, 10, { clock, random: () => 0.5 }).getSignaturesForAddress(wallet)).resolves.toEqual([]);
    expect(calls).toBe(2);
  });
});

describe("isRateLimited", () => {
  it("knows a 429 by status text or JSON-RPC code", () => {
    expect(isRateLimited(new Error("429 Too Many Requests: Too Many Requests"))).toBe(true);
    expect(isRateLimited(Object.assign(new Error("rate limited"), { code: -32429 }))).toBe(true);
    expect(isRateLimited(new Error("slot 4290 skipped"))).toBe(false);
    expect(isRateLimited(new Error("fetch failed"))).toBe(false);
    expect(isRateLimited(null)).toBe(false);
  });
});
