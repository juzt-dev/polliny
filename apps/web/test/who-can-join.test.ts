import { describe, expect, it } from "vitest";
import { whoCanJoin } from "@/components/console/study";
import type { Campaign } from "@/lib/research/contract";

const study = (minInteractions: number, minInactiveDays: number, maxParticipants = 3) =>
  ({
    maxParticipants,
    eligibility: { programIds: [], programLabel: "Jupiter", network: "mainnet-beta", minInteractions, minInactiveDays, scanLimit: 50 },
  }) as unknown as Campaign;

describe("whoCanJoin", () => {
  it("leaves the sponsor's own wallet out of an open study", () => {
    expect(whoCanJoin(study(0, 0, 1))).toBe("Open to any wallet except yours. 1 place.");
  });

  it("asks for no past use when the study sets no minimum", () => {
    expect(whoCanJoin(study(0, 30))).toBe("Open to wallets that have not used Jupiter in the last 30 days. 3 places.");
  });

  it("names the minimum use and the quiet period", () => {
    expect(whoCanJoin(study(1, 0))).toBe("Open to wallets that used Jupiter once. 3 places.");
    expect(whoCanJoin(study(4, 1))).toBe("Open to wallets that used Jupiter at least 4 times and not in the last 1 day. 3 places.");
  });
});
