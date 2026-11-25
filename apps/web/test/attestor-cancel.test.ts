import { BN } from "@anchor-lang/core";
import { Keypair, type Transaction } from "@solana/web3.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@solana/web3.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@solana/web3.js")>()),
  sendAndConfirmTransaction: vi.fn(async () => "new-cancel-sig"),
}));

// Minimal Supabase stand-in: records update/upsert payloads.
const writes: { op: string; values: Record<string, unknown>; eq?: [string, unknown] }[] = [];
vi.mock("@/lib/db", () => ({
  getDb: () => ({
    from: () => ({
      update: (values: Record<string, unknown>) => ({
        eq: async (col: string, v: unknown) => {
          writes.push({ op: "update", values, eq: [col, v] });
          return { error: null };
        },
      }),
      upsert: (values: Record<string, unknown>) => ({
        select: () => ({
          single: async () => {
            writes.push({ op: "upsert", values });
            return { data: { ...values, cancel_tx: null, release_tx: null, created_at: "x" }, error: null };
          },
        }),
      }),
    }),
  }),
}));

const web3 = await import("@solana/web3.js");
const {
  MEMO_PROGRAM_ID,
  PermanentError,
  cancel,
  getShopCommissionBps,
  setAttestorContextForTests,
  syncCommissionFromChain,
} = await import("@/lib/attestor");

const SHOP = {
  id: "shop-1",
  authority: Keypair.generate().publicKey.toBase58(),
  shop_domain: "demo-shop.myshopify.com",
};
const AGENT = Keypair.generate().publicKey;
const REF = "ab".repeat(32);

const account = {
  agent: AGENT,
  orderSubtotal: new BN(15_000_000),
  amount: new BN(2_250_000),
  status: { locked: {} },
  unlockTs: new BN(1_795_000_000),
};

const connection = { getSignaturesForAddress: vi.fn() };
const program = {
  account: {
    commission: { fetch: vi.fn(), fetchNullable: vi.fn() },
    shop: { fetchNullable: vi.fn() },
  },
};

beforeEach(() => {
  writes.length = 0;
  vi.clearAllMocks();
  program.account.commission.fetch.mockResolvedValue(account);
  setAttestorContextForTests({
    connection: connection as never,
    attestor: Keypair.generate(),
    program: program as never,
  });
});

describe("attestor.cancel idempotency", () => {
  it("skips the send when a successful tx with the same memo exists, and syncs the row", async () => {
    connection.getSignaturesForAddress.mockResolvedValue([
      { signature: "other", err: null, memo: "[19] polliny:refund:9090" },
      { signature: "old-cancel-sig", err: null, memo: "[18] polliny:refund:909" },
      { signature: "lock-sig", err: null, memo: null },
    ]);

    const sig = await cancel({
      shop: SHOP,
      orderRefHex: REF,
      refundUnits: 5_000_000n,
      memo: "polliny:refund:909",
    });

    expect(sig).toBe("old-cancel-sig");
    expect(web3.sendAndConfirmTransaction).not.toHaveBeenCalled();
    expect(writes).toEqual([
      {
        op: "update",
        values: {
          agent_wallet: AGENT.toBase58(),
          subtotal_units: 15_000_000,
          amount_units: 2_250_000,
          status: "Locked",
          unlock_ts: new Date(1_795_000_000 * 1000).toISOString(),
          cancel_tx: "old-cancel-sig",
        },
        eq: ["order_ref", REF],
      },
    ]);
  });

  it("sends cancel + memo when only a different or failed memo is on chain", async () => {
    connection.getSignaturesForAddress.mockResolvedValue([
      { signature: "other", err: null, memo: "[19] polliny:refund:9090" },
      { signature: "failed", err: { InstructionError: [0, {}] }, memo: "[18] polliny:refund:909" },
    ]);

    const sig = await cancel({
      shop: SHOP,
      orderRefHex: REF,
      refundUnits: 5_000_000n,
      memo: "polliny:refund:909",
    });

    expect(sig).toBe("new-cancel-sig");
    const tx = vi.mocked(web3.sendAndConfirmTransaction).mock.calls[0][1] as Transaction;
    const memoIx = tx.instructions.find((ix) => ix.programId.equals(MEMO_PROGRAM_ID));
    expect(memoIx?.data.toString("utf8")).toBe("polliny:refund:909");
    expect(tx.instructions).toHaveLength(2);
    expect(writes[0]?.values.cancel_tx).toBe("new-cancel-sig");
  });

  it("does not send blindly when the signature lookup fails", async () => {
    connection.getSignaturesForAddress.mockRejectedValue(new Error("429"));
    await expect(
      cancel({ shop: SHOP, orderRefHex: REF, refundUnits: 5_000_000n, memo: "m" }),
    ).rejects.toThrow("429");
    expect(web3.sendAndConfirmTransaction).not.toHaveBeenCalled();
  });
});

describe("attestor.syncCommissionFromChain", () => {
  it("returns null when the Commission PDA does not exist", async () => {
    program.account.commission.fetchNullable.mockResolvedValue(null);
    await expect(
      syncCommissionFromChain({ shop: SHOP, shopifyOrderId: "5501" }),
    ).resolves.toBeNull();
    expect(writes).toEqual([]);
  });

  it("upserts and returns the row when the PDA exists", async () => {
    program.account.commission.fetchNullable.mockResolvedValue(account);
    connection.getSignaturesForAddress.mockResolvedValue([
      { signature: "lock-sig", err: null, memo: null },
    ]);
    const row = await syncCommissionFromChain({ shop: SHOP, shopifyOrderId: "5501" });
    expect(row).toMatchObject({
      shop_id: "shop-1",
      shopify_order_id: "5501",
      status: "Locked",
      subtotal_units: 15_000_000,
      lock_tx: "lock-sig",
    });
    expect(writes[0]?.op).toBe("upsert");
  });
});

describe("attestor.getShopCommissionBps", () => {
  it("treats a shop without an on-chain account as transient (retry)", async () => {
    program.account.shop.fetchNullable.mockResolvedValue(null);
    const err = await getShopCommissionBps(SHOP.authority).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(PermanentError);
  });
});
