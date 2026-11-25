import { describe, expect, it } from "vitest";
import { type SearchRow, rankProducts } from "@/lib/ranking";

function row(overrides: Partial<SearchRow>): SearchRow {
  return {
    productId: "p",
    title: "Product",
    handle: "product",
    priceCents: 1000,
    imageUrl: null,
    shopDomain: "demo-shop.myshopify.com",
    shopAuthority: "authority",
    rank: 0.5,
    conversionRate: 0,
    refundRate: 0,
    commissionBps: 1000,
    ...overrides,
  };
}

const ids = (rows: SearchRow[]) => rows.map((r) => r.productId);

describe("rankProducts", () => {
  it("ranks higher relevance above higher commission", () => {
    const relevant = row({ productId: "relevant", rank: 0.9, commissionBps: 500 });
    const lucrative = row({ productId: "lucrative", rank: 0.1, commissionBps: 5000 });
    expect(ids(rankProducts([lucrative, relevant]))).toEqual(["relevant", "lucrative"]);
  });

  it("breaks a relevance tie by conversion rate before refund rate", () => {
    const converts = row({ productId: "converts", conversionRate: 0.2, refundRate: 0.5 });
    const flat = row({ productId: "flat", conversionRate: 0.1, refundRate: 0 });
    expect(ids(rankProducts([flat, converts]))).toEqual(["converts", "flat"]);
  });

  it("with equal relevance and conversion, the lower refund rate wins", () => {
    const risky = row({ productId: "risky", refundRate: 0.3, commissionBps: 9000 });
    const safe = row({ productId: "safe", refundRate: 0.05, commissionBps: 100 });
    expect(ids(rankProducts([risky, safe]))).toEqual(["safe", "risky"]);
  });

  it("uses commission bps as the last tie-breaker", () => {
    const low = row({ productId: "low", commissionBps: 500 });
    const high = row({ productId: "high", commissionBps: 1500 });
    expect(ids(rankProducts([low, high]))).toEqual(["high", "low"]);
  });

  it("does not mutate its input", () => {
    const input = [row({ productId: "a", rank: 0.1 }), row({ productId: "b", rank: 0.9 })];
    rankProducts(input);
    expect(ids(input)).toEqual(["a", "b"]);
  });
});
