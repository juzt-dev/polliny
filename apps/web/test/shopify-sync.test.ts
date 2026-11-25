import { afterEach, describe, expect, it, vi } from "vitest";
import {
  API_VERSION,
  normalizeShopDomain,
  shopifyGraphql,
} from "@/lib/shopify/client";
import { makeAgentCode } from "@/lib/shopify/discounts";
import { mapProduct, priceToCents } from "@/lib/shopify/sync";

const node = {
  id: "gid://shopify/Product/9001",
  handle: "blue-mug",
  title: "Blue Mug",
  description: "A sturdy blue mug.",
  tags: ["kitchen", "mug"],
  featuredImage: { url: "https://cdn.shopify.com/featured.jpg" },
  images: { nodes: [{ url: "https://cdn.shopify.com/first.jpg" }] },
  variants: { nodes: [{ price: "19.99" }, { price: "24.00" }] },
};

describe("mapProduct", () => {
  it("maps a GraphQL product node to a products row", () => {
    expect(mapProduct("shop-1", node)).toEqual({
      shop_id: "shop-1",
      shopify_product_id: "gid://shopify/Product/9001",
      handle: "blue-mug",
      title: "Blue Mug",
      description: "A sturdy blue mug.",
      price_cents: 1999,
      image_url: "https://cdn.shopify.com/featured.jpg",
      tags: ["kitchen", "mug"],
    });
  });

  it("does not set active or ai_summary (owned by opt-in / enrichment)", () => {
    const row = mapProduct("shop-1", node);
    expect(row).not.toHaveProperty("active");
    expect(row).not.toHaveProperty("ai_summary");
  });

  it("falls back to the first image when there is no featured image", () => {
    const row = mapProduct("s", { ...node, featuredImage: null });
    expect(row.image_url).toBe("https://cdn.shopify.com/first.jpg");
  });

  it("returns null image when there is none", () => {
    const row = mapProduct("s", {
      ...node,
      featuredImage: null,
      images: { nodes: [] },
    });
    expect(row.image_url).toBeNull();
  });

  it("returns null price when there are no variants", () => {
    expect(mapProduct("s", { ...node, variants: { nodes: [] } }).price_cents).toBeNull();
  });
});

describe("priceToCents", () => {
  it.each([
    ["19.99", 1999],
    ["0.10", 10],
    ["0.29", 29],
    ["1.005", 100],
    ["20", 2000],
    ["20.5", 2050],
    ["1234.56", 123456],
  ])("%s -> %i", (input, cents) => {
    expect(priceToCents(input)).toBe(cents);
  });

  it("returns null for junk", () => {
    expect(priceToCents("abc")).toBeNull();
    expect(priceToCents(undefined)).toBeNull();
  });
});

describe("makeAgentCode", () => {
  it("formats POL-<first 6 of wallet uppercased>-<rand4>", () => {
    expect(makeAgentCode("abc123DEFghi", "9XYZ")).toBe("POL-ABC123-9XYZ");
  });

  it("generates 4 chars from [A-Z0-9] when rand is omitted", () => {
    for (let i = 0; i < 50; i++) {
      expect(makeAgentCode("abc123DEF")).toMatch(/^POL-ABC123-[A-Z0-9]{4}$/);
    }
  });
});

describe("normalizeShopDomain", () => {
  it.each([
    ["my-shop.myshopify.com", "my-shop.myshopify.com"],
    ["https://My-Shop.myshopify.com/", "my-shop.myshopify.com"],
    ["  http://my-shop.myshopify.com  ", "my-shop.myshopify.com"],
    ["MY-SHOP.MYSHOPIFY.COM", "my-shop.myshopify.com"],
  ])("normalizes %s", (input, out) => {
    expect(normalizeShopDomain(input)).toBe(out);
  });

  it.each([
    "example.com",
    "my-shop.myshopify.com.evil.com",
    "evil.com/my-shop.myshopify.com",
    "my-shop.myshopify.com/admin",
    "user@my-shop.myshopify.com",
    ".myshopify.com",
    "",
  ])("rejects %s", (input) => {
    expect(() => normalizeShopDomain(input)).toThrow();
  });
});

describe("shopifyGraphql", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("POSTs to the versioned admin endpoint with the token and returns data", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: { shop: { name: "S" } } }), {
        status: 200,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const data = await shopifyGraphql<{ shop: { name: string } }>(
      "s.myshopify.com",
      "tok",
      "{ shop { name } }",
      { a: 1 },
    );
    expect(data).toEqual({ shop: { name: "S" } });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      `https://s.myshopify.com/admin/api/${API_VERSION}/graphql.json`,
    );
    expect(init.method).toBe("POST");
    expect(init.headers["X-Shopify-Access-Token"]).toBe("tok");
    expect(JSON.parse(init.body)).toEqual({
      query: "{ shop { name } }",
      variables: { a: 1 },
    });
  });

  it("throws when the response has a GraphQL errors array", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ errors: [{ message: "Field 'x' doesn't exist" }] }),
          { status: 200 },
        ),
      ),
    );
    await expect(
      shopifyGraphql("s.myshopify.com", "tok", "{ x }"),
    ).rejects.toThrow(/Field 'x' doesn't exist/);
  });

  it("throws on a non-2xx response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("nope", { status: 401 })),
    );
    await expect(
      shopifyGraphql("s.myshopify.com", "bad", "{ shop { name } }"),
    ).rejects.toThrow(/401/);
  });
});
