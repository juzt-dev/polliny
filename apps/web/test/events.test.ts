import { describe, expect, it } from "vitest";
import {
  type CommissionRow,
  decideOrderEvent,
  orderIdOf,
} from "@/lib/shopify/events";

const W = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
const W2 = "7cVfgArCheMR6Cs4t6vz5rfnqd56vZq4ndaBrY5xkxXy";
const CODE = "POL-ABC123-9XYZ";
const CODE2 = "POL-DEF456-1ABC";
const codes = new Map([
  [CODE, W],
  [CODE2, W2],
]);
const BPS = 1500;

function paidOrder(over: Record<string, unknown> = {}) {
  return {
    id: 5501,
    admin_graphql_api_id: "gid://shopify/Order/5501",
    currency: "USD",
    subtotal_price: "20.00",
    total_price: "21.50",
    discount_codes: [{ code: CODE, amount: "1.05", type: "percentage" }],
    ...over,
  };
}

function row(over: Partial<CommissionRow> = {}): CommissionRow {
  return {
    order_ref: "ab".repeat(32),
    shop_id: "shop-1",
    agent_wallet: W,
    shopify_order_id: "5501",
    subtotal_units: 20_000_000,
    amount_units: 3_000_000,
    status: "Locked",
    lock_tx: "lock-sig",
    cancel_tx: null,
    release_tx: null,
    unlock_ts: null,
    created_at: "2026-11-26T00:00:00Z",
    ...over,
  };
}

function refund(subtotals: (string | number)[], over: Record<string, unknown> = {}) {
  return {
    id: 909,
    order_id: 5501,
    refund_line_items: subtotals.map((subtotal, i) => ({
      id: i + 1,
      quantity: 1,
      subtotal,
    })),
    ...over,
  };
}

describe("decideOrderEvent: orders/paid", () => {
  it("locks 15% of a $20.00 subtotal for the agent whose code was used", () => {
    expect(
      decideOrderEvent("orders/paid", paidOrder(), { codes, commissionBps: BPS }),
    ).toEqual({
      kind: "lock",
      agentWallet: W,
      subtotalUnits: 20_000_000n,
      amountUnits: 3_000_000n,
    });
  });

  it("ignores an order without any agent code", () => {
    const d = decideOrderEvent(
      "orders/paid",
      paidOrder({ discount_codes: [{ code: "SUMMER10", amount: "2.00" }] }),
      { codes, commissionBps: BPS },
    );
    expect(d).toEqual({ kind: "ignore", reason: "no agent code" });
  });

  it("ignores an order with no discount codes at all", () => {
    const d = decideOrderEvent("orders/paid", paidOrder({ discount_codes: [] }), {
      codes,
      commissionBps: BPS,
    });
    expect(d.kind).toBe("ignore");
  });

  it("ignores an order carrying two agent codes", () => {
    const d = decideOrderEvent(
      "orders/paid",
      paidOrder({
        discount_codes: [
          { code: CODE, amount: "1.00" },
          { code: CODE2, amount: "1.00" },
        ],
      }),
      { codes, commissionBps: BPS },
    );
    expect(d).toEqual({ kind: "ignore", reason: "multiple agent codes" });
  });

  it("matches agent codes case-insensitively", () => {
    const d = decideOrderEvent(
      "orders/paid",
      paidOrder({ discount_codes: [{ code: "pol-abc123-9xyz", amount: "1.00" }] }),
      { codes, commissionBps: BPS },
    );
    expect(d).toMatchObject({ kind: "lock", agentWallet: W });
  });

  it("ignores a duplicate paid event when a commission row already exists", () => {
    const d = decideOrderEvent("orders/paid", paidOrder(), {
      codes,
      commissionBps: BPS,
      existing: row(),
    });
    expect(d).toEqual({ kind: "ignore", reason: "already recorded" });
  });

  it("ignores a non-USD order", () => {
    const d = decideOrderEvent("orders/paid", paidOrder({ currency: "EUR" }), {
      codes,
      commissionBps: BPS,
    });
    expect(d).toEqual({ kind: "ignore", reason: "unsupported currency" });
  });

  it("parses the subtotal without float math and floors the commission", () => {
    const d = decideOrderEvent(
      "orders/paid",
      paidOrder({ subtotal_price: "19.99" }),
      { codes, commissionBps: BPS },
    );
    // 19_990_000 * 1500 / 10_000 = 2_998_500
    expect(d).toMatchObject({ subtotalUnits: 19_990_000n, amountUnits: 2_998_500n });
  });

  it("ignores an unparseable subtotal", () => {
    const d = decideOrderEvent(
      "orders/paid",
      paidOrder({ subtotal_price: "abc" }),
      { codes, commissionBps: BPS },
    );
    expect(d).toEqual({ kind: "ignore", reason: "invalid subtotal" });
  });
});

describe("decideOrderEvent: orders/cancelled", () => {
  it("ignores a cancel for an unknown order", () => {
    const d = decideOrderEvent("orders/cancelled", paidOrder(), {
      codes,
      commissionBps: BPS,
    });
    expect(d).toEqual({ kind: "ignore", reason: "unknown order" });
  });

  it("fully cancels a locked commission with refund = recorded subtotal", () => {
    const d = decideOrderEvent("orders/cancelled", paidOrder(), {
      codes,
      commissionBps: BPS,
      existing: row(),
    });
    expect(d).toEqual({ kind: "cancel", refundUnits: 20_000_000n });
  });

  it("ignores a cancel after release", () => {
    const d = decideOrderEvent("orders/cancelled", paidOrder(), {
      codes,
      commissionBps: BPS,
      existing: row({ status: "Released" }),
    });
    expect(d).toEqual({ kind: "ignore", reason: "after release, shop absorbs" });
  });
});

describe("decideOrderEvent: refunds/create", () => {
  it("cancels $5 of a locked $20 order", () => {
    const d = decideOrderEvent("refunds/create", refund(["5.00"]), {
      codes,
      commissionBps: BPS,
      existing: row(),
    });
    expect(d).toEqual({ kind: "cancel", refundUnits: 5_000_000n });
  });

  it("sums refund line subtotals (strings or numbers)", () => {
    const d = decideOrderEvent("refunds/create", refund(["2.50", 1.25]), {
      codes,
      commissionBps: BPS,
      existing: row(),
    });
    expect(d).toEqual({ kind: "cancel", refundUnits: 3_750_000n });
  });

  it("ignores a refund on a Released commission", () => {
    const d = decideOrderEvent("refunds/create", refund(["5.00"]), {
      codes,
      commissionBps: BPS,
      existing: row({ status: "Released" }),
    });
    expect(d).toEqual({ kind: "ignore", reason: "after release, shop absorbs" });
  });

  it.each(["Cancelled", "Unfunded"])("ignores a refund on a %s commission", (status) => {
    const d = decideOrderEvent("refunds/create", refund(["5.00"]), {
      codes,
      commissionBps: BPS,
      existing: row({ status }),
    });
    expect(d.kind).toBe("ignore");
  });

  it("ignores a refund for an unknown order", () => {
    const d = decideOrderEvent("refunds/create", refund(["5.00"]), {
      codes,
      commissionBps: BPS,
    });
    expect(d).toEqual({ kind: "ignore", reason: "unknown order" });
  });

  it("ignores a zero refund (e.g. shipping only)", () => {
    const d = decideOrderEvent("refunds/create", refund([]), {
      codes,
      commissionBps: BPS,
      existing: row(),
    });
    expect(d).toEqual({ kind: "ignore", reason: "zero refund" });
  });
});

describe("decideOrderEvent: other topics", () => {
  it("ignores unhandled topics", () => {
    expect(
      decideOrderEvent("orders/create", paidOrder(), { codes, commissionBps: BPS }),
    ).toEqual({ kind: "ignore", reason: "unhandled topic orders/create" });
  });
});

describe("orderIdOf", () => {
  it("reads the order id from orders/* payloads", () => {
    expect(orderIdOf("orders/paid", paidOrder())).toBe("5501");
    expect(orderIdOf("orders/cancelled", paidOrder())).toBe("5501");
  });

  it("reads order_id from refunds/create payloads", () => {
    expect(orderIdOf("refunds/create", refund(["1.00"]))).toBe("5501");
  });

  it("returns null when the id is missing", () => {
    expect(orderIdOf("orders/paid", {})).toBeNull();
    expect(orderIdOf("refunds/create", null)).toBeNull();
  });
});
