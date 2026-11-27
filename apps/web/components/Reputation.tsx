import { Stat } from "@/components/ui";
import { usdc } from "@/lib/format";
import type { OnchainShop } from "@/lib/views";

/** The shop's reputation counters, as the program records them. */
export function Reputation({ chain }: { chain: OnchainShop | null }) {
  if (!chain) return <p className="t-body muted">No on-chain record yet.</p>;
  const refundRate = chain.ordersCancelled / Math.max(chain.ordersLocked, 1);
  return (
    <dl className="pl-stats">
      <Stat label="Orders with a locked commission" value={chain.ordersLocked} />
      <Stat label="Refunded in the hold window" value={chain.ordersCancelled} />
      <Stat label="Refund rate" value={`${Math.round(refundRate * 100)}%`} />
      <Stat label="Unfunded orders" value={chain.ordersUnfunded} />
      <Stat label="Paid out to agents" value={usdc(chain.amountReleasedUnits)} unit="USDC" />
    </dl>
  );
}
