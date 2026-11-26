import type { CommissionView, ShopView } from "@/lib/views";

/**
 * Example figures for /demo when devnet or the database does not answer, so the hero
 * and the live ledger never render empty. Every block that shows them says
 * "Example figures"; there are no addresses or transactions to link to.
 *
 * `stepExample` moves the example shop forward one beat at a time, so the page shows
 * the real cycle: an order locks a commission, the hold runs out, the commission is
 * released, and now and then a refund sends it back to free.
 */

/** Short hold so a visitor sees a commission lock and release within a minute. */
export const EXAMPLE_HOLD_SECONDS = 30;
const BPS = 1000;
/** Feed and chart length; the on-chain counters keep the full totals. */
const KEEP = 12;
/** The shop tops its vault up when free funds fall below this, in USDC units. */
const TOP_UP_BELOW = 10_000_000n;
const TOP_UP = 50_000_000n;
const SUBTOTALS = [24_000_000n, 29_400_000n, 30_000_000n, 36_000_000n, 42_000_000n, 48_000_000n];
const AGENTS = [
  "8gYDexampleexampleexampleexampleexample8B1L",
  "3kPqexampleexampleexampleexampleexampleVt7a",
  "Hn2wexampleexampleexampleexampleexampleQ9cX",
];

export function exampleView(nowMs: number): ShopView {
  const at = (secondsAgo: number) => new Date(nowMs - secondsAgo * 1000).toISOString();
  const order = (
    orderRef: string,
    agent: number,
    status: CommissionView["status"],
    subtotal: bigint,
    secondsAgo: number,
  ): CommissionView => ({
    orderRef,
    agentWallet: AGENTS[agent],
    status,
    amountUnits: String((subtotal * BigInt(BPS)) / 10_000n),
    subtotalUnits: String(subtotal),
    unlockAt: status === "Cancelled" ? null : at(secondsAgo - EXAMPLE_HOLD_SECONDS),
    lockTx: null,
    cancelTx: null,
    releaseTx: null,
    createdAt: at(secondsAgo),
  });

  return {
    authority: "",
    shopPda: "",
    vaultPda: "",
    programId: "",
    treasury: null,
    onchain: {
      commissionBps: BPS,
      holdSeconds: EXAMPLE_HOLD_SECONDS,
      freeUnits: "46000000",
      lockedUnits: "3000000",
      ordersLocked: 6,
      ordersCancelled: 1,
      ordersUnfunded: 0,
      amountReleasedUnits: "11760000",
    },
    shop: null,
    products: [],
    commissions: [
      order("1042", 0, "Locked", 30_000_000n, 6),
      order("1039", 0, "Released", 29_400_000n, 300),
      order("1036", 1, "Cancelled", 50_000_000n, 600),
      order("1031", 1, "Released", 29_400_000n, 900),
      order("1027", 0, "Released", 29_400_000n, 1200),
      order("1024", 1, "Released", 29_400_000n, 1500),
    ],
    serverNow: new Date(nowMs).toISOString(),
  };
}

/**
 * One beat of the example shop. `roll` is a number in [0, 1) that picks what happens;
 * the totals always add up: free + locked + released only grows by top-ups.
 */
export function stepExample(view: ShopView, nowMs: number, roll: number): ShopView {
  const chain = view.onchain;
  if (!chain) return view;
  let free = BigInt(chain.freeUnits);
  let locked = BigInt(chain.lockedUnits);
  let released = BigInt(chain.amountReleasedUnits);
  let { ordersLocked, ordersCancelled } = chain;
  let commissions = view.commissions;
  const now = new Date(nowMs).toISOString();

  const due = commissions.find((c) => c.status === "Locked" && c.unlockAt !== null && Date.parse(c.unlockAt) <= nowMs);
  const held = commissions.filter((c) => c.status === "Locked");

  if (due) {
    // The hold ran out: release the oldest due commission to its agent.
    const amount = BigInt(due.amountUnits);
    locked -= amount;
    released += amount;
    commissions = commissions.map((c) => (c === due ? { ...c, status: "Released" } : c));
  } else if (roll < 0.12 && held.length > 0) {
    // The buyer refunded inside the hold window: the commission goes back to free.
    const refund = held[held.length - 1];
    const amount = BigInt(refund.amountUnits);
    locked -= amount;
    free += amount;
    ordersCancelled += 1;
    commissions = commissions.map((c) => (c === refund ? { ...c, status: "Cancelled", unlockAt: null } : c));
  } else if (roll < 0.75 && held.length < 3) {
    // A buyer paid through an agent's link: lock the commission.
    if (free < TOP_UP_BELOW) free += TOP_UP;
    const subtotal = SUBTOTALS[Math.floor(roll * 1000) % SUBTOTALS.length];
    const amount = (subtotal * BigInt(chain.commissionBps)) / 10_000n;
    const lastRef = Math.max(0, ...commissions.map((c) => Number(c.orderRef) || 0));
    free -= amount;
    locked += amount;
    ordersLocked += 1;
    const fresh: CommissionView = {
      orderRef: String(lastRef + 1 + Math.floor(roll * 3)),
      agentWallet: AGENTS[Math.floor(roll * 100) % AGENTS.length],
      status: "Locked",
      amountUnits: String(amount),
      subtotalUnits: String(subtotal),
      unlockAt: new Date(nowMs + chain.holdSeconds * 1000).toISOString(),
      lockTx: null,
      cancelTx: null,
      releaseTx: null,
      createdAt: now,
    };
    commissions = [fresh, ...commissions].slice(0, KEEP);
  } else {
    return { ...view, serverNow: now };
  }

  return {
    ...view,
    onchain: {
      ...chain,
      freeUnits: String(free),
      lockedUnits: String(locked),
      amountReleasedUnits: String(released),
      ordersLocked,
      ordersCancelled,
    },
    commissions,
    serverNow: now,
  };
}
