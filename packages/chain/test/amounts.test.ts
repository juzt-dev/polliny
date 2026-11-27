import { describe, expect, it } from "vitest";
import { fromUnits, toUnits } from "../src/amounts";

describe("toUnits", () => {
  it("parses decimal USD into 6-decimal units", () => {
    expect(toUnits("12.34")).toBe(12_340_000n);
    expect(toUnits("20")).toBe(20_000_000n);
    expect(toUnits("0.000001")).toBe(1n);
  });

  it("rejects malformed or over-precise values", () => {
    expect(() => toUnits("abc")).toThrow();
    expect(() => toUnits("")).toThrow();
    expect(() => toUnits("-1")).toThrow();
    expect(() => toUnits("1.0000001")).toThrow();
  });
});

describe("fromUnits", () => {
  it("formats units as a trimmed decimal string", () => {
    expect(fromUnits(2_940_000n)).toBe("2.94");
    expect(fromUnits(20_000_000n)).toBe("20");
    expect(fromUnits(1n)).toBe("0.000001");
    expect(fromUnits(0n)).toBe("0");
  });

  it("round-trips with toUnits", () => {
    expect(toUnits(fromUnits(12_340_000n))).toBe(12_340_000n);
  });
});
