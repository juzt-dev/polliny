import { usdc } from "@/lib/format";
import type { OnchainShop } from "@/lib/views";

/** The shop's reputation counters, as the program records them. */
export function Reputation({ chain }: { chain: OnchainShop | null }) {
  if (!chain) return <p className="muted">No on-chain record yet.</p>;
  const refundRate = chain.ordersCancelled / Math.max(chain.ordersLocked, 1);
  return (
    <dl className="stats">
      <div className="stat">
        <dt>Orders with a locked commission</dt>
        <dd>{chain.ordersLocked}</dd>
      </div>
      <div className="stat">
        <dt>Refunded in the hold window</dt>
        <dd>{chain.ordersCancelled}</dd>
      </div>
      <div className="stat">
        <dt>Refund rate</dt>
        <dd>{Math.round(refundRate * 100)}%</dd>
      </div>
      <div className="stat">
        <dt>Unfunded orders</dt>
        <dd>{chain.ordersUnfunded}</dd>
      </div>
      <div className="stat">
        <dt>Paid out to agents</dt>
        <dd>
          {usdc(chain.amountReleasedUnits)}
          <small>USDC</small>
        </dd>
      </div>
    </dl>
  );
}
