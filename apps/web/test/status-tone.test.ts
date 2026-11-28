import { describe, expect, it } from "vitest";
import { STATUS_TONE, statusTone } from "@/lib/statusTone";

describe("statusTone", () => {
  it("colours an allocated reward pollen", () => {
    expect(statusTone("allocated")).toBe("pollen-text");
  });

  it("leaves a paid reward in plain ink", () => {
    expect(statusTone("paid")).toBe("");
  });

  it("mutes cancelled and unfunded rewards", () => {
    expect(statusTone("cancelled")).toBe("muted");
    expect(statusTone("unfunded")).toBe("muted");
  });

  it("maps every state to a tone", () => {
    expect(STATUS_TONE).toEqual({
      allocated: "pollen-text",
      paid: "ink",
      cancelled: "muted",
      unfunded: "muted",
    });
  });
});
