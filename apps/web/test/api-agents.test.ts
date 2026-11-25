import { utils } from "@anchor-lang/core";
import { ed25519 } from "@noble/curves/ed25519";
import { Keypair } from "@solana/web3.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentCommission, ProductSearchRow } from "@/lib/agentStore";

vi.mock("@/lib/agentStore", () => ({
  createNonce: vi.fn(async () => {}),
  getNonce: vi.fn(async () => null),
  consumeNonce: vi.fn(async () => true),
  upsertAgent: vi.fn(async () => {}),
  isAgentRegistered: vi.fn(async () => true),
  searchProducts: vi.fn(async () => []),
  getActiveProduct: vi.fn(async () => null),
  insertLink: vi.fn(async () => true),
  getLinkTarget: vi.fn(async () => null),
  recordClick: vi.fn(async () => {}),
  listAgentCommissions: vi.fn(async () => []),
}));

vi.mock("@/lib/shopStore", () => ({
  saveCommissionChainState: vi.fn(async () => {}),
}));

vi.mock("@/lib/chain", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chain")>()),
  agentAccountExists: vi.fn(async () => true),
  getShopStats: vi.fn(async () => null),
  fetchCommissionStatus: vi.fn(async () => null),
  findLatestCommissionTx: vi.fn(async () => null),
}));

vi.mock("@/lib/shopify/discounts", () => ({
  ensureAgentCode: vi.fn(async () => "POL-ABCDEF-X1Y2"),
}));

const store = await import("@/lib/agentStore");
const shopStore = await import("@/lib/shopStore");
const chain = await import("@/lib/chain");
const discounts = await import("@/lib/shopify/discounts");
const nonceRoute = await import("@/app/api/agents/nonce/route");
const registerRoute = await import("@/app/api/agents/register/route");
const searchRoute = await import("@/app/api/products/search/route");
const linksRoute = await import("@/app/api/links/route");
const redirectRoute = await import("@/app/r/[token]/route");
const earningsRoute = await import("@/app/api/agents/[wallet]/earnings/route");

const DISCLOSURE = "Affiliate link: the recommender may earn a commission.";
const BASE = "http://localhost:3000";
const PRODUCT_ID = "11111111-2222-4333-8444-555555555555";

const agent = Keypair.generate();
const WALLET = agent.publicKey.toBase58();
const REGISTER_TX = utils.bytes.bs58.encode(new Uint8Array(64).fill(7));

function sign(message: string, kp: Keypair = agent): string {
  const sig = ed25519.sign(new TextEncoder().encode(message), kp.secretKey.slice(0, 32));
  return utils.bytes.bs58.encode(sig);
}

const minutesFromNow = (m: number) => new Date(Date.now() + m * 60_000).toISOString();

function post(path: string, body: unknown): Request {
  return new Request(`${BASE}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.PUBLIC_BASE_URL = "https://polliny.example/";
});

describe("GET /api/agents/nonce", () => {
  it("stores a 5-minute nonce and returns the message to sign", async () => {
    const before = Date.now();
    const res = await nonceRoute.GET(new Request(`${BASE}/api/agents/nonce?wallet=${WALLET}`));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.message).toBe(`Polliny registration: ${body.nonce}`);
    expect(body.nonce).toMatch(/^[0-9a-f]{32}$/);

    const [wallet, nonce, expiresAt] = vi.mocked(store.createNonce).mock.calls[0];
    expect(wallet).toBe(WALLET);
    expect(nonce).toBe(body.nonce);
    const ttl = (expiresAt as Date).getTime() - before;
    expect(ttl).toBeGreaterThanOrEqual(5 * 60_000 - 1000);
    expect(ttl).toBeLessThanOrEqual(5 * 60_000 + 1000);
  });

  it("rejects a wallet that is not a base58 32-byte pubkey", async () => {
    for (const bad of ["", "not-a-wallet", "0OIl", "1".repeat(60)]) {
      const res = await nonceRoute.GET(new Request(`${BASE}/api/agents/nonce?wallet=${bad}`));
      expect(res.status).toBe(400);
    }
    expect(store.createNonce).not.toHaveBeenCalled();
  });
});

describe("POST /api/agents/register", () => {
  const NONCE = "ab".repeat(16);
  const message = `Polliny registration: ${NONCE}`;

  const validBody = () => ({
    wallet: WALLET,
    nonce: NONCE,
    signature: sign(message),
    registerTx: REGISTER_TX,
  });

  beforeEach(() => {
    vi.mocked(store.getNonce).mockResolvedValue({ nonce: NONCE, expires_at: minutesFromNow(4) });
  });

  it("registers an agent with a valid signature and consumes the nonce", async () => {
    const res = await registerRoute.POST(post("/api/agents/register", validBody()));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(store.getNonce).toHaveBeenCalledWith(WALLET, NONCE);
    expect(chain.agentAccountExists).toHaveBeenCalledWith(WALLET);
    expect(store.consumeNonce).toHaveBeenCalledWith(WALLET, NONCE);
    expect(store.upsertAgent).toHaveBeenCalledWith(WALLET, REGISTER_TX);
  });

  it("requires the nonce in the body (400)", async () => {
    const withoutNonce: Record<string, unknown> = validBody();
    delete withoutNonce.nonce;
    for (const body of [withoutNonce, { ...validBody(), nonce: 42 }, { ...validBody(), nonce: "" }]) {
      expect((await registerRoute.POST(post("/api/agents/register", body))).status).toBe(400);
    }
    expect(store.getNonce).not.toHaveBeenCalled();
  });

  it("rejects a bad signature with 401", async () => {
    const other = Keypair.generate();
    for (const signature of [sign(message, other), sign("Polliny registration: other"), "xyz"]) {
      const res = await registerRoute.POST(
        post("/api/agents/register", { ...validBody(), signature }),
      );
      expect(res.status).toBe(401);
    }
    expect(store.consumeNonce).not.toHaveBeenCalled();
    expect(store.upsertAgent).not.toHaveBeenCalled();
  });

  it("rejects an expired nonce with 401", async () => {
    vi.mocked(store.getNonce).mockResolvedValue({ nonce: NONCE, expires_at: minutesFromNow(-1) });
    const res = await registerRoute.POST(post("/api/agents/register", validBody()));
    expect(res.status).toBe(401);
    expect(store.upsertAgent).not.toHaveBeenCalled();
  });

  it("rejects a reused nonce with 401", async () => {
    expect((await registerRoute.POST(post("/api/agents/register", validBody()))).status).toBe(200);

    // The first call consumed (deleted) it.
    vi.mocked(store.getNonce).mockResolvedValue(null);
    expect((await registerRoute.POST(post("/api/agents/register", validBody()))).status).toBe(401);
    expect(store.upsertAgent).toHaveBeenCalledTimes(1);
  });

  it("rejects with 401 when a concurrent request consumed the nonce first", async () => {
    vi.mocked(store.consumeNonce).mockResolvedValueOnce(false);
    const res = await registerRoute.POST(post("/api/agents/register", validBody()));
    expect(res.status).toBe(401);
    expect(store.upsertAgent).not.toHaveBeenCalled();
  });

  it("returns 400 when the Agent account is not on chain, keeping the nonce", async () => {
    vi.mocked(chain.agentAccountExists).mockResolvedValueOnce(false);
    const res = await registerRoute.POST(post("/api/agents/register", validBody()));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("agent not registered on chain");
    expect(store.consumeNonce).not.toHaveBeenCalled();
  });

  it("returns 400 for a malformed wallet or body", async () => {
    for (const body of [
      { ...validBody(), wallet: "nope" },
      { ...validBody(), signature: undefined },
      { ...validBody(), registerTx: "not base58 !" },
    ]) {
      expect((await registerRoute.POST(post("/api/agents/register", body))).status).toBe(400);
    }
    const notJson = new Request(`${BASE}/api/agents/register`, { method: "POST", body: "{" });
    expect((await registerRoute.POST(notJson)).status).toBe(400);
  });
});

function productRow(overrides: Partial<ProductSearchRow> = {}): ProductSearchRow {
  return {
    product_id: PRODUCT_ID,
    title: "Linen shirt",
    handle: "linen-shirt",
    price_cents: 4500,
    image_url: "https://cdn.example/shirt.png",
    shop_id: "shop-1",
    shop_domain: "demo-shop.myshopify.com",
    shop_authority: "AuthA",
    rank: 0.5,
    shop_clicks: 0,
    ...overrides,
  };
}

const stats = (commissionBps: number, ordersLocked = 0, ordersCancelled = 0) => ({
  commissionBps,
  ordersLocked,
  ordersCancelled,
  refundRate: ordersCancelled / Math.max(ordersLocked, 1),
});

describe("GET /api/products/search", () => {
  const search = (qs: string) => searchRoute.GET(new Request(`${BASE}/api/products/search?${qs}`));

  it("always includes the disclosure string and formats results", async () => {
    vi.mocked(store.searchProducts).mockResolvedValue([
      productRow(),
      productRow({ product_id: "p2", title: "Hat", price_cents: null, rank: 0.2 }),
    ]);
    vi.mocked(chain.getShopStats).mockResolvedValue(stats(1500, 10, 1));

    const res = await search("q=shirt&maxPrice=50");
    expect(res.status).toBe(200);
    const { results } = await res.json();
    expect(results).toHaveLength(2);
    for (const r of results) expect(r.disclosure).toBe(DISCLOSURE);
    expect(results[0]).toEqual({
      productId: PRODUCT_ID,
      title: "Linen shirt",
      priceUsd: "45.00",
      imageUrl: "https://cdn.example/shirt.png",
      shop: "demo-shop.myshopify.com",
      commissionPct: 15,
      shopRefundRate: 0.1,
      disclosure: DISCLOSURE,
    });
    expect(results[1].priceUsd).toBeNull();
    expect(store.searchProducts).toHaveBeenCalledWith({ q: "shirt", maxPriceCents: 5000, limit: 30 });
  });

  it("filters by on-chain commission and refund rate, dropping shops missing on chain", async () => {
    vi.mocked(store.searchProducts).mockResolvedValue([
      productRow({ product_id: "low-bps", shop_authority: "AuthLow" }),
      productRow({ product_id: "refundy", shop_authority: "AuthRefund" }),
      productRow({ product_id: "missing", shop_authority: "AuthMissing" }),
      productRow({ product_id: "good", shop_authority: "AuthGood" }),
    ]);
    vi.mocked(chain.getShopStats).mockImplementation(async (authority: string) => {
      if (authority === "AuthLow") return stats(500);
      if (authority === "AuthRefund") return stats(2000, 10, 5);
      if (authority === "AuthGood") return stats(2000, 10, 1);
      return null;
    });

    const res = await search("q=shirt&minCommissionBps=1000&maxRefundRate=0.2");
    const { results } = await res.json();
    expect(results.map((r: { productId: string }) => r.productId)).toEqual(["good"]);
  });

  it("ranks by relevance, then shop conversion (orders/clicks), and applies the limit", async () => {
    vi.mocked(store.searchProducts).mockResolvedValue([
      productRow({ product_id: "cold", shop_authority: "AuthCold", shop_clicks: 100 }),
      productRow({ product_id: "hot", shop_authority: "AuthHot", shop_clicks: 10 }),
      productRow({ product_id: "best", shop_authority: "AuthCold", rank: 0.9, shop_clicks: 100 }),
    ]);
    // Same orders on both shops: AuthHot converts 5/10, AuthCold 5/100.
    vi.mocked(chain.getShopStats).mockResolvedValue(stats(1000, 5));

    const res = await search("q=shirt&limit=2");
    const { results } = await res.json();
    expect(results.map((r: { productId: string }) => r.productId)).toEqual(["best", "hot"]);
    expect(store.searchProducts).toHaveBeenCalledWith({ q: "shirt", maxPriceCents: null, limit: 6 });
  });

  it("retries with the words OR-ed when every-word search finds nothing (spec §7 query)", async () => {
    vi.mocked(store.searchProducts)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([productRow({ title: "Cat Shirt" })]);
    vi.mocked(chain.getShopStats).mockResolvedValue(stats(1500));

    const res = await search(`q=${encodeURIComponent("gift for a friend who loves cats")}&maxPrice=40`);
    const { results } = await res.json();
    expect(results.map((r: { title: string }) => r.title)).toEqual(["Cat Shirt"]);
    expect(vi.mocked(store.searchProducts).mock.calls).toEqual([
      [{ q: "gift for a friend who loves cats", maxPriceCents: 4000, limit: 30 }],
      [{ q: "gift or for or a or friend or who or loves or cats", maxPriceCents: 4000, limit: 30 }],
    ]);
  });

  it("does not retry a one-word or an empty query, nor after a hit", async () => {
    vi.mocked(store.searchProducts).mockResolvedValue([]);
    await search("q=cats");
    await search("q=");
    expect(store.searchProducts).toHaveBeenCalledTimes(2);

    vi.mocked(store.searchProducts).mockResolvedValueOnce([productRow()]);
    await search("q=linen+shirt");
    expect(store.searchProducts).toHaveBeenCalledTimes(3);
  });

  it("caps the limit at 50 (150 rows, SQL fetch capped at 100)", async () => {
    await search("q=shirt&limit=500");
    expect(store.searchProducts).toHaveBeenCalledWith({ q: "shirt", maxPriceCents: null, limit: 100 });
  });

  it("rejects malformed filters with 400", async () => {
    for (const qs of ["maxPrice=abc", "minCommissionBps=1.5", "maxRefundRate=-1", "limit=0"]) {
      expect((await search(`q=x&${qs}`)).status).toBe(400);
    }
  });
});

describe("POST /api/links", () => {
  it("creates a tracked link for a registered agent", async () => {
    vi.mocked(store.getActiveProduct).mockResolvedValue({ id: PRODUCT_ID, shop_id: "shop-1" });
    const res = await linksRoute.POST(post("/api/links", { wallet: WALLET, productId: PRODUCT_ID }));
    expect(res.status).toBe(200);
    const { url } = await res.json();
    expect(url).toMatch(/^https:\/\/polliny\.example\/r\/[0-9A-Za-z]{10}$/);
    const token = url.split("/").at(-1);
    expect(discounts.ensureAgentCode).toHaveBeenCalledWith("shop-1", WALLET);
    expect(store.insertLink).toHaveBeenCalledWith(token, WALLET, PRODUCT_ID);
  });

  it("returns 403 for an unregistered agent", async () => {
    vi.mocked(store.isAgentRegistered).mockResolvedValueOnce(false);
    vi.mocked(store.getActiveProduct).mockResolvedValue({ id: PRODUCT_ID, shop_id: "shop-1" });
    const res = await linksRoute.POST(post("/api/links", { wallet: WALLET, productId: PRODUCT_ID }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/run the `register` tool/);
    expect(store.insertLink).not.toHaveBeenCalled();
    expect(discounts.ensureAgentCode).not.toHaveBeenCalled();
  });

  it("returns 404 for an inactive or unknown product", async () => {
    vi.mocked(store.getActiveProduct).mockResolvedValue(null);
    const res = await linksRoute.POST(post("/api/links", { wallet: WALLET, productId: PRODUCT_ID }));
    expect(res.status).toBe(404);
  });

  it("returns 400 for a bad wallet or product id", async () => {
    for (const body of [
      { wallet: "nope", productId: PRODUCT_ID },
      { wallet: WALLET, productId: "not-a-uuid" },
    ]) {
      expect((await linksRoute.POST(post("/api/links", body))).status).toBe(400);
    }
  });
});

describe("GET /r/[token]", () => {
  const visit = (token: string) =>
    redirectRoute.GET(new Request(`${BASE}/r/${token}`), { params: Promise.resolve({ token }) });

  it("returns 404 for an unknown token", async () => {
    vi.mocked(store.getLinkTarget).mockResolvedValue(null);
    expect((await visit("Abc123XyZ0")).status).toBe(404);
    expect((await visit("../../etc")).status).toBe(404);
    expect(store.recordClick).not.toHaveBeenCalled();
  });

  it("records the click and 302s to the shop's discount URL", async () => {
    vi.mocked(store.getLinkTarget).mockResolvedValue({
      shop_id: "shop-1",
      agent_wallet: WALLET,
      handle: "linen shirt&co",
      shop_domain: "demo-shop.myshopify.com",
    });
    vi.mocked(discounts.ensureAgentCode).mockResolvedValueOnce("POL-AB/C+D");
    const res = await visit("Abc123XyZ0");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(
      "https://demo-shop.myshopify.com/discount/POL-AB%2FC%2BD?redirect=/products/linen%20shirt%26co",
    );
    expect(store.recordClick).toHaveBeenCalledWith("Abc123XyZ0");
  });
});

describe("GET /api/agents/[wallet]/earnings", () => {
  const earnings = (wallet: string) =>
    earningsRoute.GET(new Request(`${BASE}/api/agents/${wallet}/earnings`), {
      params: Promise.resolve({ wallet }),
    });

  const commission = (overrides: Partial<AgentCommission>): AgentCommission => ({
    order_ref: "ab".repeat(32),
    status: "Locked",
    amount_units: 1_000_000,
    unlock_ts: null,
    lock_tx: null,
    release_tx: null,
    shop_authority: "AuthA",
    ...overrides,
  });

  it("totals Locked, Released and Unfunded, excluding Cancelled", async () => {
    vi.mocked(store.listAgentCommissions).mockResolvedValue([
      commission({ order_ref: "01".repeat(32), status: "Locked", amount_units: 3_000_000, unlock_ts: minutesFromNow(10), lock_tx: "sigLocked" }),
      commission({ order_ref: "02".repeat(32), status: "Released", amount_units: 1_250_000, release_tx: "relSig" }),
      commission({ order_ref: "03".repeat(32), status: "Unfunded", amount_units: 2_000_000 }),
      commission({ order_ref: "04".repeat(32), status: "Cancelled", amount_units: 9_000_000 }),
    ]);

    const res = await earnings(WALLET);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.totals).toEqual({ locked: "3.00", released: "1.25", unfunded: "2.00" });
    expect(body.commissions).toHaveLength(4);
    const [locked, , unfunded, cancelled] = body.commissions;
    expect(locked).toMatchObject({
      orderRef: "01".repeat(32),
      status: "Locked",
      amountUsd: "3.00",
      explorer: "https://explorer.solana.com/tx/sigLocked?cluster=devnet",
      shopAuthority: "AuthA",
    });
    // 600 s of hold plus the 2 s chain-clock margin.
    expect(locked.unlockInSeconds).toBeGreaterThan(590);
    expect(locked.unlockInSeconds).toBeLessThanOrEqual(602);
    expect(unfunded).toMatchObject({ status: "Unfunded", amountUsd: "2.00", unlockInSeconds: 0, explorer: null });
    expect(cancelled.status).toBe("Cancelled");
    // Only Locked rows past unlock_ts (and Released rows missing their tx) are refreshed.
    expect(chain.fetchCommissionStatus).not.toHaveBeenCalled();
  });

  it("refreshes a Locked row past its unlock time from chain and saves the release tx", async () => {
    vi.mocked(store.listAgentCommissions).mockResolvedValue([
      commission({ status: "Locked", amount_units: 2_500_000, unlock_ts: minutesFromNow(-5) }),
    ]);
    vi.mocked(chain.fetchCommissionStatus).mockResolvedValueOnce("Released");
    vi.mocked(chain.findLatestCommissionTx).mockResolvedValueOnce("relSig");

    const body = await (await earnings(WALLET)).json();
    expect(chain.fetchCommissionStatus).toHaveBeenCalledWith("AuthA", "ab".repeat(32));
    expect(chain.findLatestCommissionTx).toHaveBeenCalledWith("AuthA", "ab".repeat(32));
    expect(shopStore.saveCommissionChainState).toHaveBeenCalledWith("ab".repeat(32), "Released", "relSig");
    expect(body.commissions[0]).toMatchObject({ status: "Released", unlockInSeconds: 0 });
    expect(body.totals).toEqual({ locked: "0.00", released: "2.50", unfunded: "0.00" });
  });

  it("back-fills the release tx of a Released row saved without it", async () => {
    vi.mocked(store.listAgentCommissions).mockResolvedValue([
      commission({ order_ref: "07".repeat(32), status: "Released", unlock_ts: minutesFromNow(-5) }),
      commission({ order_ref: "08".repeat(32), status: "Released", release_tx: "known" }),
    ]);
    vi.mocked(chain.fetchCommissionStatus).mockResolvedValueOnce("Released");
    vi.mocked(chain.findLatestCommissionTx).mockResolvedValueOnce("relSig7");

    await earnings(WALLET);
    expect(chain.fetchCommissionStatus).toHaveBeenCalledTimes(1);
    expect(chain.fetchCommissionStatus).toHaveBeenCalledWith("AuthA", "07".repeat(32));
    expect(shopStore.saveCommissionChainState).toHaveBeenCalledWith("07".repeat(32), "Released", "relSig7");
  });

  it("adds a 2 s margin before a Locked row reads as claimable (chain clock lag)", async () => {
    vi.mocked(store.listAgentCommissions).mockResolvedValue([
      commission({ order_ref: "09".repeat(32), unlock_ts: new Date(Date.now() - 500).toISOString() }),
      commission({ order_ref: "0a".repeat(32), unlock_ts: new Date(Date.now() - 10_000).toISOString() }),
    ]);
    vi.mocked(chain.fetchCommissionStatus).mockResolvedValue("Locked");

    const body = await (await earnings(WALLET)).json();
    const [justPast, wellPast] = body.commissions;
    expect(justPast.unlockInSeconds).toBeGreaterThanOrEqual(1);
    expect(justPast.unlockInSeconds).toBeLessThanOrEqual(2);
    expect(wellPast.unlockInSeconds).toBe(0);
    vi.mocked(chain.fetchCommissionStatus).mockResolvedValue(null);
  });

  it("keeps the stored status when the chain read fails or is unchanged", async () => {
    vi.mocked(store.listAgentCommissions).mockResolvedValue([
      commission({ order_ref: "05".repeat(32), unlock_ts: minutesFromNow(-5) }),
      commission({ order_ref: "06".repeat(32), unlock_ts: minutesFromNow(-5) }),
    ]);
    vi.mocked(chain.fetchCommissionStatus)
      .mockRejectedValueOnce(new Error("RPC down"))
      .mockResolvedValueOnce("Locked");
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const body = await (await earnings(WALLET)).json();
    expect(body.totals.locked).toBe("2.00");
    expect(shopStore.saveCommissionChainState).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it("returns 400 for a malformed wallet", async () => {
    expect((await earnings("nope")).status).toBe(400);
  });
});
