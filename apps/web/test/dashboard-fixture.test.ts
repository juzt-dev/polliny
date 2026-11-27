import { describe, expect, it } from "vitest";
import { dashboardFixture } from "@/lib/client/fixtures";

const T0 = Date.parse("2026-11-27T12:00:00Z");

describe("dashboardFixture", () => {
  it("full: a funded shop with a long domain and a mixed product list", () => {
    const view = dashboardFixture("full", T0);
    expect(view.onchain).not.toBeNull();
    expect(view.shop?.shopDomain.length).toBeGreaterThan(50);
    expect(view.products).toHaveLength(8);
    expect(view.products.filter((p) => !p.active)).toHaveLength(3);
    expect(view.products.filter((p) => p.imageUrl === null)).toHaveLength(2);
    expect(view.wallet?.usdcUnits).toBe("125000000");
  });

  it("new: no on-chain shop, no products, no commissions", () => {
    const view = dashboardFixture("new", T0);
    expect(view.onchain).toBeNull();
    expect(view.products).toHaveLength(0);
    expect(view.commissions).toHaveLength(0);
    expect(view.wallet?.usdcUnits).toBe("125000000");
  });

  it("both states share the same addresses", () => {
    const full = dashboardFixture("full", T0);
    const fresh = dashboardFixture("new", T0);
    expect(full.authority).not.toBe("");
    expect(fresh.authority).toBe(full.authority);
    expect(fresh.shopPda).toBe(full.shopPda);
    expect(fresh.vaultPda).toBe(full.vaultPda);
    expect(fresh.programId).toBe(full.programId);
  });
});
