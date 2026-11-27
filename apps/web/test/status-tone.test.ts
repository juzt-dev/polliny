import { describe, expect, it } from "vitest";
import { STATUS_TONE, statusTone } from "@/lib/statusTone";

describe("statusTone", () => {
  it("colours a locked commission pollen", () => {
    expect(statusTone("Locked")).toBe("pollen-text");
  });

  it("leaves a released commission in plain ink", () => {
    expect(statusTone("Released")).toBe("");
  });

  it("mutes cancelled and unfunded commissions", () => {
    expect(statusTone("Cancelled")).toBe("muted");
    expect(statusTone("Unfunded")).toBe("muted");
  });

  it("maps every status to a tone", () => {
    expect(STATUS_TONE).toEqual({
      Locked: "pollen-text",
      Released: "ink",
      Cancelled: "muted",
      Unfunded: "muted",
    });
  });
});
