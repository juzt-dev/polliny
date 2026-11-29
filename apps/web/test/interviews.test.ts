import { Keypair } from "@solana/web3.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkEligibility } from "@/lib/research/analytics";
import { CONSENT_VERSION, type Campaign, type InterviewRecord } from "@/lib/research/contract";
import {
  callLength,
  interviewChecks,
  interviewStatus,
  quoteSpot,
  studyProgress,
  toInterviewRecords,
} from "@/lib/research/interviews";
import type { ParticipantRow, RewardRow, SessionRow } from "@/lib/research/store";
import { SESSION_COOKIE, signSession } from "@/lib/session";

vi.mock("@/lib/research/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/research/store")>()),
  getCampaign: vi.fn(),
  listCampaignSessions: vi.fn(),
  listCampaignParticipants: vi.fn(),
  listRewards: vi.fn(),
  getInsights: vi.fn(),
  getParticipant: vi.fn(),
  getSnapshot: vi.fn(),
}));
vi.mock("@/lib/chain", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chain")>()),
  fetchRewardVault: vi.fn(),
}));

const store = await import("@/lib/research/store");
const chain = await import("@/lib/chain");
const route = await import("@/app/api/research/campaigns/[id]/interviews/route");
const reportRoute = await import("@/app/api/research/campaigns/[id]/report/route");

const NOW = Date.UTC(2026, 10, 28, 12);
const iso = (minutesAgo: number) => new Date(NOW - minutesAgo * 60_000).toISOString();
const ID = "11111111-2222-4333-8444-555555555555";
const SPONSOR = Keypair.generate().publicKey.toBase58();

const campaign = {
  id: ID,
  status: "live",
  sponsorWallet: SPONSOR,
  eligibility: { programIds: [], programLabel: "Jupiter", network: "mainnet-beta", minInteractions: 3, minInactiveDays: 30, scanLimit: 50 },
  completion: { minDurationSecs: 180, minUserTurns: 5 },
} as unknown as Campaign;

function session(id: string, over: Partial<SessionRow>): SessionRow {
  return {
    id,
    campaign_id: ID,
    participant_id: `p-${id}`,
    status: "completed",
    reserved_at: iso(60),
    expires_at: iso(-30),
    conversation_id: `conv-${id}`,
    completion: null,
    transcript: null,
    completed_at: null,
    review: null,
    ...over,
  };
}

function participant(id: string): ParticipantRow {
  return {
    id: `p-${id}`,
    campaign_id: ID,
    wallet: `wallet-${id}`,
    token_hash: "x",
    consent_version: CONSENT_VERSION,
    eligible: true,
    eligibility: {
      activity: { wallet: `wallet-${id}`, daysSinceLast: 41, interactionCount: 12 } as ParticipantRow["eligibility"]["activity"],
      reasons: [],
    },
  };
}

function reward(sessionId: string, status: RewardRow["status"]): RewardRow {
  return {
    id: `r-${sessionId}`,
    campaign_id: ID,
    session_id: sessionId,
    wallet: `wallet-${sessionId}`,
    reward_ref: "0".repeat(64),
    amount_units: 5_000_000,
    gross_units: "5102041",
    status,
    lock_tx: "lock",
    release_tx: status === "paid" ? "release" : null,
    error: status === "failed" ? "blockhash expired" : null,
    created_at: iso(5),
  };
}

describe("toInterviewRecords", () => {
  const sessions = [
    session("old", { reserved_at: iso(300) }),
    session("new", { reserved_at: iso(10), status: "in_progress" }),
    session("lapsed", { status: "expired", conversation_id: null }),
    session("waiting", { status: "reserved", conversation_id: null, expires_at: iso(1) }),
    session("joining", { status: "reserved", conversation_id: null, expires_at: iso(-5), reserved_at: iso(2) }),
  ];

  it("lists interviews newest first and drops reservations that lapsed before a call", () => {
    const rows = toInterviewRecords(sessions, sessions.map((s) => participant(s.id)), [], NOW);
    expect(rows.map((r) => r.id)).toEqual(["joining", "new", "old"]);
    expect(rows[0]).toMatchObject({ callStarted: false, label: "P-5", reward: null });
    expect(rows[1]).toMatchObject({ callStarted: true, activity: { daysSinceLast: 41, interactionCount: 12 } });
  });

  it("joins the reward of each session with amounts as strings", () => {
    const rows = toInterviewRecords([sessions[0]], [participant("old")], [reward("old", "paid")], NOW);
    expect(rows[0].reward).toMatchObject({
      status: "paid",
      amountUnits: "5000000",
      grossUnits: "5102041",
      locked: true,
    });
    // A tx signature leads to the participant's wallet on any explorer, and the reward's exact
    // time sits next to the short wallet on the public ledger.
    expect(rows[0].reward).not.toHaveProperty("lockTx");
    expect(rows[0].reward).not.toHaveProperty("releaseTx");
    expect(rows[0].reward).not.toHaveProperty("createdAt");
    expect(JSON.stringify(rows)).not.toContain(iso(5));
    const unlocked = toInterviewRecords([sessions[0]], [participant("old")], [{ ...reward("old", "failed"), lock_tx: null }], NOW);
    expect(unlocked[0].reward?.locked).toBe(false);
  });

  it("names participants P-1, P-2… by their first reservation and never carries a wallet", () => {
    const rows = toInterviewRecords(
      [
        session("b", { reserved_at: iso(20) }),
        session("a", { reserved_at: iso(90) }),
        // A second interview of participant a keeps a's label.
        session("a2", { reserved_at: iso(5), participant_id: "p-a" }),
        session("c", { reserved_at: iso(40) }),
      ],
      [participant("a"), participant("b"), participant("c")],
      [reward("a", "paid"), reward("b", "allocated")],
      NOW,
    );
    expect(rows.map((r) => [r.id, r.label])).toEqual([
      ["a2", "P-1"],
      ["b", "P-3"],
      ["c", "P-2"],
      ["a", "P-1"],
    ]);
    for (const r of rows) {
      expect(r).not.toHaveProperty("wallet");
      if (r.reward) expect(r.reward).not.toHaveProperty("wallet");
    }
    expect(JSON.stringify(rows)).not.toContain("wallet-");
  });
});

describe("interviewStatus", () => {
  const rec = (over: Partial<InterviewRecord>) => ({ state: "completed", reward: null, ...over }) as InterviewRecord;
  const r = (status: RewardRow["status"]) => ({ status }) as InterviewRecord["reward"];

  it("reads the session first, then the payout", () => {
    expect(interviewStatus(rec({ state: "reserved" }))).toBe("running");
    expect(interviewStatus(rec({ state: "in_progress" }))).toBe("running");
    expect(interviewStatus(rec({ state: "rejected" }))).toBe("not_paid");
    expect(interviewStatus(rec({ state: "expired" }))).toBe("ended");
    expect(interviewStatus(rec({}))).toBe("unclaimed");
    expect(interviewStatus(rec({ reward: r("allocating") }))).toBe("sending");
    expect(interviewStatus(rec({ reward: r("allocated") }))).toBe("sending");
    expect(interviewStatus(rec({ reward: r("paid") }))).toBe("paid");
    expect(interviewStatus(rec({ reward: r("failed") }))).toBe("payout_failed");
  });
});

describe("interviewChecks", () => {
  it("checks the published rules and waits for the call to end", () => {
    const base = { activity: { daysSinceLast: 41, interactionCount: 2 }, completion: null } as InterviewRecord;
    expect(interviewChecks(base, campaign).map((c) => c.result)).toEqual(["pass", "fail", "pending", "pending"]);
    const done = { ...base, completion: { passed: false, durationSecs: 150, userTurns: 7, reasons: [] } };
    const checks = interviewChecks(done, campaign);
    expect(checks[2]).toEqual({ rule: "Interview at least 3 min", value: "2 min 30 s", result: "fail" });
    expect(checks[3]).toEqual({ rule: "At least 5 answers", value: "7 answers", result: "pass" });
  });

  it("counts a wallet with no use found as inactive, as eligibility does", () => {
    const open = { ...campaign, eligibility: { ...campaign.eligibility, minInteractions: 0 } } as Campaign;
    const none = { activity: { daysSinceLast: null, interactionCount: 0 }, completion: null } as InterviewRecord;
    const activity = { wallet: "w", scannedTxs: 0, interactionCount: 0, lastInteractionAt: null, daysSinceLast: null, oldestScannedAt: null, historyComplete: true };
    expect(checkEligibility(activity, open.eligibility).eligible).toBe(true);
    expect(interviewChecks(none, open).slice(0, 2)).toEqual([
      { rule: "Inactive on Jupiter 30+ days", value: "No use found", result: "pass" },
      { rule: "At least 0 past transactions", value: "0 transactions", result: "pass" },
    ]);
    const unread = { activity: null, completion: null } as InterviewRecord;
    expect(interviewChecks(unread, open)[0]).toMatchObject({ value: "Not read", result: "fail" });
  });

  it("formats call lengths", () => {
    expect(callLength(42)).toBe("42 s");
    expect(callLength(374)).toBe("6 min 14 s");
    expect(callLength(180)).toBe("3 min");
  });
});

describe("studyProgress", () => {
  const live = { ...campaign, maxParticipants: 6, grossUnitsPerReward: "5102041", grossBudgetUnits: "30612246" } as Campaign;
  const rec = (state: InterviewRecord["state"], reward: RewardRow["status"] | null) =>
    ({
      state,
      reward: reward ? { status: reward, amountUnits: "5000000", grossUnits: "5102041" } : null,
    }) as InterviewRecord;

  it("splits the reserved budget into paid, sending, fee, held and left", () => {
    const p = studyProgress(live, [
      rec("completed", "paid"),
      rec("completed", "paid"),
      rec("completed", "allocated"),
      rec("completed", null),
      rec("in_progress", null),
      rec("rejected", null),
    ]);
    expect(p).toMatchObject({ completed: 4, running: 1, open: 1, paidCount: 2 });
    expect(p.paid).toBe(10_000_000n);
    expect(p.sending).toBe(5_000_000n);
    expect(p.fee).toBe(306_123n);
    expect(p.held).toBe(2n * 5_102_041n);
    expect(p.left).toBe(5_102_041n);
    expect(p.paid + p.sending + p.fee + p.held + p.left).toBe(p.budget);
  });

  it("never opens more places than the study has", () => {
    const full = Array.from({ length: 7 }, () => rec("completed", "paid"));
    expect(studyProgress(live, full).open).toBe(0);
  });
});

describe("quoteSpot", () => {
  const transcript = [
    { role: "agent" as const, message: "Did a swap fail for you?", timeInCallSecs: 0 },
    { role: "user" as const, message: "A swap failed twice in a row during a launch.", timeInCallSecs: 52 },
  ];

  it("finds the participant's line, ignoring case and outer quotes", () => {
    expect(quoteSpot(transcript, "“a swap failed twice”")).toEqual({ line: 1, start: 0, end: 19 });
    expect(quoteSpot(transcript, "not said")).toBeNull();
    expect(quoteSpot(null, "a swap")).toBeNull();
  });
});

describe("GET /api/research/campaigns/:id/interviews", () => {
  function get(sponsor: string | null) {
    const headers: Record<string, string> = {};
    if (sponsor) headers.cookie = `${SESSION_COOKIE}=${signSession(sponsor, Math.floor(Date.now() / 1000) + 600)}`;
    return route.GET(new Request(`http://test/api/research/campaigns/${ID}/interviews`, { headers }), {
      params: Promise.resolve({ id: ID }),
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SESSION_SECRET = "x".repeat(32);
    vi.mocked(store.getCampaign).mockResolvedValue(campaign);
    vi.mocked(store.listCampaignSessions).mockResolvedValue([session("a", {})]);
    vi.mocked(store.listCampaignParticipants).mockResolvedValue([participant("a")]);
    vi.mocked(store.listRewards).mockResolvedValue([reward("a", "paid")]);
  });

  it("needs the owner's session", async () => {
    expect((await get(null)).status).toBe(401);
    expect((await get(Keypair.generate().publicKey.toBase58())).status).toBe(404);
    expect(store.listCampaignSessions).not.toHaveBeenCalled();
  });

  it("returns the study's interviews to its sponsor", async () => {
    const res = await get(SPONSOR);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.interviews).toHaveLength(1);
    expect(body.interviews[0]).toMatchObject({ id: "a", label: "P-1", reward: { status: "paid" } });
    expect(JSON.stringify(body.interviews)).not.toContain("wallet-a");
    // Lock and release signatures lead to the wallet on an explorer.
    expect(JSON.stringify(body.interviews)).not.toContain('"lock"');
    expect(JSON.stringify(body.interviews)).not.toContain('"release"');
    expect(body.people).toEqual({ signedIn: 1, qualified: 1 });
  });

  it("shares transcripts only while a participant who consented is awaiting sponsor review", async () => {
    const transcript = [{ role: "user" as const, message: "A private response.", timeInCallSecs: 10 }];
    const flagged = { status: "flagged", reason: "Topic mismatch", model: "test", checkedAt: iso(1), reviewedAt: null } as const;
    vi.mocked(store.listCampaignParticipants).mockResolvedValue([
      participant("pending"),
      { ...participant("legacy"), consent_version: "2026-11-28.1" },
      participant("clear"),
    ]);
    vi.mocked(store.listCampaignSessions).mockResolvedValue([
      session("pending", { transcript, review: flagged }),
      session("legacy", { transcript, review: flagged }),
      session("clear", { transcript }),
    ]);
    const res = await get(SPONSOR);
    expect(res.status).toBe(200);
    const { interviews } = await res.json();
    expect(interviews).toEqual([
      expect.objectContaining({ id: "pending", transcript }),
      expect.objectContaining({ id: "legacy", transcript: null }),
      expect.objectContaining({ id: "clear", transcript: null }),
    ]);
  });
});

describe("GET /api/research/campaigns/:id/report", () => {
  const getReport = () =>
    reportRoute.GET(
      new Request(`http://test/api/research/campaigns/${ID}/report`, {
        headers: { cookie: `${SESSION_COOKIE}=${signSession(SPONSOR, Math.floor(Date.now() / 1000) + 600)}` },
      }),
      { params: Promise.resolve({ id: ID }) },
    );

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SESSION_SECRET = "x".repeat(32);
    vi.mocked(store.getCampaign).mockResolvedValue({ ...campaign, snapshotId: null } as Campaign);
    vi.mocked(store.listCampaignSessions).mockResolvedValue([session("a", {})]);
    vi.mocked(store.listRewards).mockResolvedValue([reward("a", "paid")]);
    vi.mocked(store.getInsights).mockResolvedValue({
      summary: "s",
      observedFacts: [],
      themes: [
        {
          title: "Fees",
          description: "d",
          kind: "self_reported",
          participantCount: 1,
          evidence: [{ sessionId: "a", quote: "Fees got high.", verified: true }],
        },
      ],
      recommendations: [],
      limitations: [],
      generatedAt: iso(1),
      model: "m",
      transcriptCount: 1,
    } as never);
    vi.mocked(chain.fetchRewardVault).mockResolvedValue({ freeUnits: "1", lockedUnits: "2" });
  });

  it("never pairs a quote's session with the participant's wallet or payout txs", async () => {
    const res = await getReport();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.insights.themes[0].evidence[0].sessionId).toBe("a");
    expect(body.ledger).toMatchObject({ paidCount: 1, paidUnits: "5000000", feeUnits: "102041" });
    expect(body.ledger).not.toHaveProperty("rows");
    const text = JSON.stringify(body);
    expect(text).not.toContain("wallet-a");
    expect(text).not.toContain('"release"');
  });

  it("returns answers only for pending reviews with consent", async () => {
    const reviewSession = (id: string, status: "flagged" | "approved" | "rejected") =>
      session(id, {
        transcript: [{ role: "user", message: `Private answer from ${id}`, timeInCallSecs: 5 }],
        review: { status, reason: `Review reason for ${id}`, model: "test", checkedAt: iso(1), reviewedAt: null },
      });
    vi.mocked(store.listCampaignSessions).mockResolvedValue([
      reviewSession("pending", "flagged"),
      reviewSession("approved", "approved"),
      reviewSession("rejected", "rejected"),
      reviewSession("legacy", "flagged"),
      reviewSession("missing", "flagged"),
    ]);
    vi.mocked(store.getParticipant).mockImplementation(async (id) => {
      if (id === "p-pending") return participant("pending");
      if (id === "p-legacy") return { ...participant("legacy"), consent_version: "2026-11-28" };
      return null;
    });

    const res = await getReport();
    expect(res.status).toBe(200);
    const { reviews } = await res.json();
    expect(reviews).toHaveLength(5);
    expect(reviews).toEqual(expect.arrayContaining([
      expect.objectContaining({
        sessionId: "pending",
        answers: ["Private answer from pending"],
        review: expect.objectContaining({ status: "flagged", reason: "Review reason for pending" }),
      }),
      ...([["approved", "approved"], ["rejected", "rejected"], ["legacy", "flagged"], ["missing", "flagged"]].map(
        ([sessionId, status]) => expect.objectContaining({
          sessionId,
          answers: [],
          review: expect.objectContaining({ status, reason: "" }),
        }),
      )),
    ]));
  });

  it("returns the signal's numbers without the per-wallet list", async () => {
    vi.mocked(store.getCampaign).mockResolvedValue({ ...campaign, snapshotId: "snap" } as Campaign);
    vi.mocked(store.getSnapshot).mockResolvedValue({
      id: "snap",
      metrics: { inactiveWallets: 1 },
      wallets: [{ wallet: "wallet-a", daysSinceLast: 41, interactionCount: 12 }],
    } as never);
    const res = await getReport();
    const body = await res.json();
    expect(body.snapshot).toEqual({ id: "snap", metrics: { inactiveWallets: 1 } });
    expect(JSON.stringify(body)).not.toContain("wallet-a");
  });
});
