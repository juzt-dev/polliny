import { Keypair } from "@solana/web3.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Campaign } from "@/lib/research/contract";
import { SESSION_COOKIE, signSession } from "@/lib/session";

vi.mock("@/lib/research/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/research/store")>()),
  getCampaign: vi.fn(),
  getSnapshot: vi.fn(),
  insertCampaign: vi.fn(),
  publishCampaign: vi.fn(),
  setCampaignVisibility: vi.fn(),
}));
vi.mock("@/lib/research/settlement", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/research/settlement")>()),
  fundingStatus: vi.fn(),
  readFeeBps: vi.fn(),
}));
vi.mock("@/lib/research/ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/research/ai")>()),
  proposeStudy: vi.fn(),
}));
vi.mock("@/lib/research/drafting", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/research/drafting")>()),
  draftFields: vi.fn(),
}));

const store = await import("@/lib/research/store");
const settlement = await import("@/lib/research/settlement");
const ai = await import("@/lib/research/ai");
const drafting = await import("@/lib/research/drafting");
const generate = await import("@/app/api/research/campaigns/generate/route");
const publish = await import("@/app/api/research/campaigns/[id]/publish/route");
const visibility = await import("@/app/api/research/campaigns/[id]/visibility/route");

const ID = "11111111-2222-4333-8444-555555555555";
const SNAPSHOT_ID = "99999999-2222-4333-8444-555555555555";
const SPONSOR = Keypair.generate().publicKey.toBase58();

function campaign(over: Partial<Campaign> = {}): Campaign {
  return { id: ID, status: "draft", sponsorWallet: SPONSOR, visibility: "invite", ...over } as unknown as Campaign;
}

function cookie(sponsor: string | null): Record<string, string> {
  if (!sponsor) return {};
  return { cookie: `${SESSION_COOKIE}=${signSession(sponsor, Math.floor(Date.now() / 1000) + 600)}` };
}

const params = { params: Promise.resolve({ id: ID }) };

beforeEach(() => {
  vi.clearAllMocks();
  process.env.SESSION_SECRET = "x".repeat(32);
  process.env.ANTHROPIC_API_KEY = "test";
});

describe("POST /api/research/campaigns/generate", () => {
  it("new drafts are saved as public", async () => {
    vi.mocked(store.getSnapshot).mockResolvedValue({
      id: SNAPSHOT_ID,
      metrics: {},
      wallets: [],
      sponsorWallet: SPONSOR,
    } as never);
    vi.mocked(ai.proposeStudy).mockResolvedValue({ proposal: {}, raw: {} } as never);
    vi.mocked(settlement.readFeeBps).mockResolvedValue(100);
    vi.mocked(drafting.draftFields).mockReturnValue({ title: "t" } as never);
    vi.mocked(store.insertCampaign).mockResolvedValue(campaign());
    const res = await generate.POST(
      new Request("http://test/api/research/campaigns/generate", {
        method: "POST",
        headers: cookie(SPONSOR),
        body: JSON.stringify({ snapshotId: SNAPSHOT_ID }),
      }),
    );
    expect(res.status).toBe(200);
    expect(store.insertCampaign).toHaveBeenCalledWith(expect.objectContaining({ visibility: "public" }));
  });
});

describe("POST /api/research/campaigns/:id/publish", () => {
  function post(body?: unknown) {
    return publish.POST(
      new Request(`http://test/api/research/campaigns/${ID}/publish`, {
        method: "POST",
        headers: cookie(SPONSOR),
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      params,
    );
  }

  beforeEach(() => {
    vi.mocked(store.getCampaign).mockResolvedValue(campaign());
    vi.mocked(settlement.fundingStatus).mockResolvedValue({ ready: true, problems: [] } as never);
    vi.mocked(store.publishCampaign).mockResolvedValue(campaign({ status: "live" }));
  });

  it("publish stores the chosen visibility", async () => {
    expect((await post({ visibility: "invite" })).status).toBe(200);
    expect(store.publishCampaign).toHaveBeenCalledWith(ID, "invite");
  });

  it("publish without a body keeps the stored visibility", async () => {
    expect((await post()).status).toBe(200);
    expect(store.publishCampaign).toHaveBeenCalledWith(ID, undefined);
    expect((await post({})).status).toBe(200);
    expect(store.publishCampaign).toHaveBeenLastCalledWith(ID, undefined);
  });

  it("publish rejects an unknown visibility", async () => {
    const res = await post({ visibility: "secret" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid visibility" });
    expect(store.publishCampaign).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/research/campaigns/:id/visibility", () => {
  function patch(sponsor: string | null, body: unknown = { visibility: "public" }) {
    return visibility.PATCH(
      new Request(`http://test/api/research/campaigns/${ID}/visibility`, {
        method: "PATCH",
        headers: cookie(sponsor),
        body: JSON.stringify(body),
      }),
      params,
    );
  }

  beforeEach(() => {
    vi.mocked(store.getCampaign).mockResolvedValue(campaign({ status: "live" }));
    vi.mocked(store.setCampaignVisibility).mockImplementation(
      async (_id, v) => campaign({ status: "live", visibility: v }),
    );
  });

  it("visibility change needs the owner", async () => {
    expect((await patch(null)).status).toBe(401);
    expect((await patch(Keypair.generate().publicKey.toBase58())).status).toBe(404);
    expect(store.setCampaignVisibility).not.toHaveBeenCalled();
  });

  it("visibility change is refused once closed", async () => {
    vi.mocked(store.getCampaign).mockResolvedValue(campaign({ status: "closed" }));
    const res = await patch(SPONSOR);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "study is closed" });
    expect(store.setCampaignVisibility).not.toHaveBeenCalled();
  });

  it("visibility change is refused on a draft", async () => {
    vi.mocked(store.getCampaign).mockResolvedValue(campaign({ status: "draft" }));
    const res = await patch(SPONSOR);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "publish the study first" });
  });

  it("visibility change rejects an unknown value", async () => {
    const res = await patch(SPONSOR, { visibility: "secret" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid visibility" });
  });

  it("visibility change on a live study", async () => {
    const res = await patch(SPONSOR);
    expect(res.status).toBe(200);
    expect(store.setCampaignVisibility).toHaveBeenCalledWith(ID, "public");
    expect(await res.json()).toMatchObject({ id: ID, visibility: "public" });
  });
});
