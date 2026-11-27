import { describe, expect, it } from "vitest";
import { agentEarnUnits } from "@/lib/format";

describe("agentEarnUnits", () => {
  it("applies the buyer discount, then the commission rate", () => {
    expect(agentEarnUnits(2500, 1000, 10)).toBe(2_250_000n);
  });

  it("pays the full rate on the full price with no discount", () => {
    expect(agentEarnUnits(1999, 1500, 0)).toBe(2_998_500n);
  });
});
