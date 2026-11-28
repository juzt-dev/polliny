import { Keypair } from "@solana/web3.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
  featuredCampaign: vi.fn(),
  publicTotals: vi.fn(),
  listCampaignSessions: vi.fn(),
  listRewards: vi.fn(),
}));
const chain = vi.hoisted(() => ({ fetchRewardVault: vi.fn(), fetchStudy: vi.fn() }));

vi.mock("@/lib/research/store", () => store);
vi.mock("@/lib/chain", () => chain);

const { buildPublicLedger, slotsTaken } = await import("@/lib/research/ledger");

const SPONSOR = Keypair.generate().publicKey.toBase58();
const WALLET = Keypair.generate().publicKey.toBase58();
// "_" is not base58, so no address in the ledger can contain it by chance.
const SESSION = "session_9f2c";
const NOW = Date.now();
const later = new Date(NOW + 60_000).toISOString();
const earlier = new Date(NOW - 60_000).toISOString();

beforeEach(() => {
  for (const fn of [...Object.values(store), ...Object.values(chain)]) fn.mockReset();
  store.publicTotals.mockResolvedValue({ liveStudies: 1, paidCount: 1, paidUnits: "5000000" });
});

describe("slotsTaken", () => {
  it("counts completed interviews and unexpired reservations only", () => {
    expect(
      slotsTaken(
        [
          { status: "completed", expires_at: earlier },
          { status: "reserved", expires_at: later },
          { status: "in_progress", expires_at: earlier },
          { status: "failed", expires_at: later },
        ] as never,
        NOW,
      ),
    ).toBe(2);
  });
});

describe("buildPublicLedger", () => {
  it("carries the featured study's visibility", async () => {
    store.featuredCampaign.mockResolvedValue({
      id: "4f6c1a52-9d1e-4b7a-8c3e-2a5b6d7e8f90",
      title: "Why wallets went quiet",
      objective: "Learn why",
      status: "live",
      visibility: "invite",
      rewardUnits: "5000000",
      maxParticipants: 3,
      sponsorWallet: SPONSOR,
    });
    store.listCampaignSessions.mockResolvedValue([]);
    store.listRewards.mockResolvedValue([]);
    chain.fetchRewardVault.mockResolvedValue(null);
    chain.fetchStudy.mockResolvedValue(null);
    expect((await buildPublicLedger()).study?.visibility).toBe("invite");
  });

  it("shows a labeled empty state when no study is published", async () => {
    store.featuredCampaign.mockResolvedValue(null);
    const ledger = await buildPublicLedger();
    expect(ledger.study).toBeNull();
    expect(ledger.network).toBe("devnet");
  });

  it("exposes only on-chain facts: short wallet, amount and tx signatures", async () => {
    store.featuredCampaign.mockResolvedValue({
      id: "4f6c1a52-9d1e-4b7a-8c3e-2a5b6d7e8f90",
      title: "Why wallets went quiet",
      objective: "Learn why",
      status: "live",
      rewardUnits: "5000000",
      maxParticipants: 3,
      sponsorWallet: SPONSOR,
    });
    store.listCampaignSessions.mockResolvedValue([
      { id: SESSION, status: "completed", expires_at: earlier, transcript: [{ role: "user", message: "secret" }] },
    ]);
    store.listRewards.mockResolvedValue([
      {
        id: "r1",
        session_id: SESSION,
        wallet: WALLET,
        amount_units: "5000000",
        gross_units: "5102040",
        status: "paid",
        lock_tx: "LOCK",
        release_tx: "RELEASE",
        error: null,
        created_at: earlier,
      },
    ]);
    chain.fetchRewardVault.mockRejectedValue(new Error("devnet down"));
    chain.fetchStudy.mockRejectedValue(new Error("devnet down"));

    const ledger = await buildPublicLedger();
    const study = ledger.study!;
    expect(study.slotsLeft).toBe(2);
    expect(study.paidUnits).toBe("5000000");
    expect(study.vaultLockedUnits).toBeNull();
    expect(study.studyReservedUnits).toBeNull();
    expect(study.rows).toEqual([
      { status: "paid", walletShort: `${WALLET.slice(0, 4)}…${WALLET.slice(-4)}`, amountUnits: "5000000", lockTx: "LOCK", releaseTx: "RELEASE", createdAt: earlier },
    ]);
    const body = JSON.stringify(ledger);
    expect(body).not.toContain(WALLET);
    expect(body).not.toContain("secret");
    expect(body).not.toContain(SESSION);
  });
});
