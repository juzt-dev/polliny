import { createHmac } from "node:crypto";
import { Keypair, MessageV1, PublicKey } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import {
  type ActivityRpc,
  type TxLike,
  checkEligibility,
  computeCohortMetrics,
  rpcHostOf,
  scanWallet,
  txCalledPrograms,
} from "@/lib/research/analytics";
import { normalizeProposal, verifyInsights } from "@/lib/research/ai";
import { challengeMessage, issueToken } from "@/lib/research/auth";
import type { CohortMetrics, WalletActivity } from "@/lib/research/contract";
import { checkCompletion, parseConversation, verifyWebhook } from "@/lib/research/elevenlabs";
import { grossForPayout, payoutOf, rewardRef, toHex } from "@/lib/research/rewards";

const JUP = "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4";
const RAY = "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8";
const OTHER = "11111111111111111111111111111111";
const DAY = 86_400;
const NOW = Date.UTC(2026, 10, 28) / 1000;

const key = (s: string) => new PublicKey(s);

/** A transaction calling each of `programs` in a top-level instruction. */
function tx(blockTime: number, programs: string[], err: unknown = null): TxLike {
  const message = { staticAccountKeys: programs.map(key), compiledInstructions: programs.map((_, i) => ({ programIdIndex: i })) };
  return { blockTime, meta: { err }, transaction: { message } };
}

type Entry = { sig: string; tx: TxLike | null; err?: unknown; version?: number };

/** Like mainnet RPC, refuses a transaction newer than the version the client asked for. */
function fakeRpc(entries: Entry[]): ActivityRpc {
  return {
    async getSignaturesForAddress(_a, opts) {
      return entries.slice(0, opts?.limit ?? 1000).map((e) => ({ signature: e.sig, blockTime: e.tx?.blockTime ?? null, err: e.err ?? null }));
    },
    async getTransaction(sig, { maxSupportedTransactionVersion }) {
      const entry = entries.find((e) => e.sig === sig);
      const version = entry?.version ?? 0;
      if (version > maxSupportedTransactionVersion) {
        throw new Error(
          `failed to get transaction: Transaction version (${version}) is not supported by the requesting client.`,
        );
      }
      return entry?.tx ?? null;
    },
  };
}

/** A real web3.js v1 message calling each of `programs` in a top-level instruction. */
function v1Tx(blockTime: number, programs: string[]): TxLike {
  const message = new MessageV1({
    header: { numRequiredSignatures: 1, numReadonlySignedAccounts: 0, numReadonlyUnsignedAccounts: programs.length },
    staticAccountKeys: [Keypair.generate().publicKey, ...programs.map(key)],
    recentBlockhash: Keypair.generate().publicKey.toBase58(),
    compiledInstructions: programs.map((_, i) => ({ programIdIndex: i + 1, accountKeyIndexes: [0], data: new Uint8Array() })),
  });
  return { blockTime, meta: { err: null }, transaction: { message } };
}

describe("analytics", () => {
  const wallet = Keypair.generate().publicKey;

  it("finds the latest target interaction and counts only successful target txs", async () => {
    const rpc = fakeRpc([
      { sig: "a", tx: tx(NOW - 2 * DAY, [OTHER]) },
      { sig: "b", tx: tx(NOW - 43 * DAY, [OTHER, JUP]) },
      { sig: "c", tx: tx(NOW - 50 * DAY, [JUP], { InstructionError: [0, "x"] }) },
      { sig: "d", tx: tx(NOW - 60 * DAY, [JUP]) },
    ]);
    const a = await scanWallet(rpc, wallet, { programIds: [JUP], scanLimit: 10, now: NOW * 1000 });
    expect(a.interactionCount).toBe(2);
    expect(a.daysSinceLast).toBe(43);
    expect(a.historyComplete).toBe(true);
    expect(a.scannedTxs).toBe(4);
  });

  it("credits a routed swap to the program the wallet called, not the pool it routed into", async () => {
    // A Jupiter swap: the only top-level instruction calls Jupiter; Raydium is in the keys for the inner call.
    const swap: TxLike = {
      blockTime: NOW - DAY,
      meta: { err: null },
      transaction: { message: { staticAccountKeys: [key(OTHER), key(JUP), key(RAY)], compiledInstructions: [{ programIdIndex: 1 }] } },
    };
    const rpc = fakeRpc([{ sig: "x", tx: swap }]);
    const opts = { scanLimit: 5, now: NOW * 1000 };
    expect((await scanWallet(rpc, wallet, { ...opts, programIds: [JUP] })).interactionCount).toBe(1);
    expect((await scanWallet(rpc, wallet, { ...opts, programIds: [RAY] })).interactionCount).toBe(0);
  });

  it("reads the program of a legacy message's instructions", () => {
    const legacy: TxLike = {
      meta: { err: null },
      transaction: { message: { accountKeys: [key(OTHER), key(RAY)], instructions: [{ programIdIndex: 1 }] } },
    };
    expect([...txCalledPrograms(legacy)]).toEqual([RAY]);
  });

  it("reads the program of a version 1 message's instructions", () => {
    expect([...txCalledPrograms(v1Tx(NOW, [JUP, RAY]))]).toEqual([JUP, RAY]);
  });

  it("scans a wallet whose window mixes version 1, v0 and legacy transactions", async () => {
    const rpc = fakeRpc([
      { sig: "v1-new", tx: v1Tx(NOW - 40 * DAY, [JUP]), version: 1 },
      { sig: "v0", tx: tx(NOW - 45 * DAY, [JUP]) },
      { sig: "v1-other", tx: v1Tx(NOW - 50 * DAY, [OTHER]), version: 1 },
    ]);
    const a = await scanWallet(rpc, wallet, { programIds: [JUP], scanLimit: 10, now: NOW * 1000 });
    expect(a.error).toBeUndefined();
    expect(a.scannedTxs).toBe(3);
    expect(a.interactionCount).toBe(2);
    expect(a.daysSinceLast).toBe(40);
  });

  it("reports an RPC failure as an error, never as inactivity", async () => {
    const rpc: ActivityRpc = {
      async getSignaturesForAddress() {
        throw new Error("429 Too Many Requests");
      },
      async getTransaction() {
        return null;
      },
    };
    const a = await scanWallet(rpc, wallet, { programIds: [JUP], scanLimit: 5 });
    expect(a.error).toMatch(/429/);
    expect(checkEligibility(a, { minInteractions: 1, minInactiveDays: 30 }).eligible).toBe(false);
  });

  const act = (daysSinceLast: number | null, interactionCount: number, error?: string): WalletActivity => ({
    wallet: Keypair.generate().publicKey.toBase58(),
    scannedTxs: 10,
    interactionCount,
    daysSinceLast,
    lastInteractionAt: null,
    oldestScannedAt: null,
    historyComplete: true,
    ...(error ? { error } : {}),
  });

  it("computes deterministic cohort metrics", () => {
    const m = computeCohortMetrics([act(43, 3), act(5, 1), act(90, 2), act(null, 0), act(null, 0, "rpc")], {
      network: "mainnet-beta",
      rpcHost: "rpc.example",
      programIds: [JUP],
      programLabel: "Jupiter",
      inactivityDays: 30,
      scanLimit: 50,
      computedAt: "2026-11-28T00:00:00.000Z",
    });
    expect(m).toMatchObject({
      cohortSize: 5,
      walletsWithActivity: 3,
      inactiveWallets: 2,
      activeWallets: 1,
      medianDaysSinceLast: 43,
      walletsWithErrors: 1,
    });
    expect(m.inactiveRate).toBeCloseTo(2 / 3);
  });

  it("applies eligibility thresholds with readable reasons", () => {
    expect(checkEligibility(act(43, 2), { minInteractions: 1, minInactiveDays: 30 })).toEqual({ eligible: true, reasons: [] });
    const recent = checkEligibility(act(3, 2), { minInteractions: 1, minInactiveDays: 30 });
    expect(recent.eligible).toBe(false);
    expect(recent.reasons[0]).toMatch(/3 day/);
    expect(checkEligibility(act(null, 0), { minInteractions: 1, minInactiveDays: 30 }).eligible).toBe(false);
  });

  it("strips path and query (API keys) from the RPC host", () => {
    expect(rpcHostOf("https://mainnet.helius-rpc.com/?api-key=secret")).toBe("mainnet.helius-rpc.com");
  });
});

describe("reward arithmetic", () => {
  it("grosses up so the participant receives exactly the reward at 2%", () => {
    const reward = 5_000_000n;
    const gross = grossForPayout(reward, 200);
    expect(payoutOf(gross, 200)).toBe(reward);
    expect(payoutOf(gross - 1n, 200)).toBeLessThan(reward);
    expect(gross).toBe(5_102_040n);
  });

  it("is exact for many rewards and fees", () => {
    for (const fee of [0, 1, 200, 250, 999, 5000]) {
      for (const reward of [1n, 7n, 999_999n, 5_000_000n, 50_000_000n]) {
        const gross = grossForPayout(reward, fee);
        expect(payoutOf(gross, fee)).toBe(reward);
      }
    }
  });

  it("derives one reference per (study, wallet)", () => {
    const [s1, s2, w1, w2] = Array.from({ length: 4 }, () => Keypair.generate().publicKey);
    const a = toHex(rewardRef(s1, w1));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(toHex(rewardRef(s1, w1))).toBe(a);
    expect(toHex(rewardRef(s1, w2))).not.toBe(a);
    expect(toHex(rewardRef(s2, w1))).not.toBe(a);
  });
});

describe("elevenlabs webhook", () => {
  const secret = "whsec_test";
  const body = JSON.stringify({ type: "post_call_transcription", event_timestamp: NOW, data: { conversation_id: "conv_1", agent_id: "agent_1" } });
  const sign = (t: number, raw = body) => `t=${t},v0=${createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex")}`;

  it("accepts a valid signature", () => {
    const r = verifyWebhook(body, sign(NOW), secret, NOW);
    expect(r.ok).toBe(true);
  });

  it("rejects a tampered body, a wrong secret, stale and malformed headers", () => {
    expect(verifyWebhook(body.replace("conv_1", "conv_2"), sign(NOW), secret, NOW)).toMatchObject({ ok: false, status: 401 });
    expect(verifyWebhook(body, sign(NOW), "other", NOW)).toMatchObject({ ok: false });
    expect(verifyWebhook(body, sign(NOW - 31 * 60), secret, NOW)).toMatchObject({ ok: false, error: "stale signature" });
    expect(verifyWebhook(body, "v0=abc", secret, NOW)).toMatchObject({ ok: false, error: "malformed signature" });
    expect(verifyWebhook(body, null, secret, NOW)).toMatchObject({ ok: false, error: "missing signature" });
  });

  const conv = (status: string, duration: number, userTurns: string[]) =>
    parseConversation({
      conversation_id: "conv_1",
      agent_id: "agent_1",
      status,
      metadata: { call_duration_secs: duration },
      transcript: [
        { role: "agent", message: "Hi", time_in_call_secs: 0 },
        ...userTurns.map((m, i) => ({ role: "user", message: m, time_in_call_secs: i + 1 })),
      ],
      conversation_initiation_client_data: { dynamic_variables: { session_id: "s1" } },
    })!;

  it("parses the conversation and its dynamic variables", () => {
    const c = conv("done", 95, ["a", "b"]);
    expect(c.dynamicVariables.session_id).toBe("s1");
    expect(c.transcript).toHaveLength(3);
  });

  it("checks completion only on duration, turns and status (never content)", () => {
    const criteria = { minDurationSecs: 60, minUserTurns: 3 };
    expect(checkCompletion(conv("done", 95, ["this product is terrible", "fees", "slippage"]), criteria).passed).toBe(true);
    const short = checkCompletion(conv("done", 30, ["a", "b", "c"]), criteria);
    expect(short.passed).toBe(false);
    expect(short.reasons.join()).toMatch(/30s/);
    expect(checkCompletion(conv("done", 95, ["a", " ", "b"]), criteria).userTurns).toBe(2);
    expect(checkCompletion(conv("failed", 95, ["a", "b", "c"]), criteria).passed).toBe(false);
  });
});

describe("Claude output guards", () => {
  const metrics = { programLabel: "Jupiter", inactivityDays: 30 } as CohortMetrics;

  it("clamps proposal numbers to server limits", () => {
    const p = normalizeProposal(
      { reward_usd: 10_000, max_participants: 5000, min_duration_secs: 1, min_user_turns: 0, questions: ["Q1", 42, ""] },
      metrics,
    );
    expect(p.rewardUsd).toBe(50);
    expect(p.maxParticipants).toBe(50);
    expect(p.completion).toEqual({ minDurationSecs: 30, minUserTurns: 1 });
    expect(p.interviewGuide.questions).toEqual(["Q1"]);
    expect(p.title).toMatch(/Jupiter/);
  });

  it("names the program wherever the model left its placeholder, except the opening question", () => {
    const p = normalizeProposal(
      {
        objective: "Understand what prompts use of {{protocol_name}}.",
        opening_question: "You last used {{protocol_name}} {{days_since_last}} days ago.",
        questions: ["What would make {{protocol_name}} easier?"],
      },
      metrics,
    );
    expect(p.objective).toBe("Understand what prompts use of Jupiter.");
    expect(p.interviewGuide.questions).toEqual(["What would make Jupiter easier?"]);
    expect(p.interviewGuide.openingQuestion).toBe("You last used {{protocol_name}} {{days_since_last}} days ago.");
  });

  it("verifies quotes against the cited participant turns only", () => {
    const transcripts = [
      {
        sessionId: "s1",
        context: {},
        turns: [
          { role: "agent" as const, message: "Why did you stop?", timeInCallSecs: 0 },
          { role: "user" as const, message: "Honestly, the slippage on small swaps was way too high.", timeInCallSecs: 3 },
        ],
      },
    ];
    const out = verifyInsights(
      {
        summary: "s",
        observed_facts: [],
        themes: [
          {
            title: "Slippage",
            description: "d",
            kind: "self_reported",
            evidence: [
              { session_id: "s1", quote: "the slippage on small swaps was way too high" },
              { session_id: "s1", quote: "Why did you stop?" },
              { session_id: "s2", quote: "slippage" },
              { session_id: "s1", quote: "fees were the problem" },
            ],
          },
        ],
        recommendations: [],
        limitations: [],
      },
      transcripts,
    );
    expect(out.themes[0].evidence.map((e) => e.verified)).toEqual([true, false, false, false]);
    expect(out.themes[0].participantCount).toBe(1);
  });
});

describe("participant auth", () => {
  it("binds domain, study, wallet, nonce and expiry into the signed message", () => {
    const m = challengeMessage({ domain: "polliny.xyz", campaignId: "c1", wallet: "W", nonce: "n1", expiresAt: "E" });
    for (const part of ["polliny.xyz", "Study: c1", "Wallet: W", "Nonce: n1", "Expires: E", "no transaction"]) {
      expect(m).toContain(part);
    }
  });

  it("issues random tokens and stores only a hash", () => {
    const a = issueToken();
    const b = issueToken();
    expect(a.secret).not.toBe(b.secret);
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.hash).not.toContain(a.secret);
  });
});
