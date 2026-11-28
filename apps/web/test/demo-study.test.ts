import { describe, expect, it, vi } from "vitest";
import type { Campaign } from "@/lib/research/contract";
import { studyIdFromInvite } from "@/lib/research/invite";

vi.mock("@/lib/research/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/research/store")>()),
  getCampaign: vi.fn(async () => null),
  listCampaignSessions: vi.fn(async () => []),
}));

const store = await import("@/lib/research/store");
const { readDemoStudy, toDemoStudy } = await import("@/lib/research/demo");

const ID = "3f2b8c1e-9a4d-4e6f-8b1a-2c3d4e5f6a7b";

function campaign(over: Partial<Campaign> = {}, rules: Partial<Campaign["eligibility"]> = {}): Campaign {
  return {
    id: ID,
    status: "live",
    title: "Why did you stop swapping?",
    rewardUnits: "1000000",
    maxParticipants: 20,
    completion: { minDurationSecs: 60, minUserTurns: 3 },
    eligibility: { minInteractions: 0, minInactiveDays: 0, ...rules },
    ...over,
  } as unknown as Campaign;
}

describe("studyIdFromInvite", () => {
  it("reads the id from a full link, a path or the bare id", () => {
    expect(studyIdFromInvite(`https://polliny.example/s/${ID}`)).toBe(ID);
    expect(studyIdFromInvite(`  /s/${ID}?ref=discord  `)).toBe(ID);
    expect(studyIdFromInvite(ID.toUpperCase())).toBe(ID);
  });
  it("rejects anything that is not a study id", () => {
    expect(studyIdFromInvite("")).toBeNull();
    expect(studyIdFromInvite("https://polliny.example/research")).toBeNull();
    expect(studyIdFromInvite("/s/not-a-study")).toBeNull();
  });
});

describe("toDemoStudy", () => {
  it("shows a live study's real rules and places", () => {
    expect(toDemoStudy(campaign(), 7)).toMatchObject({
      id: ID,
      rewardUnits: "1000000",
      slotsLeft: 7,
      maxParticipants: 20,
      minDurationSecs: 60,
      minUserTurns: 3,
      anyWallet: true,
    });
  });
  it("is open to any wallet only when it asks for no past activity", () => {
    expect(toDemoStudy(campaign({}, { minInteractions: 1 }), 1)?.anyWallet).toBe(false);
    expect(toDemoStudy(campaign({}, { minInactiveDays: 30 }), 1)?.anyWallet).toBe(false);
  });
  it("never offers a study that is not live, and never shows negative places", () => {
    expect(toDemoStudy(campaign({ status: "draft" } as Partial<Campaign>), 3)).toBeNull();
    expect(toDemoStudy(campaign({ status: "closed" } as Partial<Campaign>), 3)).toBeNull();
    expect(toDemoStudy(campaign(), -2)?.slotsLeft).toBe(0);
  });
});

describe("readDemoStudy", () => {
  it("is null without DEMO_STUDY_ID or when the study is unknown", async () => {
    expect(await readDemoStudy("")).toBeNull();
    expect(await readDemoStudy(ID)).toBeNull();
  });
  it("is null, not an error, when the store fails", async () => {
    vi.mocked(store.getCampaign).mockRejectedValueOnce(new Error("db down"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await readDemoStudy(ID)).toBeNull();
    log.mockRestore();
  });
  it("counts places from the study's sessions", async () => {
    vi.mocked(store.getCampaign).mockResolvedValueOnce(campaign());
    expect((await readDemoStudy(ID))?.slotsLeft).toBe(20);
  });
});
