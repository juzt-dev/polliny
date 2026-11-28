import { Keypair } from "@solana/web3.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Campaign, InterviewRecord } from "@/lib/research/contract";
import { closePreview } from "@/lib/research/interviews";
import { SESSION_COOKIE, signSession } from "@/lib/session";

vi.mock("@/lib/chain", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chain")>()),
  fetchStudy: vi.fn(),
}));
vi.mock("@/lib/research/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/research/store")>()),
  getCampaign: vi.fn(),
  setCampaignStatus: vi.fn(),
}));

const chain = await import("@/lib/chain");
const store = await import("@/lib/research/store");
const route = await import("@/app/api/research/campaigns/[id]/close/route");

const ID = "11111111-2222-4333-8444-555555555555";
const SPONSOR = Keypair.generate().publicKey.toBase58();
const campaign = {
  id: ID,
  status: "live",
  sponsorWallet: SPONSOR,
  maxParticipants: 6,
  grossUnitsPerReward: "5102041",
  grossBudgetUnits: "30612246",
} as unknown as Campaign;

describe("closePreview", () => {
  const rec = (state: InterviewRecord["state"], reward: Partial<NonNullable<InterviewRecord["reward"]>> | null) =>
    ({
      state,
      reward: reward
        ? { status: "paid", amountUnits: "5000000", grossUnits: "5102041", locked: true, ...reward }
        : null,
    }) as InterviewRecord;

  it("returns everything not allocated on chain and names who would lose a reward", () => {
    const p = closePreview(campaign, [
      rec("completed", {}),
      rec("completed", { status: "allocated" }),
      rec("completed", null),
      rec("completed", { status: "failed", locked: false }),
      // The lock went through even though the row still says allocating: it pays out after the close.
      rec("completed", { status: "allocating", locked: true }),
      rec("in_progress", null),
    ]);
    expect(p).toMatchObject({ open: 0, paidCount: 1, sendingCount: 2 });
    expect(p.running).toHaveLength(1);
    expect(p.unpaid).toHaveLength(2);
    expect(p.returned).toBe(3n * 5_102_041n);
    expect(p.returned).toBe(BigInt(p.open + p.running.length + p.unpaid.length) * p.per);
    expect(p.paid).toBe(5_000_000n);
    expect(p.sending).toBe(10_000_000n);
  });
});

describe("POST /api/research/campaigns/:id/close", () => {
  function post(sponsor: string | null) {
    const headers: Record<string, string> = {};
    if (sponsor) headers.cookie = `${SESSION_COOKIE}=${signSession(sponsor, Math.floor(Date.now() / 1000) + 600)}`;
    return route.POST(new Request(`http://test/api/research/campaigns/${ID}/close`, { method: "POST", headers }), {
      params: Promise.resolve({ id: ID }),
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SESSION_SECRET = "x".repeat(32);
    vi.mocked(store.getCampaign).mockResolvedValue(campaign);
    vi.mocked(chain.fetchStudy).mockResolvedValue({ closed: true } as never);
  });

  it("needs the owner", async () => {
    expect((await post(null)).status).toBe(401);
    expect((await post(Keypair.generate().publicKey.toBase58())).status).toBe(404);
    expect(store.setCampaignStatus).not.toHaveBeenCalled();
  });

  it("refuses until the study is closed on chain", async () => {
    vi.mocked(chain.fetchStudy).mockResolvedValue({ closed: false } as never);
    expect((await post(SPONSOR)).status).toBe(409);
    vi.mocked(chain.fetchStudy).mockResolvedValue(null);
    expect((await post(SPONSOR)).status).toBe(409);
    expect(store.setCampaignStatus).not.toHaveBeenCalled();
  });

  it("refuses a draft", async () => {
    vi.mocked(store.getCampaign).mockResolvedValue({ ...campaign, status: "draft" });
    expect((await post(SPONSOR)).status).toBe(409);
  });

  it("marks the study closed once the chain says so, and again is a no-op", async () => {
    const res = await post(SPONSOR);
    expect(res.status).toBe(200);
    expect((await res.json()).status).toBe("closed");
    expect(store.setCampaignStatus).toHaveBeenCalledWith(ID, "closed");

    vi.mocked(store.getCampaign).mockResolvedValue({ ...campaign, status: "closed" });
    expect((await post(SPONSOR)).status).toBe(200);
    expect(store.setCampaignStatus).toHaveBeenCalledTimes(1);
  });
});
