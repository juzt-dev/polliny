import { Keypair } from "@solana/web3.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Snapshot } from "@/lib/research/contract";
import { SESSION_COOKIE, signSession } from "@/lib/session";

vi.mock("@/lib/research/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/research/store")>()),
  getSnapshot: vi.fn(),
}));

const store = await import("@/lib/research/store");
const route = await import("@/app/api/research/snapshots/[id]/route");

const ID = "11111111-2222-4333-8444-555555555555";
const SPONSOR = Keypair.generate().publicKey.toBase58();
const OTHER = Keypair.generate().publicKey.toBase58();

const found = {
  id: ID,
  metrics: { inactivityDays: 30 },
  wallets: [],
  sponsorWallet: SPONSOR,
} as unknown as Snapshot & { sponsorWallet: string };

function get(id: string, sponsor: string | null) {
  const headers: Record<string, string> = {};
  if (sponsor) headers.cookie = `${SESSION_COOKIE}=${signSession(sponsor, Math.floor(Date.now() / 1000) + 600)}`;
  return route.GET(new Request(`http://test/api/research/snapshots/${id}`, { headers }), {
    params: Promise.resolve({ id }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.SESSION_SECRET = "x".repeat(32);
  vi.mocked(store.getSnapshot).mockResolvedValue(found);
});

describe("GET /api/research/snapshots/:id", () => {
  it("needs a sponsor session", async () => {
    expect((await get(ID, null)).status).toBe(401);
  });

  it("returns the analysis to the sponsor who ran it, without the owner field", async () => {
    const res = await get(ID, SPONSOR);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: ID, metrics: { inactivityDays: 30 }, wallets: [] });
  });

  it("hides another sponsor's analysis and malformed ids", async () => {
    expect((await get(ID, OTHER)).status).toBe(404);
    expect((await get("nope", SPONSOR)).status).toBe(404);
    expect(store.getSnapshot).toHaveBeenCalledTimes(1);
  });
});
