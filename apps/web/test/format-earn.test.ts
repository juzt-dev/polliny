import { describe, expect, it } from "vitest";
import { agentEarnUnits } from "@/lib/format";

describe("agentEarnUnits", () => {
  it("applies the buyer discount, then the commission rate", () => {
    expect(agentEarnUnits(2500, 1000, 10)).toBe(2_250_000n);
  });

  it("pays the full rate on the full price with no discount", () => {
    expect(agentEarnUnits(1999, 1500, 0)).toBe(2_998_500n);
  });

  it("floors a fractional unit", () => {
    // 1999 × 10_000 × 85 × 1250 / 1_000_000 = 2_123_937.5
    expect(agentEarnUnits(1999, 1250, 15)).toBe(2_123_937n);
  });

  it("earns nothing at a zero rate or a full discount", () => {
    expect(agentEarnUnits(5000, 0, 10)).toBe(0n);
    expect(agentEarnUnits(5000, 1000, 100)).toBe(0n);
  });
});
