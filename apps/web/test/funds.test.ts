import { Keypair } from "@solana/web3.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Campaign } from "@/lib/research/contract";
import { vaultEvents, vaultStudies, vaultTotal, type PaidReward } from "@/lib/research/funds";
import { SESSION_COOKIE, signSession } from "@/lib/session";

vi.mock("@/lib/chain", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chain")>()),
  fetchRewardVault: vi.fn(),
  fetchStudy: vi.fn(),
  fetchVaultMoves: vi.fn(),
  fetchWalletBalances: vi.fn(),
}));
vi.mock("@/lib/research/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/research/store")>()),
  listCampaigns: vi.fn(),
  listPaidRewards: vi.fn(),
}));

const chain = await import("@/lib/chain");
const store = await import("@/lib/research/store");
const route = await import("@/app/api/research/vault/route");

const SPONSOR = Keypair.generate().publicKey.toBase58();
const campaign = (id: string, status: Campaign["status"], publishedAt: string | null = null) =>
  ({ id, title: `Study ${id}`, status, grossBudgetUnits: "102040820", publishedAt }) as Campaign;

const live = campaign("live", "live", "2026-11-28T10:00:00Z");
const closed = campaign("closed", "closed", "2026-11-20T10:00:00Z");
const draft = campaign("draft", "draft");
const paid: PaidReward[] = [
  { campaignId: "live", amountUnits: "5000000", grossUnits: "5102041", releaseTx: "pay1" },
  { campaignId: "closed", amountUnits: "5000000", grossUnits: "5102041", releaseTx: null },
];

describe("vaultEvents", () => {
  it("names token moves by direction and recorded payouts, adds each published study, newest first", () => {
    const events = vaultEvents(
      [
        { signature: "pay1", at: "2026-11-28T15:00:00Z", delta: -5102041n },
        { signature: "out", at: "2026-11-28T16:00:00Z", delta: -12500000n },
        { signature: "in", at: "2026-11-28T09:00:00Z", delta: 100000000n },
        { signature: "open", at: "2026-11-28T08:00:00Z", delta: 0n },
      ],
      paid,
      [live, closed, draft],
    );
    expect(events.map((e) => [e.kind, e.signature ?? e.campaignId])).toEqual([
      ["withdraw", "out"],
      ["payout", "pay1"],
      ["reserve", "live"],
      ["deposit", "in"],
      ["reserve", "closed"],
    ]);
    expect(events[1]).toMatchObject({ units: "5102041", feeUnits: "102041", campaignId: "live" });
    expect(events[0].units).toBe("12500000");
  });
});

describe("vaultStudies", () => {
  it("shows each study's budget, payouts and what it still holds", () => {
    const onChain = new Map([
      ["live", { leftUnits: "71428574", closed: false }],
      ["closed", { leftUnits: "9999", closed: true }],
    ]);
    const rows = vaultStudies([live, closed, draft], paid, onChain, "12500000");
    expect(rows[0]).toMatchObject({ budgetUnits: "102040820", paidUnits: "5000000", leftUnits: "71428574", closedOnChain: false, needUnits: null });
    expect(rows[1]).toMatchObject({ leftUnits: "0", closedOnChain: true });
    expect(rows[2]).toMatchObject({ budgetUnits: null, leftUnits: null, needUnits: "89540820" });
  });

  it("asks a reserved draft only for what its study account and the free balance do not cover", () => {
    const full = new Map([["draft", { leftUnits: "102040820", closed: false }]]);
    expect(vaultStudies([draft], [], full, "0")[0]).toMatchObject({
      budgetUnits: null,
      leftUnits: null,
      closedOnChain: null,
      needUnits: "0",
    });
    const part = new Map([["draft", { leftUnits: "100000000", closed: false }]]);
    expect(vaultStudies([draft], [], part, "1000000")[0].needUnits).toBe("1040820");
  });

  it("keeps the old rule for a draft without a study account", () => {
    const none = new Map<string, { leftUnits: string; closed: boolean } | null>([["draft", null]]);
    expect(vaultStudies([draft], [], none, "12500000")[0].needUnits).toBe("89540820");
  });

  it("leaves chain numbers unknown when the chain could not be read", () => {
    const rows = vaultStudies([live, draft], [], null, null);
    expect(rows[0]).toMatchObject({ leftUnits: null, closedOnChain: null });
    expect(rows[1].needUnits).toBeNull();
  });

  it("adds up the vault", () => {
    expect(vaultTotal({ freeUnits: "1", lockedUnits: "2", reservedUnits: "3" })).toBe(6n);
  });
});

describe("GET /api/research/vault", () => {
  function get(sponsor: string | null) {
    const headers: Record<string, string> = {};
    if (sponsor) headers.cookie = `${SESSION_COOKIE}=${signSession(sponsor, Math.floor(Date.now() / 1000) + 600)}`;
    return route.GET(new Request("http://test/api/research/vault", { headers }));
  }

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SESSION_SECRET = "x".repeat(32);
    vi.mocked(store.listCampaigns).mockResolvedValue([live, draft]);
    vi.mocked(store.listPaidRewards).mockResolvedValue([
      { campaign_id: "live", amount_units: 5000000, gross_units: "5102041", release_tx: "pay1" },
    ]);
    vi.mocked(chain.fetchRewardVault).mockResolvedValue({ freeUnits: "12500000", lockedUnits: "5102041" });
    vi.mocked(chain.fetchStudy).mockImplementation(async (_sponsor, id) =>
      id === "live" ? ({ reservedUnits: "71428574", closed: false } as never) : null,
    );
    vi.mocked(chain.fetchWalletBalances).mockResolvedValue({ lamports: 1, usdcUnits: "240000000" });
    vi.mocked(chain.fetchVaultMoves).mockResolvedValue([{ signature: "pay1", at: null, delta: -5102041n }]);
  });

  it("needs a sponsor session", async () => {
    expect((await get(null)).status).toBe(401);
  });

  it("returns balances, studies and activity", async () => {
    const res = await get(SPONSOR);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.vault).toEqual({ exists: true, freeUnits: "12500000", lockedUnits: "5102041", reservedUnits: "71428574" });
    expect(body.paid).toEqual({ units: "5000000", feeUnits: "102041", count: 1 });
    expect(body.studies.map((s: { id: string }) => s.id)).toEqual(["live", "draft"]);
    expect(body.activity.map((e: { kind: string }) => e.kind)).toEqual(["reserve", "payout"]);
    expect(body.activity[1]).toMatchObject({ campaignId: "live", feeUnits: "102041" });
    expect(chain.fetchStudy).toHaveBeenCalledTimes(2);
    expect(body.studies[1].needUnits).toBe("89540820");
  });

  it("counts a draft's reserved budget and asks for no second deposit", async () => {
    vi.mocked(chain.fetchRewardVault).mockResolvedValue({ freeUnits: "0", lockedUnits: "5102041" });
    vi.mocked(chain.fetchStudy).mockImplementation(async (_sponsor, id) =>
      ({ reservedUnits: id === "live" ? "71428574" : "102040820", closed: false }) as never,
    );
    const body = await (await get(SPONSOR)).json();
    expect(chain.fetchStudy).toHaveBeenCalledWith(SPONSOR, "draft");
    expect(body.vault.reservedUnits).toBe("173469394");
    expect(body.studies[1]).toMatchObject({ id: "draft", needUnits: "0", budgetUnits: null, leftUnits: null });
  });

  it("still answers when the chain cannot be read", async () => {
    vi.mocked(chain.fetchRewardVault).mockRejectedValue(new Error("rpc down"));
    vi.mocked(chain.fetchVaultMoves).mockRejectedValue(new Error("rpc down"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const body = await (await get(SPONSOR)).json();
    expect(body.vault).toBeNull();
    expect(body.activity).toBeNull();
    expect(body.studies[0].leftUnits).toBeNull();
  });
});
