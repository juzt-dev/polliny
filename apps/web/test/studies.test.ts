import { Keypair } from "@solana/web3.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Campaign, StudyStats } from "@/lib/research/contract";
import { ago, usdc2 } from "@/lib/format";
import { budgetLeft, summarizeStudies, type RewardActivity, type SessionActivity } from "@/lib/research/studies";
import { SESSION_COOKIE, signSession } from "@/lib/session";

vi.mock("@/lib/chain", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chain")>()),
  fetchRewardVault: vi.fn(),
  fetchStudy: vi.fn(),
}));
vi.mock("@/lib/research/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/research/store")>()),
  listCampaigns: vi.fn(),
  listStudyActivity: vi.fn(),
}));

const chain = await import("@/lib/chain");
const store = await import("@/lib/research/store");
const route = await import("@/app/api/research/campaigns/route");

describe("usdc2", () => {
  it("rounds to cents in the requested direction", () => {
    expect(usdc2("89540820", "up")).toBe("89.55");
    expect(usdc2("71428574", "down")).toBe("71.42");
    expect(usdc2("102040820")).toBe("102.04");
    expect(usdc2("102045000")).toBe("102.05");
    expect(usdc2("5000000", "up")).toBe("5.00");
  });

  it("never shows an amount under half a cent as nothing", () => {
    expect(usdc2("2040")).toBe("0.00204"); // the 2% fee on a 0.10 reward
    expect(usdc2("-2040")).toBe("-0.00204");
    expect(usdc2("0")).toBe("0.00");
    expect(usdc2("2040", "down")).toBe("0.00"); // what is left: never more than there is
    expect(usdc2("2040", "up")).toBe("0.01");
  });
});

describe("ago", () => {
  const now = Date.UTC(2026, 10, 28, 12);
  it("reads like a person would say it", () => {
    expect(ago(new Date(now - 20_000).toISOString(), now)).toBe("just now");
    expect(ago(new Date(now - 4 * 60_000).toISOString(), now)).toBe("4 min ago");
    expect(ago(new Date(now - 3 * 3_600_000).toISOString(), now)).toBe("3 h ago");
    expect(ago(new Date(now - 26 * 3_600_000).toISOString(), now)).toBe("yesterday");
    expect(ago(new Date(now - 4 * 86_400_000).toISOString(), now)).toBe("4 days ago");
    expect(ago("2026-11-21T09:00:00Z", now)).toBe("Nov 21");
  });
});

describe("budgetLeft", () => {
  const campaign = (status: Campaign["status"]) => ({ status, grossBudgetUnits: "102040820" }) as Campaign;
  const stats = (spent: string) => ({ spentGrossUnits: spent }) as StudyStats;

  it("a draft needs what the vault lacks, or nothing", () => {
    expect(budgetLeft(campaign("draft"), stats("0"), "12500000")).toEqual({ kind: "draft", needUnits: 89540820n });
    expect(budgetLeft(campaign("draft"), stats("0"), "200000000")).toEqual({ kind: "draft", needUnits: 0n });
    expect(budgetLeft(campaign("draft"), stats("0"), null)).toEqual({ kind: "draft", needUnits: null });
  });

  it("a draft already reserved on chain needs only what its study account and the vault do not cover", () => {
    expect(budgetLeft(campaign("draft"), stats("0"), "0", "102040820")).toEqual({ kind: "draft", needUnits: 0n });
    expect(budgetLeft(campaign("draft"), stats("0"), "1000000", "100000000")).toEqual({ kind: "draft", needUnits: 1040820n });
    expect(budgetLeft(campaign("draft"), stats("0"), null, "102040820")).toEqual({ kind: "draft", needUnits: null });
  });

  it("a live or closed study has its budget minus what rewards took, never below zero", () => {
    expect(budgetLeft(campaign("live"), stats("30612246"), null)).toEqual({
      kind: "live",
      leftUnits: 71428574n,
      grossUnits: 102040820n,
    });
    expect(budgetLeft(campaign("closed"), stats("200000000"), null)).toEqual({ kind: "closed", leftUnits: 0n });
  });
});

const NOW = Date.UTC(2026, 10, 28, 12);
const iso = (minutesAgo: number) => new Date(NOW - minutesAgo * 60_000).toISOString();

const session = (campaign_id: string, status: SessionActivity["status"], o: Partial<SessionActivity> = {}): SessionActivity => ({
  campaign_id,
  status,
  reserved_at: iso(60),
  expires_at: iso(-30),
  completed_at: null,
  ...o,
});

const reward = (campaign_id: string, status: RewardActivity["status"], o: Partial<RewardActivity> = {}): RewardActivity => ({
  campaign_id,
  status,
  amount_units: "5000000",
  gross_units: "5102041",
  created_at: iso(10),
  ...o,
});

describe("summarizeStudies", () => {
  it("gives every study an entry, even with no activity", () => {
    expect(summarizeStudies(["a"], [], [], NOW)).toEqual({
      a: { completed: 0, running: 0, paidCount: 0, paidUnits: "0", spentGrossUnits: "0", lastActivityAt: null },
    });
  });

  it("counts completed and running interviews; an expired reservation is not running", () => {
    const stats = summarizeStudies(
      ["a"],
      [
        session("a", "completed", { completed_at: iso(5) }),
        session("a", "in_progress"),
        session("a", "reserved", { expires_at: iso(1) }),
        session("a", "rejected"),
      ],
      [],
      NOW,
    ).a;
    expect(stats.completed).toBe(1);
    expect(stats.running).toBe(1);
    expect(stats.lastActivityAt).toBe(iso(5));
  });

  it("sums paid rewards and the gross every live reward takes from the budget", () => {
    const stats = summarizeStudies(
      ["a"],
      [],
      [reward("a", "paid"), reward("a", "allocated", { created_at: iso(2) }), reward("a", "paid", { amount_units: 5000000 })],
      NOW,
    ).a;
    expect(stats.paidCount).toBe(2);
    expect(stats.paidUnits).toBe("10000000");
    expect(stats.spentGrossUnits).toBe(String(3 * 5102041));
    expect(stats.lastActivityAt).toBe(iso(2));
  });

  it("ignores rows of studies it was not asked about", () => {
    const stats = summarizeStudies(["a"], [session("b", "completed")], [reward("b", "paid")], NOW);
    expect(Object.keys(stats)).toEqual(["a"]);
    expect(stats.a.completed).toBe(0);
  });
});

describe("GET /api/research/campaigns", () => {
  const SPONSOR = Keypair.generate().publicKey.toBase58();
  const study = (id: string, status: Campaign["status"]) => ({ id, status, grossBudgetUnits: "102040820" }) as Campaign;
  const get = () =>
    route.GET(
      new Request("http://test/api/research/campaigns", {
        headers: { cookie: `${SESSION_COOKIE}=${signSession(SPONSOR, Math.floor(Date.now() / 1000) + 600)}` },
      }),
    );

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SESSION_SECRET = "x".repeat(32);
    vi.mocked(store.listCampaigns).mockResolvedValue([study("live", "live"), study("held", "draft"), study("new", "draft")]);
    vi.mocked(store.listStudyActivity).mockResolvedValue({ sessions: [], rewards: [] });
    vi.mocked(chain.fetchRewardVault).mockResolvedValue({ freeUnits: "0", lockedUnits: "0" });
    vi.mocked(chain.fetchStudy).mockImplementation(async (_sponsor, id) =>
      id === "held" ? ({ reservedUnits: "102040820", closed: false } as never) : null,
    );
  });

  it("reads each draft's study account so a reserved draft is not asked to deposit again", async () => {
    const body = await (await get()).json();
    expect(chain.fetchStudy).toHaveBeenCalledTimes(2);
    expect(chain.fetchStudy).not.toHaveBeenCalledWith(SPONSOR, "live");
    expect(body.vaultFreeUnits).toBe("0");
    expect(body.draftHeldUnits).toEqual({ held: "102040820" });
  });

  it("reads a vault that was never opened as empty, not unknown", async () => {
    vi.mocked(chain.fetchRewardVault).mockResolvedValue(null);
    const body = await (await get()).json();
    expect(body.vaultFreeUnits).toBe("0");
  });

  it("leaves the vault unknown when a study account cannot be read", async () => {
    vi.mocked(chain.fetchStudy).mockRejectedValue(new Error("rpc down"));
    const body = await (await get()).json();
    expect(body.vaultFreeUnits).toBeNull();
    expect(body.draftHeldUnits).toEqual({});
  });
});
