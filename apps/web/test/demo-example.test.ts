import { describe, expect, it } from "vitest";
import { exampleView, stepExample } from "@/app/demo/example";
import type { ShopView } from "@/lib/views";

const T0 = Date.parse("2026-11-26T12:00:00Z");

function total(v: ShopView): bigint {
  const c = v.onchain!;
  return BigInt(c.freeUnits) + BigInt(c.lockedUnits) + BigInt(c.amountReleasedUnits);
}

function lockedSum(v: ShopView): bigint {
  return v.commissions.filter((c) => c.status === "Locked").reduce((s, c) => s + BigInt(c.amountUnits), 0n);
}

describe("stepExample", () => {
  it("releases a commission once its hold has run out", () => {
    const start = exampleView(T0);
    const next = stepExample(start, T0 + 60_000, 0.99);
    expect(next.commissions.find((c) => c.orderRef === "1042")?.status).toBe("Released");
    expect(next.onchain!.lockedUnits).toBe("0");
    expect(next.onchain!.amountReleasedUnits).toBe("14760000");
  });

  it("locks a new order's commission and moves it out of free", () => {
    const start = exampleView(T0);
    const next = stepExample(start, T0, 0.5);
    expect(next.commissions[0].status).toBe("Locked");
    expect(next.onchain!.ordersLocked).toBe(7);
    expect(total(next)).toBe(total(start));
  });

  it("refunds a held commission back to free", () => {
    const start = exampleView(T0);
    const next = stepExample(start, T0, 0.05);
    expect(next.commissions.find((c) => c.orderRef === "1042")?.status).toBe("Cancelled");
    expect(next.onchain!.ordersCancelled).toBe(2);
    expect(next.onchain!.freeUnits).toBe("49000000");
  });

  it("keeps the locked counter equal to the locked rows over a long run", () => {
    let v = exampleView(T0);
    for (let i = 1; i <= 200; i++) {
      v = stepExample(v, T0 + i * 4_000, (i * 0.618) % 1);
      expect(BigInt(v.onchain!.lockedUnits)).toBe(lockedSum(v));
      expect(BigInt(v.onchain!.freeUnits) >= 0n).toBe(true);
      expect(v.commissions.length).toBeLessThanOrEqual(12);
    }
  });
});
