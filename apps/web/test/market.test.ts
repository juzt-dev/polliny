import { Keypair } from "@solana/web3.js";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type ActivityRpc,
  type ProgramScan,
  type TxLike,
  activityFor,
  scanWallet,
  scanWalletPrograms,
} from "@/lib/research/analytics";
import type { Campaign, EligibilityRules, MarketMatch, MarketStudy } from "@/lib/research/contract";
import { ruleText, scanPlan, scoreMarket, toMarketStudy, withProgramName } from "@/lib/research/market";
import type { SessionRow } from "@/lib/research/store";

// The scan calls through to the real code unless a test swaps it, so the pure tests above keep running it.
vi.mock("@/lib/research/analytics", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/research/analytics")>();
  return { ...actual, scanWalletPrograms: vi.fn(actual.scanWalletPrograms) };
});

vi.mock("@/lib/research/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/research/store")>()),
  listMarketCampaigns: vi.fn(),
  getCampaign: vi.fn(),
  listCampaignSessions: vi.fn(),
}));

const store = await import("@/lib/research/store");
const { allow, resetRateLimits } = await import("@/lib/research/rateLimit");
const marketRoute = await import("@/app/api/research/market/route");
const matchRoute = await import("@/app/api/research/market/match/route");
const realScan = (await vi.importActual<typeof import("@/lib/research/analytics")>("@/lib/research/analytics"))
  .scanWalletPrograms;

const DAY = 86_400;
const NOW_S = Date.UTC(2026, 10, 28) / 1000;
const now = NOW_S * 1000;

const key = (s: string) => ({ toBase58: () => s });

/** A transaction calling each of `programs` in a top-level instruction. */
function tx(blockTime: number, programs: string[], err: unknown = null): TxLike {
  const message = { staticAccountKeys: programs.map(key), compiledInstructions: programs.map((_, i) => ({ programIdIndex: i })) };
  return { blockTime, meta: { err }, transaction: { message } };
}

function fakeRpc(entries: { sig: string; tx: TxLike | null; err?: unknown }[]): ActivityRpc {
  return {
    async getSignaturesForAddress(_a, opts) {
      return entries
        .slice(0, opts?.limit ?? 1000)
        .map((e) => ({ signature: e.sig, blockTime: e.tx?.blockTime ?? null, err: e.err ?? null }));
    },
    async getTransaction(sig) {
      return entries.find((e) => e.sig === sig)?.tx ?? null;
    },
  };
}

function study(id: string, rules: Partial<EligibilityRules> = {}, over: Partial<Campaign> = {}): Campaign {
  return {
    id,
    status: "live",
    visibility: "public",
    title: `Study ${id}`,
    objective: "Why people stop swapping",
    rationale: "",
    sponsorWallet: "Sponsor",
    snapshotId: null,
    eligibility: {
      programIds: ["P1"],
      programLabel: "Jupiter",
      network: "mainnet-beta",
      minInteractions: 1,
      minInactiveDays: 0,
      scanLimit: 40,
      ...rules,
    },
    interviewGuide: { openingQuestion: "", questions: [], followUpRules: [], avoid: [] },
    completion: { minDurationSecs: 300, minUserTurns: 3 },
    rewardUnits: "5000000",
    maxParticipants: 10,
    feeBps: 0,
    grossUnitsPerReward: "5000000",
    budgetUnits: "50000000",
    grossBudgetUnits: "50000000",
    createdAt: "2026-11-01T00:00:00.000Z",
    publishedAt: "2026-11-02T00:00:00.000Z",
    ...over,
  };
}

const rules = (minInteractions: number, minInactiveDays: number) =>
  study("rules", { minInteractions, minInactiveDays }).eligibility;
const withDuration = (minDurationSecs: number) => study("duration", {}, { completion: { minDurationSecs, minUserTurns: 3 } });

// tx A touches P1 and P2 two days ago; tx B touches P1 only, 45 days ago.
const wallet = Keypair.generate().publicKey;
const rpc = fakeRpc([
  { sig: "A", tx: tx(NOW_S - 2 * DAY, ["Other", "P1", "P2"]) },
  { sig: "B", tx: tx(NOW_S - 45 * DAY, ["P1"]) },
]);
const scan = await scanWalletPrograms(rpc, wallet, { programIds: ["P1", "P2"], scanLimit: 10, now });

const studyA = study("a", { programIds: ["P1"], minInteractions: 1, minInactiveDays: 0, scanLimit: 40 });
const studyB = study("b", { programIds: ["P2"], minInteractions: 1, minInactiveDays: 30, scanLimit: 500 });
const openStudy = study("open", { programIds: ["P3"], minInteractions: 0, minInactiveDays: 0, scanLimit: 100 });

describe("scanWalletPrograms", () => {
  it("lists, per target program, each transaction that touches it", async () => {
    const scan = await scanWalletPrograms(rpc, wallet, { programIds: ["P1", "P2"], scanLimit: 10, now });
    expect(scan.perProgram.P1).toEqual([
      { idx: 0, ts: NOW_S - 2 * DAY },
      { idx: 1, ts: NOW_S - 45 * DAY },
    ]);
    expect(scan.perProgram.P2).toEqual([{ idx: 0, ts: NOW_S - 2 * DAY }]);
  });

  it("keeps the window facts and every signature", () => {
    expect(scan.wallet).toBe(wallet.toBase58());
    expect(scan.scannedTxs).toBe(2);
    expect(scan.historyComplete).toBe(true);
    expect(scan.oldestScannedAt).toBe(new Date((NOW_S - 45 * DAY) * 1000).toISOString());
    expect(scan.sigs).toEqual([
      { ts: NOW_S - 2 * DAY, failed: false },
      { ts: NOW_S - 45 * DAY, failed: false },
    ]);
    expect(scan.error).toBeUndefined();
  });

  it("catches an RPC failure into error", async () => {
    const down: ActivityRpc = {
      async getSignaturesForAddress() {
        throw new Error("429 Too Many Requests");
      },
      async getTransaction() {
        return null;
      },
    };
    const failed = await scanWalletPrograms(down, wallet, { programIds: ["P1"], scanLimit: 10, now });
    expect(failed.error).toMatch(/429/);
    expect(failed.scannedTxs).toBe(0);
    expect(failed.sigs).toEqual([]);
    expect(activityFor(failed, ["P1"], now, 10).error).toMatch(/429/);
  });
});

describe("activityFor", () => {
  it("activityFor folds only the study's programs", () => {
    expect(activityFor(scan, ["P2"], now, 10).interactionCount).toBe(1);
  });

  it("counts a transaction once and takes the newest interaction", () => {
    const a = activityFor(scan, ["P1", "P2"], now, 10);
    expect(a.interactionCount).toBe(2); // tx A touches both programs
    expect(a.daysSinceLast).toBe(2);
    expect(a.lastInteractionAt).toBe(new Date((NOW_S - 2 * DAY) * 1000).toISOString());
    expect(a.scannedTxs).toBe(2);
  });

  it("reports no interaction for a program the scan never saw", () => {
    const a = activityFor(scan, ["P9"], now, 10);
    expect(a.interactionCount).toBe(0);
    expect(a.daysSinceLast).toBeNull();
  });

  // 60 signatures, newest first: index 2 failed, index 50 is the only P1 interaction.
  const long = fakeRpc(
    Array.from({ length: 60 }, (_, i) => ({
      sig: `L${i}`,
      tx: tx(NOW_S - (i + 1) * DAY, i === 50 ? ["P1"] : ["Other"], i === 2 ? { failed: true } : null),
      err: i === 2 ? { failed: true } : null,
    })),
  );

  it("matches scanWallet run with the study's own limit", async () => {
    const wide = await scanWalletPrograms(long, wallet, { programIds: ["P1"], scanLimit: 100, now });
    for (const limit of [5, 50, 51, 60, 100]) {
      const own = await scanWallet(long, wallet, { programIds: ["P1"], scanLimit: limit, now });
      expect(activityFor(wide, ["P1"], now, limit)).toEqual(own);
    }
  });
});

describe("scoreMarket", () => {
  it("scores each study from one scan", () => {
    const m = scoreMarket(scan, [studyA, studyB, openStudy], now);
    expect(m.scannedTxs).toBe(2);
    expect(m.results.a).toEqual({ eligible: true, reasons: [] });
    expect(m.results.b.eligible).toBe(false);
    expect(m.results.b.reasons).toHaveLength(1);
    expect(m.results.open).toEqual({ eligible: true, reasons: [] });
    expect(m.error).toBeUndefined();
  });

  it("scan error marks every study not eligible", () => {
    const m = scoreMarket({ ...scan, error: "rpc down" }, [studyA, studyB], now);
    expect(Object.values(m.results).every((r) => !r.eligible)).toBe(true);
    expect(m.error).toBe("rpc down");
  });

  it("open-to-any-wallet studies qualify without a scan", () => {
    expect(scoreMarket(null, [openStudy], now).results[openStudy.id].eligible).toBe(true);
    expect(scoreMarket(null, [openStudy], now).scannedTxs).toBe(0);
  });

  it("scores each study over its own scan limit", async () => {
    // The only P1 interaction sits at signature index 50 of 51.
    const deep = fakeRpc(
      Array.from({ length: 51 }, (_, i) => ({ sig: `D${i}`, tx: tx(NOW_S - (i + 1) * DAY, i === 50 ? ["P1"] : ["Other"]) })),
    );
    const narrow = study("narrow", { programIds: ["P1"], minInteractions: 1, minInactiveDays: 0, scanLimit: 5 });
    const broad = study("broad", { programIds: ["P1"], minInteractions: 1, minInactiveDays: 0, scanLimit: 100 });
    const plan = { programIds: ["P1"], scanLimit: 100 };
    expect(scanPlan([narrow, broad])).toEqual(plan);
    const one = await scanWalletPrograms(deep, wallet, { ...plan, now });
    const m = scoreMarket(one, [narrow, broad], now);
    expect(m.results.narrow.eligible).toBe(false);
    expect(m.results.narrow.reasons).toEqual([
      "This study needs at least 1 past interaction(s) with the target protocol; " +
        "we found 0 in the 5 most recent transactions of this wallet.",
    ]);
    expect(m.results.broad).toEqual({ eligible: true, reasons: [] });
    expect(m.scannedTxs).toBe(51);
  });
});

describe("scanPlan", () => {
  it("scanPlan unions programs and caps the limit", () => {
    expect(scanPlan([studyA, studyB])).toEqual({ programIds: ["P1", "P2"], scanLimit: 100 }); // limits 40 and 500
  });

  it("skips open studies and lists each program once", () => {
    const again = study("c", { programIds: ["P2", "P1"], scanLimit: 20 });
    expect(scanPlan([openStudy, studyA, again])).toEqual({ programIds: ["P1", "P2"], scanLimit: 40 });
  });

  it("is null when no study needs a scan", () => {
    expect(scanPlan([openStudy])).toBeNull();
    expect(scanPlan([])).toBeNull();
  });
});

describe("market cards", () => {
  it("ruleText", () => {
    expect(ruleText(rules(3, 30))).toBe("Used Jupiter at least 3 times, not in the last 30 days");
    expect(ruleText(rules(1, 0))).toBe("Used Jupiter at least 1 time");
    expect(ruleText(rules(0, 14))).toBe("Has not used Jupiter in the last 14 days");
    expect(ruleText(rules(0, 0))).toBe("Open to any wallet");
    expect(ruleText(rules(0, 1))).toBe("Has not used Jupiter in the last 1 day");
    expect(ruleText(rules(2, 1))).toBe("Used Jupiter at least 2 times, not in the last 1 day");
  });

  it("toMarketStudy rounds the call up to whole minutes", () => {
    expect(toMarketStudy(withDuration(90), 4).minutes).toBe(2);
    expect(toMarketStudy(withDuration(0), 4).minutes).toBe(1);
  });

  it("toMarketStudy shapes the card", () => {
    expect(toMarketStudy(studyB, 7)).toEqual({
      id: "b",
      title: "Study b",
      programLabel: "Jupiter",
      rewardUnits: "5000000",
      minutes: 5,
      rule: "Used Jupiter at least 1 time, not in the last 30 days",
      anyWallet: false,
      slotsLeft: 7,
      maxParticipants: 10,
    });
    expect(toMarketStudy(openStudy, 0).anyWallet).toBe(true);
  });

  it("names the program where an older draft left its placeholder", () => {
    expect(withProgramName("Why {{protocol_name}} users stop", "Jupiter")).toBe("Why Jupiter users stop");
    expect(toMarketStudy({ ...studyB, title: "Using {{protocol_name}}" }, 1).title).toBe("Using Jupiter");
  });
});

describe("rate limit", () => {
  beforeEach(() => resetRateLimits());

  it("allows max calls per window, then frees them as the window slides", () => {
    const opts = { max: 2, windowMs: 1000 };
    expect(allow("k", 0, opts)).toBe(true);
    expect(allow("k", 500, opts)).toBe(true);
    expect(allow("k", 900, opts)).toBe(false);
    expect(allow("other", 900, opts)).toBe(true);
    expect(allow("k", 1000, opts)).toBe(true); // the call at 0 has left the window
    expect(allow("k", 1100, opts)).toBe(false);
  });

  it("defaults to 5 calls per 10 minutes", () => {
    for (let i = 0; i < 5; i++) expect(allow("d", i)).toBe(true);
    expect(allow("d", 599_999)).toBe(false);
    expect(allow("d", 600_000)).toBe(true);
  });
});

describe("market routes", () => {
  const TOO_MANY = "Too many checks. Try again in a few minutes.";
  const fakeScan = (wallet: string): ProgramScan => ({
    wallet,
    scannedTxs: 3,
    oldestScannedAt: null,
    historyComplete: true,
    sigs: [
      { ts: NOW_S - 2 * DAY, failed: false },
      { ts: NOW_S - 30 * DAY, failed: false },
      { ts: NOW_S - 60 * DAY, failed: false },
    ],
    perProgram: {
      P1: [
        { idx: 0, ts: NOW_S - 2 * DAY },
        { idx: 1, ts: NOW_S - 30 * DAY },
      ],
      P2: [{ idx: 2, ts: NOW_S - 60 * DAY }],
    },
  });

  const completed = (campaignId: string, n: number): SessionRow[] =>
    Array.from({ length: n }, (_, i) => ({
      id: `s${i}`,
      campaign_id: campaignId,
      participant_id: `p${i}`,
      status: "completed",
      reserved_at: "2026-11-01T00:00:00.000Z",
      expires_at: "2026-11-01T01:00:00.000Z",
      conversation_id: null,
      completion: null,
      transcript: null,
      completed_at: "2026-11-01T00:30:00.000Z",
      review: null,
    }));

  /** Mimics the store: live, public studies only. */
  function market(pool: Campaign[]) {
    vi.mocked(store.listMarketCampaigns).mockImplementation(async () =>
      pool.filter((c) => c.status === "live" && c.visibility === "public"),
    );
  }

  function byId(pool: Campaign[]) {
    vi.mocked(store.getCampaign).mockImplementation(async (id) => pool.find((c) => c.id === id) ?? null);
  }

  async function getMarket(): Promise<{ res: Response; studies: MarketStudy[] }> {
    const res = await marketRoute.GET();
    expect(res.status).toBe(200);
    return { res, studies: ((await res.json()) as { studies: MarketStudy[] }).studies };
  }

  function check(walletAddr: string, ip = "203.0.113.7"): Promise<Response> {
    return matchRoute.POST(
      new Request("http://localhost/api/research/market/match", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": `${ip}, 10.0.0.1` },
        body: JSON.stringify({ wallet: walletAddr }),
      }),
    );
  }

  const addr = () => Keypair.generate().publicKey.toBase58();

  beforeEach(() => {
    resetRateLimits();
    vi.clearAllMocks();
    delete process.env.DEMO_STUDY_ID;
    vi.mocked(scanWalletPrograms).mockImplementation(async (_rpc, w) => fakeScan(w.toBase58()));
    vi.mocked(store.listCampaignSessions).mockResolvedValue([]);
    vi.mocked(store.getCampaign).mockResolvedValue(null);
    market([openStudy]);
  });

  afterAll(() => {
    vi.mocked(scanWalletPrograms).mockImplementation(realScan);
  });

  it("lists only public live studies with places left", async () => {
    const full = study("full", {}, { maxParticipants: 2 });
    market([studyA, full, study("closed", {}, { status: "closed" })]);
    vi.mocked(store.listCampaignSessions).mockImplementation(async (id) => (id === "full" ? completed("full", 2) : []));
    const { res, studies } = await getMarket();
    expect(res.headers.get("cache-control")).toBe("public, max-age=30, s-maxage=30");
    expect(studies).toEqual([toMarketStudy(studyA, 10)]);
  });

  it("never returns invite-only studies", async () => {
    const invite = study("invite", {}, { visibility: "invite" });
    market([invite, studyA]);
    byId([invite, studyA]);
    const { studies } = await getMarket();
    expect(studies.map((s) => s.id)).toEqual(["a"]);
    const res = await check(addr());
    expect(Object.keys(((await res.json()) as MarketMatch).results)).toEqual(["a"]);
  });

  it("match scores market studies and the demo study", async () => {
    const demo = study("demo", { programIds: ["P2"], minInteractions: 1, minInactiveDays: 30, scanLimit: 60 }, { visibility: "invite" });
    market([studyA, openStudy]);
    byId([demo]);
    process.env.DEMO_STUDY_ID = " demo ";
    const wallet = addr();
    const res = await check(wallet);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as MarketMatch;
    expect(body.scannedTxs).toBe(3);
    expect(body.results).toEqual({
      a: { eligible: true, reasons: [] },
      open: { eligible: true, reasons: [] },
      demo: { eligible: true, reasons: [] },
    });
    expect(scanWalletPrograms).toHaveBeenCalledTimes(1);
    const [, scannedWallet, opts] = vi.mocked(scanWalletPrograms).mock.calls[0];
    expect(scannedWallet.toBase58()).toBe(wallet);
    expect(opts).toMatchObject({ programIds: ["P1", "P2"], scanLimit: 60 });
  });

  it("scores the demo study once when it is also in the market", async () => {
    market([studyA]);
    byId([studyA]);
    process.env.DEMO_STUDY_ID = "a";
    const body = (await (await check(addr())).json()) as MarketMatch;
    expect(Object.keys(body.results)).toEqual(["a"]);
  });

  it("leaves out a demo study that is closed or full", async () => {
    const closedDemo = study("demo", {}, { status: "closed" });
    const fullDemo = study("demo2", {}, { maxParticipants: 1 });
    vi.mocked(store.listCampaignSessions).mockImplementation(async (id) => (id === "demo2" ? completed("demo2", 1) : []));
    byId([closedDemo, fullDemo]);
    process.env.DEMO_STUDY_ID = "demo";
    expect(Object.keys(((await (await check(addr())).json()) as MarketMatch).results)).toEqual(["open"]);
    process.env.DEMO_STUDY_ID = "demo2";
    expect(Object.keys(((await (await check(addr())).json()) as MarketMatch).results)).toEqual(["open"]);
  });

  it("match skips studies that left the market", async () => {
    market([studyA]);
    const { studies } = await getMarket();
    expect(studies.map((s) => s.id)).toEqual(["a"]);
    market([]);
    const body = (await (await check(addr())).json()) as MarketMatch;
    expect(body.results).toEqual({});
    expect(scanWalletPrograms).not.toHaveBeenCalled();
  });

  it("skips the scan when every study is open to any wallet", async () => {
    const body = (await (await check(addr())).json()) as MarketMatch;
    expect(body).toEqual({ results: { open: { eligible: true, reasons: [] } }, scannedTxs: 0 });
    expect(scanWalletPrograms).not.toHaveBeenCalled();
  });

  it("rejects an invalid wallet without spending a check", async () => {
    for (const bad of ["not-a-wallet", "", 42]) {
      const res = await matchRoute.POST(
        new Request("http://localhost/api/research/market/match", {
          method: "POST",
          headers: { "x-forwarded-for": "198.51.100.1" },
          body: JSON.stringify({ wallet: bad }),
        }),
      );
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid wallet" });
    }
    const wallet = addr();
    for (let i = 0; i < 5; i++) expect((await check(wallet, "198.51.100.1")).status).toBe(200);
    expect(store.listMarketCampaigns).toHaveBeenCalledTimes(5);
  });

  it("limits checks per IP", async () => {
    for (let i = 0; i < 5; i++) expect((await check(addr(), "192.0.2.1")).status).toBe(200);
    const res = await check(addr(), "192.0.2.1");
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: TOO_MANY });
    expect((await check(addr(), "192.0.2.2")).status).toBe(200);
  });

  it("does not let another requester spend a wallet owner's allowance", async () => {
    const wallet = addr();
    for (let i = 0; i < 5; i++) expect((await check(wallet, `192.0.2.${10 + i}`)).status).toBe(200);
    for (let i = 0; i < 5; i++) expect((await check(wallet, "192.0.2.99")).status).toBe(200);
    expect((await check(wallet, "192.0.2.99")).status).toBe(429);
  });

  it("answers 500 without details when the store fails", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(store.listMarketCampaigns).mockRejectedValue(new Error("db down"));
    expect((await marketRoute.GET()).status).toBe(500);
    const res = await check(addr());
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "internal error" });
    quiet.mockRestore();
  });
});
