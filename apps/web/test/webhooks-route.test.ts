import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommissionRow } from "@/lib/shopify/events";

const SECRET = "shpss_route_test";
const SHOP = {
  id: "shop-1",
  authority: "4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T",
  shop_domain: "demo-shop.myshopify.com",
  webhook_secret: SECRET,
};
const W = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
const CODE = "POL-ABC123-9XYZ";

// In-memory stand-ins for the database layer.
const events = new Map<string, string>();
const commissions = new Map<string, CommissionRow>();

vi.mock("@/lib/shopify/webhookStore", () => ({
  findShopByDomain: vi.fn(async (domain: string) =>
    domain === SHOP.shop_domain ? SHOP : null,
  ),
  claimWebhookEvent: vi.fn(async (id: string, topic: string) => {
    if (events.has(id)) return false;
    events.set(id, topic);
    return true;
  }),
  releaseWebhookEvent: vi.fn(async (id: string) => {
    events.delete(id);
  }),
  getCommission: vi.fn(async (ref: string) => commissions.get(ref) ?? null),
  loadAgentCodes: vi.fn(async () => new Map([[CODE, W]])),
  deactivateProduct: vi.fn(async () => {}),
}));

vi.mock("@/lib/attestor", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/attestor")>()),
  getShopCommissionBps: vi.fn(async () => 1500),
  lock: vi.fn(async () => "lock-sig"),
  cancel: vi.fn(async () => "cancel-sig"),
  syncCommissionFromChain: vi.fn(async () => null),
}));

vi.mock("@/lib/shopify/sync", () => ({ syncProducts: vi.fn(async () => 0) }));

// `after()` needs a Next.js request scope; collect the callbacks and run them by hand.
const afterCallbacks: (() => Promise<void>)[] = [];
vi.mock("next/server", () => ({
  after: vi.fn((cb: () => Promise<void>) => {
    afterCallbacks.push(cb);
  }),
}));

const { POST } = await import("@/app/api/shopify/webhooks/route");
const attestor = await import("@/lib/attestor");
const store = await import("@/lib/shopify/webhookStore");
const sync = await import("@/lib/shopify/sync");

const { orderRef } = await import("@polliny/chain");
const REF = Buffer.from(orderRef(SHOP.shop_domain, "5501")).toString("hex");

const paidOrder = {
  id: 5501,
  currency: "USD",
  financial_status: "paid",
  subtotal_price: "20.00",
  discount_codes: [{ code: CODE, amount: "1.05", type: "percentage" }],
};
const cancelledOrder = {
  ...paidOrder,
  financial_status: "refunded",
  cancelled_at: new Date().toISOString(),
};
const refund5 = {
  id: 909,
  order_id: 5501,
  created_at: new Date().toISOString(),
  refund_line_items: [{ id: 1, quantity: 1, subtotal: "5.00" }],
};

function lockedRow(over: Partial<CommissionRow> = {}): CommissionRow {
  return {
    order_ref: REF,
    shop_id: SHOP.id,
    agent_wallet: W,
    shopify_order_id: "5501",
    subtotal_units: 20_000_000,
    amount_units: 3_000_000,
    status: "Locked",
    lock_tx: "lock-sig",
    cancel_tx: null,
    release_tx: null,
    unlock_ts: new Date(Date.now() + 120_000).toISOString(),
    created_at: new Date().toISOString(),
    ...over,
  };
}

function delivery(
  topic: string,
  payload: unknown,
  opts: { id?: string | null; secret?: string; shop?: string } = {},
): Request {
  const body = JSON.stringify(payload);
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-shopify-topic": topic,
    "x-shopify-shop-domain": opts.shop ?? SHOP.shop_domain,
    "x-shopify-hmac-sha256": createHmac("sha256", opts.secret ?? SECRET)
      .update(body, "utf8")
      .digest("base64"),
  };
  if (opts.id !== null) headers["x-shopify-webhook-id"] = opts.id ?? "wh-1";
  return new Request("http://localhost/api/shopify/webhooks", {
    method: "POST",
    headers,
    body,
  });
}

beforeEach(() => {
  events.clear();
  commissions.clear();
  afterCallbacks.length = 0;
  vi.clearAllMocks();
});

describe("POST /api/shopify/webhooks", () => {
  it("locks once when the same webhook id is delivered twice", async () => {
    const first = await POST(delivery("orders/paid", paidOrder, { id: "wh-dup" }));
    const second = await POST(delivery("orders/paid", paidOrder, { id: "wh-dup" }));

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(attestor.lock).toHaveBeenCalledTimes(1);
    expect(attestor.lock).toHaveBeenCalledWith({
      shop: SHOP,
      shopifyOrderId: "5501",
      agentWallet: W,
      subtotalUnits: 20_000_000n,
      amountUnits: 3_000_000n,
    });
  });

  it("rejects a bad HMAC with 401 and does not record or act", async () => {
    const res = await POST(delivery("orders/paid", paidOrder, { secret: "wrong" }));
    expect(res.status).toBe(401);
    expect(store.claimWebhookEvent).not.toHaveBeenCalled();
    expect(attestor.lock).not.toHaveBeenCalled();
  });

  it("rejects an unknown shop with 401", async () => {
    const res = await POST(
      delivery("orders/paid", paidOrder, { shop: "other.myshopify.com" }),
    );
    expect(res.status).toBe(401);
  });

  it("returns 400 when the webhook id header is missing", async () => {
    const res = await POST(delivery("orders/paid", paidOrder, { id: null }));
    expect(res.status).toBe(400);
    expect(attestor.lock).not.toHaveBeenCalled();
  });

  it("returns 500 and forgets the event on a transient error so Shopify retries", async () => {
    vi.mocked(attestor.lock).mockRejectedValueOnce(new Error("RPC timeout"));

    const res = await POST(delivery("orders/paid", paidOrder, { id: "wh-retry" }));
    expect(res.status).toBe(500);
    expect(events.has("wh-retry")).toBe(false);
    expect(store.releaseWebhookEvent).toHaveBeenCalledWith("wh-retry");

    const retry = await POST(delivery("orders/paid", paidOrder, { id: "wh-retry" }));
    expect(retry.status).toBe(200);
    expect(attestor.lock).toHaveBeenCalledTimes(2);
    expect(events.has("wh-retry")).toBe(true);
  });

  it("returns 200 and keeps the event on a permanent on-chain error", async () => {
    vi.mocked(attestor.lock).mockRejectedValueOnce(
      new attestor.PermanentError("AgentNotRegistered"),
    );
    const res = await POST(delivery("orders/paid", paidOrder, { id: "wh-perm" }));
    expect(res.status).toBe(200);
    expect(events.has("wh-perm")).toBe(true);
  });

  it("cancels the refunded part of a locked commission", async () => {
    commissions.set(REF, lockedRow());

    const res = await POST(delivery("refunds/create", refund5));
    expect(res.status).toBe(200);
    expect(store.getCommission).toHaveBeenCalledWith(REF);
    expect(attestor.syncCommissionFromChain).not.toHaveBeenCalled();
    expect(attestor.cancel).toHaveBeenCalledWith({
      shop: SHOP,
      orderRefHex: REF,
      refundUnits: 5_000_000n,
      memo: "polliny:refund:909",
    });
  });

  it("fully cancels a locked commission on orders/cancelled", async () => {
    commissions.set(REF, lockedRow());
    const res = await POST(delivery("orders/cancelled", cancelledOrder));
    expect(res.status).toBe(200);
    expect(attestor.cancel).toHaveBeenCalledWith({
      shop: SHOP,
      orderRefHex: REF,
      refundUnits: 20_000_000n,
      memo: "polliny:cancel:5501",
    });
  });

  it("ignores a refund after the hold window", async () => {
    commissions.set(
      REF,
      lockedRow({ unlock_ts: new Date(Date.now() - 1000).toISOString() }),
    );
    const res = await POST(delivery("refunds/create", refund5));
    expect(res.status).toBe(200);
    expect(attestor.cancel).not.toHaveBeenCalled();
  });

  it("syncs the row from the Commission PDA when a refund beats the lock row", async () => {
    vi.mocked(attestor.syncCommissionFromChain).mockResolvedValueOnce(lockedRow());
    const res = await POST(delivery("refunds/create", refund5));
    expect(res.status).toBe(200);
    expect(attestor.syncCommissionFromChain).toHaveBeenCalledWith({
      shop: SHOP,
      shopifyOrderId: "5501",
    });
    expect(attestor.cancel).toHaveBeenCalledWith(
      expect.objectContaining({ refundUnits: 5_000_000n }),
    );
  });

  it("retries (500) an attributed orders/cancelled whose lock has not landed yet", async () => {
    const res = await POST(
      delivery("orders/cancelled", cancelledOrder, { id: "wh-early" }),
    );
    expect(res.status).toBe(500);
    expect(events.has("wh-early")).toBe(false);
    expect(attestor.cancel).not.toHaveBeenCalled();
  });

  it("ignores an unattributed orders/cancelled with no row and no PDA", async () => {
    const res = await POST(
      delivery("orders/cancelled", { ...cancelledOrder, discount_codes: [] }),
    );
    expect(res.status).toBe(200);
    expect(attestor.cancel).not.toHaveBeenCalled();
  });

  it("ignores a refund with no row and no PDA", async () => {
    const res = await POST(delivery("refunds/create", refund5, { id: "wh-r" }));
    expect(res.status).toBe(200);
    expect(events.has("wh-r")).toBe(true);
    expect(attestor.cancel).not.toHaveBeenCalled();
  });

  it("does not touch the chain for an ignored decision", async () => {
    const res = await POST(
      delivery("orders/paid", { ...paidOrder, discount_codes: [] }),
    );
    expect(res.status).toBe(200);
    expect(attestor.getShopCommissionBps).not.toHaveBeenCalled();
    expect(attestor.lock).not.toHaveBeenCalled();
  });

  it("answers products/update before the catalog sync runs (after the response)", async () => {
    let finishSync!: (n: number) => void;
    vi.mocked(sync.syncProducts).mockImplementationOnce(
      () => new Promise<number>((resolve) => (finishSync = resolve)),
    );

    const res = await POST(delivery("products/update", { id: 42 }));
    expect(res.status).toBe(200);
    expect(sync.syncProducts).not.toHaveBeenCalled();
    expect(afterCallbacks).toHaveLength(1);

    // Next.js runs the callback once the response is sent.
    const running = afterCallbacks[0]!();
    expect(sync.syncProducts).toHaveBeenCalledWith(SHOP.id);
    finishSync(3);
    await running;
  });

  it("logs a failed background sync instead of throwing", async () => {
    vi.mocked(sync.syncProducts).mockRejectedValueOnce(new Error("Shopify 502"));
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await POST(delivery("products/create", { id: 43 }, { id: "wh-sync-fail" }));
    expect(res.status).toBe(200);
    await expect(afterCallbacks[0]!()).resolves.toBeUndefined();
    expect(errSpy.mock.calls.flat().join(" ")).toMatch(/product sync failed/);
    errSpy.mockRestore();
  });

  it("dedupes product deliveries: a repeated webhook id schedules no second sync", async () => {
    await POST(delivery("products/update", { id: 42 }, { id: "wh-dup" }));
    const res = await POST(delivery("products/update", { id: 42 }, { id: "wh-dup" }));
    expect(await res.text()).toBe("duplicate");
    expect(afterCallbacks).toHaveLength(1);
  });

  it("deactivates a deleted product by its GraphQL GID", async () => {
    const res = await POST(delivery("products/delete", { id: 42 }));
    expect(res.status).toBe(200);
    expect(store.deactivateProduct).toHaveBeenCalledWith(
      SHOP.id,
      "gid://shopify/Product/42",
    );
  });
});
