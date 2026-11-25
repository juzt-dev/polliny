import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  existing: [] as Record<string, unknown>[],
  upserts: [] as Record<string, unknown>[][],
  updates: [] as { values: Record<string, unknown>; productId: string }[],
  enrich: vi.fn(),
  enabled: true,
}));

vi.mock("@/lib/shopify/client", () => ({
  shopifyGraphql: vi.fn().mockResolvedValue({
    products: {
      pageInfo: { hasNextPage: false, endCursor: null },
      nodes: [
        {
          id: "gid://p/1",
          handle: "unchanged",
          title: "Same",
          description: "Same desc",
          tags: ["Mug"],
        },
        {
          id: "gid://p/2",
          handle: "changed",
          title: "New title",
          description: "d2",
          tags: [],
        },
        {
          id: "gid://p/3",
          handle: "fresh",
          title: "Fresh",
          description: "d3",
          tags: ["x"],
        },
      ],
    },
  }),
}));

vi.mock("@/lib/enrich", async (orig) => {
  const real = await orig<typeof import("@/lib/enrich")>();
  return {
    ...real,
    enrichProduct: h.enrich,
    enrichmentEnabled: () => h.enabled,
  };
});

vi.mock("@/lib/db", () => ({
  getDb: () => ({
    from(table: string) {
      if (table === "shops") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: "shop-1",
                  shop_domain: "s.myshopify.com",
                  shopify_token: "tok",
                  buyer_discount_pct: 10,
                },
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({ in: async () => ({ data: h.existing, error: null }) }),
        }),
        upsert: async (rows: Record<string, unknown>[]) => {
          h.upserts.push(rows);
          return { error: null };
        },
        update: (values: Record<string, unknown>) => ({
          eq: () => ({
            eq: async (_col: string, productId: string) => {
              h.updates.push({ values, productId });
              return { error: null };
            },
          }),
        }),
      };
    },
  }),
}));

import { syncProducts } from "@/lib/shopify/sync";

beforeEach(() => {
  h.upserts.length = 0;
  h.updates.length = 0;
  h.enabled = true;
  h.enrich.mockReset();
  h.enrich.mockResolvedValue({ tags: ["AI-tag"], summary: "AI summary" });
  h.existing = [
    {
      shopify_product_id: "gid://p/1",
      title: "Same",
      description: "Same desc",
      ai_summary: "old summary",
      tags: ["mug", "ai-old"],
    },
    {
      shopify_product_id: "gid://p/2",
      title: "Old title",
      description: "d2",
      ai_summary: "old summary 2",
      tags: [],
    },
  ];
});

describe("syncProducts enrichment", () => {
  it("enriches new and changed products, not unchanged enriched ones", async () => {
    await syncProducts("shop-1");
    const enrichedTitles = h.enrich.mock.calls.map((c) => c[0].title).sort();
    expect(enrichedTitles).toEqual(["Fresh", "New title"]);
    const updated = h.updates.map((u) => u.productId).sort();
    expect(updated).toEqual(["gid://p/2", "gid://p/3"]);
    const fresh = h.updates.find((u) => u.productId === "gid://p/3")!;
    expect(fresh.values).toEqual({
      tags: ["x", "ai-tag"],
      ai_summary: "AI summary",
    });
  });

  it("never writes ai_summary in the upsert and keeps AI tags on unchanged products", async () => {
    await syncProducts("shop-1");
    const rows = h.upserts.flat();
    for (const r of rows) expect(r).not.toHaveProperty("ai_summary");
    const unchanged = rows.find((r) => r.shopify_product_id === "gid://p/1")!;
    expect(unchanged.tags).toEqual(["mug", "ai-old"]);
  });

  it("does not fail the sync when enrichment throws", async () => {
    h.enrich.mockRejectedValue(new Error("boom"));
    await expect(syncProducts("shop-1")).resolves.toBe(3);
    // Only the previously enriched, now-changed product gets its stale summary nulled.
    expect(h.updates).toEqual([
      { values: { ai_summary: null }, productId: "gid://p/2" },
    ]);
  });

  it("changed product + enrich rejects: summary nulled, AI tags kept, retried next sync", async () => {
    h.existing[1].tags = ["ai-kept"];
    h.enrich.mockRejectedValue(new Error("boom"));
    await syncProducts("shop-1");
    const row = h.upserts.flat().find((r) => r.shopify_product_id === "gid://p/2")!;
    expect(row.tags).toEqual(["ai-kept"]);
    expect(row).not.toHaveProperty("ai_summary");
    const reset = h.updates.find((u) => u.productId === "gid://p/2")!;
    expect(reset.values).toEqual({ ai_summary: null });

    // Next sync: DB now has the new title but a null summary -> retried.
    h.enrich.mockReset();
    h.enrich.mockResolvedValue({ tags: ["ai"], summary: "ok" });
    h.existing[1] = { ...h.existing[1], title: "New title", ai_summary: null };
    await syncProducts("shop-1");
    const titles = h.enrich.mock.calls.map((c) => c[0].title);
    expect(titles).toContain("New title");
  });

  it("nulls the stale summary of a changed product when no API key is set", async () => {
    h.enabled = false;
    await syncProducts("shop-1");
    expect(h.updates).toEqual([
      { values: { ai_summary: null }, productId: "gid://p/2" },
    ]);
  });

  it("skips enrichment entirely when no API key is configured", async () => {
    h.enabled = false;
    await expect(syncProducts("shop-1")).resolves.toBe(3);
    expect(h.enrich).not.toHaveBeenCalled();
  });
});
