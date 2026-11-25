import { utils } from "@anchor-lang/core";
import { ed25519 } from "@noble/curves/ed25519";
import { Keypair } from "@solana/web3.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_COOKIE, signSession } from "@/lib/session";
import { shopLoginMessage } from "@/lib/shopRules";

vi.mock("@/lib/shopStore", () => ({
  getShopByAuthority: vi.fn(async () => null),
  listShopProducts: vi.fn(async () => []),
  listShopCommissions: vi.fn(async () => []),
  setProductActive: vi.fn(async () => "ok"),
  setBuyerDiscount: vi.fn(async () => true),
  saveCommissionChainState: vi.fn(async () => {}),
}));

vi.mock("@/lib/chain", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chain")>()),
  fetchShopAccount: vi.fn(async () => null),
  fetchWalletBalances: vi.fn(async () => ({ lamports: 1, usdcUnits: "0" })),
  getTreasury: vi.fn(async () => "11111111111111111111111111111111"),
  fetchCommissionStatus: vi.fn(async () => null),
  findLatestCommissionTx: vi.fn(async () => null),
}));

vi.mock("@/lib/shopify/connect", () => ({
  connectShop: vi.fn(async () => ({ shopId: "shop-1" })),
}));
vi.mock("@/lib/shopify/webhooks", () => ({ registerWebhooks: vi.fn(async () => {}) }));
vi.mock("@/lib/shopify/sync", () => ({ syncProducts: vi.fn(async () => 3) }));

const store = await import("@/lib/shopStore");
const chain = await import("@/lib/chain");
const { connectShop } = await import("@/lib/shopify/connect");
const { registerWebhooks } = await import("@/lib/shopify/webhooks");
const { syncProducts } = await import("@/lib/shopify/sync");
const sessionRoute = await import("@/app/api/shop/session/route");
const shopRoute = await import("@/app/api/shop/route");
const connectRoute = await import("@/app/api/shop/connect/route");
const productRoute = await import("@/app/api/shop/products/[id]/route");
const settingsRoute = await import("@/app/api/shop/settings/route");

const BASE = "http://localhost:3999";
const PRODUCT_ID = "11111111-2222-4333-8444-555555555555";
const shopKey = Keypair.generate();
const AUTHORITY = shopKey.publicKey.toBase58();

function cookieFor(authority: string): string {
  return `${SESSION_COOKIE}=${signSession(authority, Math.floor(Date.now() / 1000) + 600)}`;
}

function req(method: string, path: string, body?: unknown, cookie?: string): Request {
  return new Request(`${BASE}${path}`, {
    method,
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const productParams = { params: Promise.resolve({ id: PRODUCT_ID }) };
const CONNECT_BODY = {
  shopDomain: "polliny-demo.myshopify.com",
  accessToken: "shpat_test",
  webhookSecret: "secret",
};

beforeEach(() => {
  vi.clearAllMocks();
  process.env.SESSION_SECRET = "s".repeat(40);
});

describe("POST /api/shop/session", () => {
  it("sets an httpOnly session cookie for a valid signed login", async () => {
    const message = shopLoginMessage(AUTHORITY, Math.floor(Date.now() / 1000));
    const signature = utils.bytes.bs58.encode(
      ed25519.sign(new TextEncoder().encode(message), shopKey.secretKey.slice(0, 32)),
    );
    const res = await sessionRoute.POST(req("POST", "/api/shop/session", { authority: AUTHORITY, message, signature }));
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(new RegExp(`^${SESSION_COOKIE}=${AUTHORITY}\\.\\d+\\.`));
    expect(cookie).toContain("HttpOnly");

    const token = cookie.split(";")[0];
    const me = await sessionRoute.GET(req("GET", "/api/shop/session", undefined, token));
    expect(await me.json()).toEqual({ authority: AUTHORITY });
  });

  it("answers 401 for a bad signature and sets no cookie", async () => {
    const message = shopLoginMessage(AUTHORITY, Math.floor(Date.now() / 1000));
    const res = await sessionRoute.POST(
      req("POST", "/api/shop/session", { authority: AUTHORITY, message, signature: "1111" }),
    );
    expect(res.status).toBe(401);
    expect(res.headers.get("set-cookie")).toBeNull();
  });
});

describe("mutation routes require the session cookie", () => {
  it("401 without a cookie, before touching the DB or Shopify", async () => {
    const responses = await Promise.all([
      shopRoute.GET(req("GET", "/api/shop")),
      connectRoute.POST(req("POST", "/api/shop/connect", CONNECT_BODY)),
      productRoute.PATCH(req("PATCH", `/api/shop/products/${PRODUCT_ID}`, { active: true }), productParams),
      settingsRoute.PATCH(req("PATCH", "/api/shop/settings", { buyerDiscountPct: 10 })),
    ]);
    expect(responses.map((r) => r.status)).toEqual([401, 401, 401, 401]);
    expect(connectShop).not.toHaveBeenCalled();
    expect(store.setProductActive).not.toHaveBeenCalled();
    expect(store.setBuyerDiscount).not.toHaveBeenCalled();
  });

  it("401 for a forged cookie", async () => {
    const forged = `${SESSION_COOKIE}=${AUTHORITY}.${Math.floor(Date.now() / 1000) + 600}.forged`;
    const res = await settingsRoute.PATCH(req("PATCH", "/api/shop/settings", { buyerDiscountPct: 10 }, forged));
    expect(res.status).toBe(401);
  });

  it("403 when toggling another authority's product", async () => {
    vi.mocked(store.setProductActive).mockResolvedValueOnce("forbidden");
    const res = await productRoute.PATCH(
      req("PATCH", `/api/shop/products/${PRODUCT_ID}`, { active: true }, cookieFor(AUTHORITY)),
      productParams,
    );
    expect(res.status).toBe(403);
    expect(store.setProductActive).toHaveBeenCalledWith(PRODUCT_ID, AUTHORITY, true);
  });

  it("acts only on the session's own authority", async () => {
    const res = await settingsRoute.PATCH(
      req("PATCH", "/api/shop/settings", { buyerDiscountPct: 12, authority: "someone-else" }, cookieFor(AUTHORITY)),
    );
    expect(res.status).toBe(200);
    expect(store.setBuyerDiscount).toHaveBeenCalledWith(AUTHORITY, 12);
  });

  it("validates the buyer discount", async () => {
    const res = await settingsRoute.PATCH(
      req("PATCH", "/api/shop/settings", { buyerDiscountPct: 80 }, cookieFor(AUTHORITY)),
    );
    expect(res.status).toBe(400);
  });
});

describe("POST /api/shop/connect", () => {
  it("409 until the on-chain shop exists", async () => {
    const res = await connectRoute.POST(req("POST", "/api/shop/connect", CONNECT_BODY, cookieFor(AUTHORITY)));
    expect(res.status).toBe(409);
    expect(connectShop).not.toHaveBeenCalled();
  });

  it("connects, registers webhooks, then syncs — and never echoes the secrets", async () => {
    vi.mocked(chain.fetchShopAccount).mockResolvedValueOnce({
      commissionBps: 1500,
      holdSeconds: 120,
      freeUnits: "0",
      lockedUnits: "0",
      ordersLocked: 0,
      ordersCancelled: 0,
      ordersUnfunded: 0,
      amountReleasedUnits: "0",
    });
    const res = await connectRoute.POST(req("POST", "/api/shop/connect", CONNECT_BODY, cookieFor(AUTHORITY)));
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain("shpat_test");
    expect(JSON.parse(text)).toEqual({ shopDomain: "polliny-demo.myshopify.com", productsSynced: 3 });
    expect(connectShop).toHaveBeenCalledWith({ authority: AUTHORITY, ...CONNECT_BODY });
    const order = [connectShop, registerWebhooks, syncProducts].map(
      (fn) => vi.mocked(fn).mock.invocationCallOrder[0],
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});

describe("GET /api/shop", () => {
  it("returns the session's view without Shopify secrets", async () => {
    vi.mocked(store.getShopByAuthority).mockResolvedValueOnce({
      id: "shop-1",
      authority: AUTHORITY,
      shop_domain: "polliny-demo.myshopify.com",
      buyer_discount_pct: 5,
      credentials_saved: true,
    });
    const res = await shopRoute.GET(req("GET", "/api/shop", undefined, cookieFor(AUTHORITY)));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.authority).toBe(AUTHORITY);
    expect(body.shop).toEqual({
      shopDomain: "polliny-demo.myshopify.com",
      buyerDiscountPct: 5,
      credentialsSaved: true,
    });
    expect(JSON.stringify(body)).not.toMatch(/token|webhook_secret/);
    expect(store.getShopByAuthority).toHaveBeenCalledWith(AUTHORITY);
  });

  it("back-fills the release tx of a commission the agent's earnings call already marked Released", async () => {
    vi.mocked(store.getShopByAuthority).mockResolvedValueOnce({
      id: "shop-1",
      authority: AUTHORITY,
      shop_domain: "polliny-demo.myshopify.com",
      buyer_discount_pct: 5,
      credentials_saved: true,
    });
    const row = {
      order_ref: "ab".repeat(32),
      agent_wallet: AUTHORITY,
      status: "Released" as const,
      subtotal_units: 20_000_000,
      amount_units: 3_000_000,
      unlock_ts: new Date(Date.now() - 60_000).toISOString(),
      lock_tx: "lockSig",
      cancel_tx: null,
      release_tx: null,
      created_at: new Date().toISOString(),
    };
    vi.mocked(store.listShopCommissions).mockResolvedValueOnce([
      row,
      { ...row, order_ref: "cd".repeat(32), release_tx: "alreadyKnown" },
    ]);
    vi.mocked(chain.fetchCommissionStatus).mockResolvedValueOnce("Released");
    vi.mocked(chain.findLatestCommissionTx).mockResolvedValueOnce("relSig");

    const res = await shopRoute.GET(req("GET", "/api/shop", undefined, cookieFor(AUTHORITY)));
    const body = await res.json();
    expect(body.commissions.map((c: { releaseTx: string | null }) => c.releaseTx)).toEqual([
      "relSig",
      "alreadyKnown",
    ]);
    expect(chain.fetchCommissionStatus).toHaveBeenCalledTimes(1);
    expect(store.saveCommissionChainState).toHaveBeenCalledWith("ab".repeat(32), "Released", "relSig");
  });
});
