import { commissionAmount, toUnits } from "@polliny/chain";
import type { Database } from "@/lib/database.types";

export type CommissionRow = Database["public"]["Tables"]["commissions"]["Row"];

/** DB status strings; identical to the on-chain `CommissionStatus` variants. */
export const COMMISSION_STATUSES = [
  "Locked",
  "Cancelled",
  "Released",
  "Unfunded",
] as const;
export type CommissionStatus = (typeof COMMISSION_STATUSES)[number];

export type Decision =
  | {
      kind: "lock";
      agentWallet: string;
      subtotalUnits: bigint;
      amountUnits: bigint;
    }
  | { kind: "cancel"; refundUnits: bigint }
  | { kind: "ignore"; reason: string };

export type DecisionContext = {
  /** Agent discount code -> agent wallet, for the shop that sent the webhook. */
  codes: Map<string, string>;
  /** The shop's on-chain `commission_bps`. */
  commissionBps: number;
  /** The commission row already recorded for this order, if any. */
  existing?: CommissionRow;
};

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Shopify money arrives as a decimal string; tolerate a JSON number too. */
function moneyToUnits(value: unknown): bigint | null {
  const text =
    typeof value === "string"
      ? value
      : typeof value === "number" && Number.isFinite(value)
        ? String(value)
        : null;
  if (text === null) return null;
  try {
    return toUnits(text);
  } catch {
    return null;
  }
}

/** The Shopify order id an order/refund webhook refers to, as a string. */
export function orderIdOf(topic: string, payload: unknown): string | null {
  if (!isObject(payload)) return null;
  const id = topic === "refunds/create" ? payload.order_id : payload.id;
  if (typeof id === "number" && Number.isSafeInteger(id) && id > 0) {
    return String(id);
  }
  if (typeof id === "string" && /^\d+$/.test(id)) return id;
  return null;
}

/** Wallets of the distinct agent codes used on an order (codes compared uppercased). */
export function agentWalletsUsed(
  payload: unknown,
  codes: Map<string, string>,
): string[] {
  if (!isObject(payload)) return [];
  const byCode = new Map(
    [...codes].map(([code, wallet]) => [code.toUpperCase(), wallet]),
  );
  const used = new Set<string>();
  const discountCodes = Array.isArray(payload.discount_codes)
    ? payload.discount_codes
    : [];
  for (const entry of discountCodes) {
    if (!isObject(entry) || typeof entry.code !== "string") continue;
    const code = entry.code.trim().toUpperCase();
    if (byCode.has(code)) used.add(code);
  }
  return [...used].map((code) => byCode.get(code)!);
}

function decidePaid(payload: Json, ctx: DecisionContext): Decision {
  if (ctx.existing) return { kind: "ignore", reason: "already recorded" };
  if (payload.currency !== "USD") {
    return { kind: "ignore", reason: "unsupported currency" };
  }
  const wallets = agentWalletsUsed(payload, ctx.codes);
  if (wallets.length === 0) return { kind: "ignore", reason: "no agent code" };
  if (wallets.length > 1) {
    return { kind: "ignore", reason: "multiple agent codes" };
  }
  const subtotalUnits = moneyToUnits(payload.subtotal_price);
  if (subtotalUnits === null) {
    return { kind: "ignore", reason: "invalid subtotal" };
  }
  const amountUnits = commissionAmount(subtotalUnits, ctx.commissionBps);
  if (amountUnits === BigInt(0)) {
    return { kind: "ignore", reason: "zero commission" };
  }
  return { kind: "lock", agentWallet: wallets[0], subtotalUnits, amountUnits };
}

/** Only a Locked commission can be reduced; everything else is left alone. */
function cancellable(existing: CommissionRow | undefined): Decision | null {
  if (!existing) return { kind: "ignore", reason: "unknown order" };
  switch (existing.status) {
    case "Locked":
      return null;
    case "Released":
      return { kind: "ignore", reason: "after release, shop absorbs" };
    case "Cancelled":
      return { kind: "ignore", reason: "already cancelled" };
    case "Unfunded":
      return { kind: "ignore", reason: "unfunded, nothing locked" };
    default:
      return { kind: "ignore", reason: `unexpected status ${existing.status}` };
  }
}

function refundUnits(payload: Json): bigint | null {
  const lines = Array.isArray(payload.refund_line_items)
    ? payload.refund_line_items
    : [];
  let total = BigInt(0);
  for (const line of lines) {
    if (!isObject(line)) return null;
    const units = moneyToUnits(line.subtotal);
    if (units === null) return null;
    total += units;
  }
  return total;
}

/**
 * Pure attribution decision for one Shopify webhook. The route supplies the
 * shop's agent codes, its on-chain bps and the already-recorded commission.
 */
export function decideOrderEvent(
  topic: string,
  payload: unknown,
  ctx: DecisionContext,
): Decision {
  if (!isObject(payload)) return { kind: "ignore", reason: "invalid payload" };

  switch (topic) {
    case "orders/paid":
      return decidePaid(payload, ctx);

    case "orders/cancelled": {
      const skip = cancellable(ctx.existing);
      if (skip) return skip;
      return {
        kind: "cancel",
        refundUnits: BigInt(ctx.existing!.subtotal_units),
      };
    }

    case "refunds/create": {
      const skip = cancellable(ctx.existing);
      if (skip) return skip;
      const refund = refundUnits(payload);
      if (refund === null) return { kind: "ignore", reason: "invalid refund" };
      if (refund === BigInt(0)) return { kind: "ignore", reason: "zero refund" };
      return { kind: "cancel", refundUnits: refund };
    }

    default:
      return { kind: "ignore", reason: `unhandled topic ${topic}` };
  }
}
